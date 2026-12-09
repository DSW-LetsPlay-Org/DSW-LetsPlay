const {
    buildNotBlockedFilter,
    buildVisibleAccountFilter
} = require("./visibilityFilters");
const { mapPublicPost, POST_SELECT } = require("./postRepository");
const { applyReviewCensorship } = require("./reportRepository");

const COMMUNITY_SELECT = {
    id_community: true,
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
function mapCommunity(row, memberIds) {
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
        videogames: (row.CommunityVideogames || []).map((entry) => entry.Videogames)
    };
}

/**
 * Creates the communities repository owning community listing, detail, membership,
 * and community post feeds.
 *
 * @param {import("@prisma/client").PrismaClient} prisma - Prisma client instance.
 * @returns {object} Communities repository operations.
 */
function createCommunitiesRepository(prisma) {
    async function findMemberCommunityIds(userId) {
        const memberships = await prisma.communityMembers.findMany({
            where: {
                id_user: userId,
                Communities: { status: "ACTIVE" }
            },
            select: { id_community: true }
        });
        return new Set(memberships.map((m) => m.id_community));
    }

    /**
     * Lists active public communities and private communities the viewer belongs to.
     *
     * @param {string} viewerId - Signed-in user UUID.
     * @returns {Promise<Array<object>>} Visible communities.
     */
    async function listCommunities(viewerId) {
        const memberIds = await findMemberCommunityIds(viewerId);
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

        return rows.map((row) => mapCommunity(row, memberIds));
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
                select: { id_community: true }
            })
        ]);

        if (!row) {
            return null;
        }

        const isMember = membership !== null;
        const memberIds = isMember ? new Set([communityId]) : new Set();
        const isPrivateRestricted = row.type === "PRIVATE" && !isMember;

        return {
            community: mapCommunity(row, memberIds),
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

        const visiblePosts = await applyReviewCensorship(prisma, posts.map(mapPublicPost));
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

    return {
        listCommunities,
        findCommunityById,
        listCommunityPosts,
        joinPublicCommunity
    };
}

module.exports = {
    createCommunitiesRepository
};
