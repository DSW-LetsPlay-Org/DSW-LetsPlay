const crypto = require("node:crypto");
const {
    buildNotBlockedFilter,
    buildVisibleAccountFilter
} = require("./visibilityFilters");
const { attachViewerReactions, mapPublicPost, POST_SELECT } = require("./postRepository");
const { applyReviewCensorship } = require("./reportRepository");

const COMMUNITY_SELECT = {
    id_community: true,
    id_creator: true,
    name: true,
    description: true,
    type: true,
    image_url: true,
    rules: true,
    created_at: true,
    _count: {
        select: {
            CommunityMembers: true
        }
    },
    CommunityVideogames: {
        where: {
            Videogames: {
                status: "ACTIVE"
            }
        },
        select: {
            Videogames: {
                select: {
                    id_videogame: true,
                    name: true,
                    genre: true,
                    platform: true
                }
            }
        }
    }
};

/**
 * Maps a Prisma Communities row into the API community shape.
 *
 * @param {object|null} row - Prisma community row.
 * @param {Set<string>} memberIds - Set of community IDs the viewer belongs to.
 * @returns {object|null} Mapped community or null.
 */
function mapCommunity(row, memberIds, adminIds = new Set(), viewerId = null) {
    if (!row) {
        return null;
    }

    return {
        id_community: row.id_community,
        name: row.name,
        description: row.description,
        type: row.type,
        image_url: row.image_url,
        rules: row.rules,
        created_at: row.created_at,
        member_count: row._count?.CommunityMembers ?? 0,
        is_member: memberIds.has(row.id_community),
        is_admin: adminIds.has(row.id_community)
            || (viewerId !== null && row.id_creator === viewerId),
        videogames: (row.CommunityVideogames || []).map((entry) => entry.Videogames)
    };
}

/**
 * Creates the communities repository owning community listing, detail, creation,
 * updates, membership, and community post feeds.
 *
 * @param {import("@prisma/client").PrismaClient} prisma - Prisma client instance.
 * @returns {object} Communities repository operations.
 */
function createCommunitiesRepository(prisma) {
    async function findUserCommunityMemberships(userId) {
        const memberships = await prisma.communityMembers.findMany({
            where: {
                id_user: userId,
                Communities: { status: "ACTIVE" }
            },
            select: { id_community: true, role: true }
        });
        const memberIds = new Set();
        const adminIds = new Set();
        for (const membership of memberships) {
            memberIds.add(membership.id_community);
            if (membership.role === "ADMIN") {
                adminIds.add(membership.id_community);
            }
        }
        return { memberIds, adminIds };
    }

    async function validateActiveVideogameIds(client, videogameIds) {
        const activeGames = await client.videogames.findMany({
            where: {
                id_videogame: { in: videogameIds },
                status: "ACTIVE"
            },
            select: { id_videogame: true }
        });
        return activeGames.length === videogameIds.length;
    }

    /**
     * Lists active public communities and private communities the viewer belongs to.
     *
     * @param {string} viewerId - Signed-in user UUID.
     * @returns {Promise<Array<object>>} Visible communities.
     */
    async function listCommunities(viewerId) {
        const { memberIds, adminIds } = await findUserCommunityMemberships(viewerId);
        const rows = await prisma.communities.findMany({
            where: {
                status: "ACTIVE",
                OR: [
                    { type: "PUBLIC" },
                    { id_community: { in: Array.from(memberIds) } }
                ]
            },
            select: COMMUNITY_SELECT,
            orderBy: { name: "asc" }
        });

        return rows.map((row) => mapCommunity(row, memberIds, adminIds, viewerId));
    }

    /**
     * Finds a single active community and checks whether the viewer can read its posts.
     *
     * @param {string} communityId - Community UUID.
     * @param {string} viewerId - Signed-in user UUID.
     * @returns {Promise<{ community: object, isPrivateRestricted: boolean }|null>}
     */
    async function findCommunityById(communityId, viewerId) {
        const [row, membership] = await Promise.all([
            prisma.communities.findFirst({
                where: { id_community: communityId, status: "ACTIVE" },
                select: COMMUNITY_SELECT
            }),
            prisma.communityMembers.findUnique({
                where: {
                    id_community_id_user: {
                        id_community: communityId,
                        id_user: viewerId
                    }
                },
                select: { id_community: true, role: true }
            })
        ]);

        if (!row) {
            return null;
        }

        const isMember = membership !== null;
        const memberIds = isMember ? new Set([communityId]) : new Set();
        const adminIds = membership?.role === "ADMIN" ? new Set([communityId]) : new Set();
        const isPrivateRestricted = row.type === "PRIVATE" && !isMember;

        return {
            community: mapCommunity(row, memberIds, adminIds, viewerId),
            isPrivateRestricted
        };
    }

    /**
     * Lists active posts inside a community, respecting private membership and user blocks.
     *
     * @param {string} communityId - Community UUID.
     * @param {string} viewerId - Signed-in user UUID.
     * @param {{ limit: number, offset: number }} pagination - Pagination bounds.
     * @returns {Promise<{ isPrivateRestricted: boolean, posts: Array<object> }|null>}
     */
    async function listCommunityPosts(communityId, viewerId, { limit, offset }) {
        const detail = await findCommunityById(communityId, viewerId);
        if (!detail) {
            return null;
        }
        if (detail.isPrivateRestricted) {
            return { isPrivateRestricted: true, posts: [] };
        }

        const posts = await prisma.post.findMany({
            where: {
                id_community: communityId,
                status: "ACTIVE",
                User: {
                    account_status: "ACTIVE",
                    ...buildNotBlockedFilter(viewerId),
                    ...buildVisibleAccountFilter(viewerId)
                }
            },
            select: POST_SELECT,
            orderBy: { created_at: "desc" },
            take: limit,
            skip: offset
        });

        const censoredPosts = await applyReviewCensorship(prisma, posts.map(mapPublicPost));
        const visiblePosts = await attachViewerReactions(prisma, censoredPosts, viewerId);
        return {
            isPrivateRestricted: false,
            posts: visiblePosts
        };
    }

    /**
     * Adds the signed-in user as a MEMBER of an active PUBLIC community (CU-10, RN-15).
     *
     * @param {string} communityId - Community UUID.
     * @param {string} userId - Signed-in user UUID.
     * @returns {Promise<{ community: object }|{ error: string }|null>}
     */
    async function joinPublicCommunity(communityId, userId) {
        const community = await prisma.communities.findFirst({
            where: { id_community: communityId, status: "ACTIVE" },
            select: { id_community: true, type: true }
        });
        if (!community) {
            return null;
        }
        if (community.type !== "PUBLIC") {
            return { error: "PRIVATE_COMMUNITY" };
        }

        await prisma.communityMembers.upsert({
            where: {
                id_community_id_user: {
                    id_community: communityId,
                    id_user: userId
                }
            },
            create: {
                id_community: communityId,
                id_user: userId,
                role: "MEMBER"
            },
            update: {}
        });

        const updated = await findCommunityById(communityId, userId);
        return { community: updated.community };
    }

    /**
     * Creates a new community with 1-5 linked videogames and assigns the creator as ADMIN
     * (RF-41..45, RF-84, CU-08).
     *
     * @param {string} creatorId - Signed-in user UUID.
     * @param {object} payload - Validated community payload.
     * @returns {Promise<{ community: object }|{ error: string }>}
     */
    async function createCommunity(creatorId, payload) {
        const allGamesActive = await validateActiveVideogameIds(prisma, payload.videogameIds);
        if (!allGamesActive) {
            return { error: "INVALID_VIDEOGAMES" };
        }

        const communityId = crypto.randomUUID();
        await prisma.$transaction(async (tx) => {
            await tx.communities.create({
                data: {
                    id_community: communityId,
                    id_creator: creatorId,
                    name: payload.name,
                    description: payload.description,
                    type: payload.type,
                    rules: payload.rules,
                    image_url: payload.imageUrl,
                    status: "ACTIVE"
                }
            });

            await tx.communityVideogames.createMany({
                data: payload.videogameIds.map((videogameId) => ({
                    id_community: communityId,
                    id_videogame: videogameId
                }))
            });

            await tx.communityMembers.create({
                data: {
                    id_community: communityId,
                    id_user: creatorId,
                    role: "ADMIN"
                }
            });
        });

        const created = await findCommunityById(communityId, creatorId);
        return { community: created.community };
    }

    /**
     * Checks whether the actor has ADMIN permissions for an active community.
     *
     * @param {string} communityId - Community UUID.
     * @param {string} actorId - Signed-in user UUID.
     * @returns {Promise<{ authorized: boolean }|null>} Null when community is missing.
     */
    async function checkCommunityAdmin(communityId, actorId) {
        const [community, membership] = await Promise.all([
            prisma.communities.findFirst({
                where: { id_community: communityId, status: "ACTIVE" },
                select: { id_community: true, id_creator: true }
            }),
            prisma.communityMembers.findUnique({
                where: {
                    id_community_id_user: {
                        id_community: communityId,
                        id_user: actorId
                    }
                },
                select: { role: true }
            })
        ]);

        if (!community) {
            return null;
        }

        return {
            authorized: membership?.role === "ADMIN" || community.id_creator === actorId
        };
    }

    /**
     * Updates a community's metadata, rules, visibility, and 1-5 linked videogames
     * (RF-56, RF-57, RF-85, CU-09).
     *
     * @param {string} communityId - Community UUID.
     * @param {string} actorId - Signed-in user UUID.
     * @param {object} payload - Validated community payload.
     * @returns {Promise<{ community: object }|{ error: string }|null>}
     */
    async function updateCommunity(communityId, actorId, payload) {
        const permission = await checkCommunityAdmin(communityId, actorId);
        if (!permission) {
            return null;
        }
        if (!permission.authorized) {
            return { error: "FORBIDDEN" };
        }

        const allGamesActive = await validateActiveVideogameIds(prisma, payload.videogameIds);
        if (!allGamesActive) {
            return { error: "INVALID_VIDEOGAMES" };
        }

        await prisma.$transaction(async (tx) => {
            await tx.communities.update({
                where: { id_community: communityId },
                data: {
                    name: payload.name,
                    description: payload.description,
                    type: payload.type,
                    rules: payload.rules,
                    image_url: payload.imageUrl,
                    updated_at: new Date()
                }
            });

            await tx.communityVideogames.deleteMany({
                where: { id_community: communityId }
            });

            await tx.communityVideogames.createMany({
                data: payload.videogameIds.map((videogameId) => ({
                    id_community: communityId,
                    id_videogame: videogameId
                }))
            });
        });

        const updated = await findCommunityById(communityId, actorId);
        return { community: updated.community };
    }

    /**
     * Soft-deletes a community when requested by its administrator (RF-52).
     *
     * @param {string} communityId - Community UUID.
     * @param {string} actorId - Signed-in user UUID.
     * @returns {Promise<{ deleted: boolean }|{ error: string }|null>}
     */
    async function deleteCommunity(communityId, actorId) {
        const permission = await checkCommunityAdmin(communityId, actorId);
        if (!permission) {
            return null;
        }
        if (!permission.authorized) {
            return { error: "FORBIDDEN" };
        }

        await prisma.communities.update({
            where: { id_community: communityId },
            data: {
                status: "DELETED",
                updated_at: new Date()
            }
        });

        return { deleted: true };
    }

    return {
        listCommunities,
        findCommunityById,
        listCommunityPosts,
        joinPublicCommunity,
        createCommunity,
        updateCommunity,
        deleteCommunity
    };
}

module.exports = {
    createCommunitiesRepository
};
