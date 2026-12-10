const crypto = require("node:crypto");
const { createCommentRepository } = require("./commentRepository");
const { applyReviewCensorship } = require("./reportRepository");
const {
    buildVisibleAccountFilter,
    buildNotBlockedFilter,
    buildPublicCommunityConditions
} = require("./visibilityFilters");

const VIDEOGAME_FIELDS = {
    id_videogame: true,
    name: true,
    description: true,
    genre: true,
    platform: true,
    cover_url: true,
    additional_info: true,
    created_at: true,
    status: true
};

const POST_SELECT = {
    id_post: true,
    id_videogame: true,
    id_community: true,
    content: true,
    image_url: true,
    is_spoiler: true,
    created_at: true,
    Videogames: { select: { name: true } },
    Communities: { select: { name: true } },
    User: { select: { username: true, display_name: true, profile_photo_url: true } },
    _count: { select: { Reaction: true, Comment: true } }
};

function normalizeFilter(value) {
    if (typeof value !== "string") {
        return null;
    }

    const trimmed = value.trim();
    return trimmed === "" ? null : trimmed;
}

/**
 * Converts a Prisma post row into the public post shape used by the API.
 *
 * @param {object} post - Post row selected with POST_SELECT.
 * @returns {object} Public post with flattened author, videogame and counters.
 */
function mapPublicPost(post) {
    return {
        id_post: post.id_post,
        id_videogame: post.id_videogame,
        videogame_name: post.Videogames?.name ?? null,
        id_community: post.id_community,
        community_name: post.Communities?.name ?? null,
        content: post.content,
        image_url: post.image_url,
        is_spoiler: post.is_spoiler,
        created_at: post.created_at,
        author_username: post.User.username,
        author_display_name: post.User.display_name,
        author_profile_photo_url: post.User.profile_photo_url ?? null,
        reaction_count: post._count.Reaction,
        comment_count: post._count.Comment
    };
}

/**
 * Builds the Prisma filter for public videogames with optional filters.
 *
 * @param {{ genre: string|null, platform: string|null, search: string|null }} filters - Normalized filters.
 * @returns {object} Prisma where clause.
 */
function buildVideogameWhere({ genre, platform, search }) {
    return {
        status: "ACTIVE",
        genre: genre ?? undefined,
        platform: platform ?? undefined,
        OR: search
            ? [
                { name: { contains: search, mode: "insensitive" } },
                { description: { contains: search, mode: "insensitive" } }
            ]
            : undefined
    };
}

/**
 * Builds the Prisma filter for public posts of a videogame visible to the viewer.
 *
 * @param {string} videogameId - Videogame UUID.
 * @param {string|null} viewerId - Current account UUID.
 * @returns {object} Prisma where clause.
 */
function buildPublicPostWhere(videogameId, viewerId) {
    return {
        id_videogame: videogameId,
        status: "ACTIVE",
        User: {
            account_status: "ACTIVE",
            ...buildVisibleAccountFilter(viewerId),
            ...buildNotBlockedFilter(viewerId)
        },
        OR: buildPublicCommunityConditions()
    };
}

/**
 * Creates a repository for querying the public videogame catalog.
 *
 * @param {import("@prisma/client").PrismaClient} prisma - Prisma client instance.
 * @returns {{
 *   findPublicVideogames: Function,
 *   findPublicVideogameFilters: Function,
 *   findPublicVideogameById: Function,
 *   findRelatedCommunitiesByVideogameId: Function,
 *   findPublicPostsByVideogameId: Function,
 *   findCommentsByPostId: Function,
 *   createPublicPostForVideogame: Function
 * }} Videogame repository methods.
 */
function createVideogameRepository(prisma) {
    const commentRepository = createCommentRepository(prisma);

    /**
     * Finds public videogames with optional exact genre/platform filters and text search.
     *
     * @param {{ genre?: string, platform?: string, search?: string }} [filters={}] - Query filters.
     * @returns {Promise<Array<object>>} Matching public videogames ordered by name.
     */
    async function findPublicVideogames({ genre, platform, search } = {}) {
        const searchTerm = normalizeFilter(search);

        return prisma.videogames.findMany({
            where: buildVideogameWhere({
                genre: normalizeFilter(genre),
                platform: normalizeFilter(platform),
                search: searchTerm
            }),
            select: VIDEOGAME_FIELDS,
            orderBy: { name: "asc" }
        });
    }

    /**
     * Returns distinct non-null genres and platforms available in the public catalog.
     *
     * @returns {Promise<{ genres: Array<string>, platforms: Array<string> }>} Filter options.
     */
    async function findPublicVideogameFilters() {
        const [genres, platforms] = await Promise.all([
            prisma.videogames.findMany({
                where: { status: "ACTIVE", genre: { not: null } },
                distinct: ["genre"],
                select: { genre: true },
                orderBy: { genre: "asc" }
            }),
            prisma.videogames.findMany({
                where: { status: "ACTIVE", platform: { not: null } },
                distinct: ["platform"],
                select: { platform: true },
                orderBy: { platform: "asc" }
            })
        ]);

        return {
            genres: genres.map((row) => row.genre),
            platforms: platforms.map((row) => row.platform)
        };
    }

    /**
     * Finds a single public videogame by its UUID.
     *
     * @param {string} id - Videogame UUID.
     * @returns {Promise<object|null>} Matching videogame or null when not found.
     */
    async function findPublicVideogameById(id) {
        return prisma.videogames.findFirst({
            where: { id_videogame: id, status: "ACTIVE" },
            select: VIDEOGAME_FIELDS
        });
    }

    /**
     * Finds public communities related to a videogame ordered by member count and name.
     *
     * @param {string} id - Videogame UUID.
     * @returns {Promise<Array<object>>} Related public communities with member counts.
     */
    async function findRelatedCommunitiesByVideogameId(id) {
        const communities = await prisma.communities.findMany({
            where: {
                status: "ACTIVE",
                type: "PUBLIC",
                CommunityVideogames: { some: { id_videogame: id } }
            },
            select: {
                id_community: true,
                name: true,
                description: true,
                type: true,
                image_url: true,
                rules: true,
                created_at: true,
                updated_at: true,
                _count: { select: { CommunityMembers: true } }
            },
            orderBy: [{ CommunityMembers: { _count: "desc" } }, { name: "asc" }]
        });

        return communities.map(({ _count, ...community }) => ({
            ...community,
            member_count: _count.CommunityMembers
        }));
    }

    /**
     * Finds public posts for a videogame with author info, reaction count and comment count.
     *
     * @param {string} id - Videogame UUID.
     * @param {string} viewerId - Current account UUID.
     * @returns {Promise<Array<object>>} Public posts ordered by newest first.
     */
    async function findPublicPostsByVideogameId(id, viewerId) {
        const posts = await prisma.post.findMany({
            where: buildPublicPostWhere(id, viewerId),
            select: POST_SELECT,
            orderBy: { created_at: "desc" }
        });

        return applyReviewCensorship(prisma, posts.map(mapPublicPost));
    }

    /**
     * Finds comments for an active public post ordered chronologically.
     *
     * @param {string} postId - Post UUID.
     * @param {string} viewerId - Current account UUID.
     * @returns {Promise<Array<object>>} Post comments ordered oldest first.
     */
    async function findCommentsByPostId(postId, viewerId) {
        return commentRepository.findCommentsByPostId(postId, viewerId);
    }

    /**
     * Creates a public post for an active videogame and returns it with author and game metadata.
     *
     * @param {{
     *   videogameId: string,
     *   userId: string,
     *   content?: string|null,
     *   imageUrl?: string|null,
     *   isSpoiler?: boolean
     * }} params - Post creation payload.
     * @returns {Promise<object|null>} Created post or null when the videogame is not found.
     */
    async function createPublicPostForVideogame({ videogameId, userId, content, imageUrl, isSpoiler }) {
        const videogame = await findPublicVideogameById(videogameId);
        if (!videogame) {
            return null;
        }

        const post = await prisma.post.create({
            data: {
                id_post: crypto.randomUUID(),
                id_user: userId,
                id_videogame: videogameId,
                content: normalizeFilter(content),
                image_url: normalizeFilter(imageUrl),
                is_spoiler: Boolean(isSpoiler),
                status: "ACTIVE"
            },
            select: POST_SELECT
        });

        return mapPublicPost(post);
    }

    /**
     * Submits a new videogame registration request after checking for duplicates (CU-14).
     *
     * @param {{
     *   requesterId: string,
     *   name: string,
     *   description: string,
     *   genre?: string|null,
     *   platform?: string|null,
     *   coverUrl?: string|null,
     *   additionalInfo?: string|null
     * }} params - Request payload.
     * @returns {Promise<{ request: object }|{ error: string }>}
     */
    async function createVideogameRequest({
        requesterId,
        name,
        description,
        genre = null,
        platform = null,
        coverUrl = null,
        additionalInfo = null
    }) {
        const trimmedName = name.trim();
        const [existingGame, existingPending] = await Promise.all([
            prisma.videogames.findFirst({
                where: { name: { equals: trimmedName, mode: "insensitive" } },
                select: { id_videogame: true }
            }),
            prisma.videogameRequests.findFirst({
                where: {
                    name: { equals: trimmedName, mode: "insensitive" },
                    status: "PENDING"
                },
                select: { id_request: true }
            })
        ]);

        if (existingGame || existingPending) {
            return { error: "DUPLICATE_GAME" };
        }

        const created = await prisma.videogameRequests.create({
            data: {
                id_request: crypto.randomUUID(),
                id_requester: requesterId,
                name: trimmedName,
                description: description.trim(),
                genre: genre ? genre.trim() : null,
                platform: platform ? platform.trim() : null,
                cover_url: coverUrl ? coverUrl.trim() : null,
                additional_info: additionalInfo ? additionalInfo.trim() : null,
                status: "PENDING"
            },
            select: {
                id_request: true,
                name: true,
                description: true,
                genre: true,
                platform: true,
                cover_url: true,
                additional_info: true,
                status: true,
                created_at: true
            }
        });
        return { request: created };
    }

    /**
     * Lists videogame registration requests for moderators/admins (CU-15).
     *
     * @param {{ status?: "PENDING"|"ACCEPTED"|"REJECTED" }} [filters] - Optional status filter.
     * @returns {Promise<Array<object>>}
     */
    async function listVideogameRequests({ status = "PENDING" } = {}) {
        const rows = await prisma.videogameRequests.findMany({
            where: { status },
            orderBy: { created_at: "asc" },
            select: {
                id_request: true,
                name: true,
                description: true,
                genre: true,
                platform: true,
                cover_url: true,
                additional_info: true,
                status: true,
                rejection_reason: true,
                created_at: true,
                reviewed_at: true,
                User_VideogameRequests_id_requesterToUser: {
                    select: {
                        id_user: true,
                        username: true,
                        display_name: true
                    }
                }
            }
        });

        return rows.map((row) => ({
            id_request: row.id_request,
            name: row.name,
            description: row.description,
            genre: row.genre,
            platform: row.platform,
            cover_url: row.cover_url,
            additional_info: row.additional_info,
            status: row.status,
            rejection_reason: row.rejection_reason,
            created_at: row.created_at,
            reviewed_at: row.reviewed_at,
            requester: row.User_VideogameRequests_id_requesterToUser
        }));
    }

    /**
     * Accepts or rejects a pending videogame registration request (CU-15).
     *
     * @param {{
     *   requestId: string,
     *   adminId: string,
     *   action: "accept"|"reject",
     *   rejectionReason?: string|null
     * }} params - Decision payload.
     * @returns {Promise<{ request: object, videogame?: object }|{ error: string }|null>}
     */
    async function reviewVideogameRequest({ requestId, adminId, action, rejectionReason = null }) {
        const existing = await prisma.videogameRequests.findUnique({
            where: { id_request: requestId },
            select: {
                id_request: true,
                name: true,
                description: true,
                genre: true,
                platform: true,
                cover_url: true,
                additional_info: true,
                status: true
            }
        });
        if (!existing) {
            return null;
        }
        if (existing.status !== "PENDING") {
            return { error: "ALREADY_REVIEWED" };
        }

        if (action === "accept") {
            const duplicate = await prisma.videogames.findFirst({
                where: { name: { equals: existing.name, mode: "insensitive" } },
                select: { id_videogame: true }
            });
            if (duplicate) {
                return { error: "DUPLICATE_GAME" };
            }

            return prisma.$transaction(async (tx) => {
                const videogame = await tx.videogames.create({
                    data: {
                        id_videogame: crypto.randomUUID(),
                        name: existing.name,
                        description: existing.description,
                        genre: existing.genre,
                        platform: existing.platform,
                        cover_url: existing.cover_url,
                        additional_info: existing.additional_info,
                        status: "ACTIVE"
                    },
                    select: {
                        id_videogame: true,
                        name: true,
                        description: true,
                        genre: true,
                        platform: true,
                        cover_url: true,
                        status: true
                    }
                });

                const request = await tx.videogameRequests.update({
                    where: { id_request: requestId },
                    data: {
                        status: "ACCEPTED",
                        id_admin: adminId,
                        reviewed_at: new Date(),
                        id_approved_videogame: videogame.id_videogame
                    },
                    select: {
                        id_request: true,
                        status: true,
                        reviewed_at: true,
                        id_approved_videogame: true
                    }
                });

                return { request, videogame };
            });
        }

        const request = await prisma.videogameRequests.update({
            where: { id_request: requestId },
            data: {
                status: "REJECTED",
                id_admin: adminId,
                reviewed_at: new Date(),
                rejection_reason: rejectionReason ? rejectionReason.trim() : null
            },
            select: {
                id_request: true,
                status: true,
                reviewed_at: true,
                rejection_reason: true
            }
        });

        return { request };
    }

    return {
        findPublicVideogames,
        findPublicVideogameFilters,
        findPublicVideogameById,
        findRelatedCommunitiesByVideogameId,
        findPublicPostsByVideogameId,
        findCommentsByPostId,
        createPublicPostForVideogame,
        createVideogameRequest,
        listVideogameRequests,
        reviewVideogameRequest
    };
}

module.exports = {
    createVideogameRepository
};
