const {
    buildVisibleAccountFilter,
    buildNotBlockedFilter
} = require("./visibilityFilters");
const { POST_SELECT, mapPublicPost } = require("./postRepository");

const USER_SEARCH_ORDER = { username: "asc" };
const GAME_SEARCH_ORDER = { name: "asc" };
const COMMUNITY_SEARCH_ORDER = { name: "asc" };
const POST_SEARCH_ORDER = [{ created_at: "desc" }, { id_post: "desc" }];

const GAME_SEARCH_SELECT = {
    id_videogame: true,
    name: true,
    description: true,
    genre: true,
    platform: true,
    cover_url: true
};

const COMMUNITY_SEARCH_SELECT = {
    id_community: true,
    name: true,
    description: true,
    type: true,
    image_url: true,
    _count: { select: { CommunityMembers: true } }
};

/**
 * Escapes the characters that PostgreSQL treats as pattern wildcards inside a
 * LIKE/ILIKE operand, so a user query matches them literally.
 *
 * @param {string} term - Trimmed query text.
 * @returns {string} Query text safe to pass to Prisma `contains`.
 */
function escapeLikePattern(term) {
    return term.replace(/[\\%_]/g, (character) => `\\${character}`);
}

/**
 * Builds the User filter for the global search. Private accounts stay visible,
 * but blocked accounts and non-active accounts are excluded.
 *
 * @param {string} term - Escaped query text.
 * @param {string} viewerId - Current account UUID.
 * @returns {object} Prisma where clause.
 */
function buildUserWhere(term, viewerId) {
    return {
        account_status: "ACTIVE",
        ...buildNotBlockedFilter(viewerId),
        OR: [
            { username: { contains: term, mode: "insensitive" } },
            { display_name: { contains: term, mode: "insensitive" } },
            {
                description: { contains: term, mode: "insensitive" },
                is_private: false
            }
        ]
    };
}

/**
 * Builds the Videogames filter for the global search.
 *
 * @param {string} term - Escaped query text.
 * @returns {object} Prisma where clause.
 */
function buildGameWhere(term) {
    return {
        status: "ACTIVE",
        OR: [
            { name: { contains: term, mode: "insensitive" } },
            { description: { contains: term, mode: "insensitive" } }
        ]
    };
}

/**
 * Builds the Communities filter for the global search. Public communities match
 * on name or description; private ones only on name.
 *
 * @param {string} term - Escaped query text.
 * @returns {object} Prisma where clause.
 */
function buildCommunityWhere(term) {
    return {
        status: "ACTIVE",
        OR: [
            { name: { contains: term, mode: "insensitive" } },
            {
                description: { contains: term, mode: "insensitive" },
                type: "PUBLIC"
            }
        ]
    };
}

/**
 * Builds the community visibility conditions of a post for the viewer.
 *
 * @param {Array<string>} memberIds - Communities the viewer belongs to.
 * @returns {Array<object>} Prisma OR conditions.
 */
function buildVisibleCommunityConditions(memberIds) {
    return [
        { id_community: null },
        { Communities: { status: "ACTIVE", type: "PUBLIC" } },
        { id_community: { in: memberIds } }
    ];
}

/**
 * Builds the Post filter for the global search, reusing the feed visibility rules.
 *
 * @param {string} term - Escaped query text.
 * @param {string} viewerId - Current account UUID.
 * @param {Array<string>} memberIds - Communities the viewer belongs to.
 * @returns {object} Prisma where clause.
 */
function buildPostWhere(term, viewerId, memberIds) {
    return {
        status: "ACTIVE",
        User: {
            account_status: "ACTIVE",
            ...buildNotBlockedFilter(viewerId),
            ...buildVisibleAccountFilter(viewerId)
        },
        AND: [
            { content: { contains: term, mode: "insensitive" } },
            { OR: buildVisibleCommunityConditions(memberIds) }
        ]
    };
}

/**
 * Builds the User select that also resolves the outgoing relationship with the viewer.
 *
 * @param {string} viewerId - Current account UUID.
 * @returns {object} Prisma select clause.
 */
function buildUserSelect(viewerId) {
    return {
        id_user: true,
        username: true,
        display_name: true,
        description: true,
        profile_photo_url: true,
        is_private: true,
        Follows_Follows_id_followedToUser: {
            where: { id_follower: viewerId },
            select: { id_follower: true }
        },
        FollowRequests_FollowRequests_id_followedToUser: {
            where: { id_follower: viewerId },
            select: { id_follower: true }
        }
    };
}

/**
 * Maps a searched account to its public result shape. Private accounts keep their
 * public identity but never expose their description.
 *
 * @param {object} user - Row selected with buildUserSelect.
 * @param {string} viewerId - Current account UUID.
 * @returns {object} Public account result.
 */
function mapSearchUser(user, viewerId) {
    const isFollowing = user.Follows_Follows_id_followedToUser.length > 0;
    const isPending = user.FollowRequests_FollowRequests_id_followedToUser.length > 0;
    let connectionState = "none";
    if (isFollowing) {
        connectionState = "following";
    } else if (isPending) {
        connectionState = "pending";
    }

    return {
        id_user: user.id_user,
        username: user.username,
        display_name: user.display_name,
        profile_photo_url: user.profile_photo_url ?? null,
        is_private: user.is_private,
        description: user.is_private ? null : user.description,
        is_self: user.id_user === viewerId,
        connection_state: connectionState
    };
}

/**
 * Maps a searched videogame to its catalog result shape.
 *
 * @param {object} game - Row selected with GAME_SEARCH_SELECT.
 * @returns {object} Public videogame result.
 */
function mapSearchGame(game) {
    return {
        id_videogame: game.id_videogame,
        name: game.name,
        description: game.description,
        genre: game.genre,
        platform: game.platform,
        cover_url: game.cover_url ?? null
    };
}

/**
 * Maps a searched community to its result shape.
 *
 * @param {object} community - Row selected with COMMUNITY_SEARCH_SELECT.
 * @param {Set<string>} memberIds - Communities the viewer belongs to.
 * @returns {object} Public community result.
 */
function mapSearchCommunity(community, memberIds) {
    return {
        id_community: community.id_community,
        name: community.name,
        description: community.description,
        type: community.type,
        image_url: community.image_url ?? null,
        member_count: community._count.CommunityMembers,
        is_member: memberIds.has(community.id_community)
    };
}

/**
 * Creates the repository behind the global search endpoint.
 *
 * @param {import("@prisma/client").PrismaClient} prisma - Prisma client instance.
 * @returns {{ search: Function }} Search repository methods.
 */
function createSearchRepository(prisma) {
    /**
     * Lists the active communities the viewer belongs to.
     *
     * @param {string} viewerId - Viewer account UUID.
     * @returns {Promise<Array<string>>} Community UUIDs.
     */
    async function findJoinedCommunityIds(viewerId) {
        const memberships = await prisma.communityMembers.findMany({
            where: { id_user: viewerId, Communities: { status: "ACTIVE" } },
            select: { id_community: true }
        });
        return memberships.map((membership) => membership.id_community);
    }

    /**
     * Counts the visible matches of every group with the same filters used to list them.
     *
     * @param {{ term: string, viewerId: string, memberIds: Array<string> }} scope
     *   - Search scope.
     * @returns {Promise<{
     *   users: number,
     *   games: number,
     *   communities: number,
     *   posts: number
     * }>} Counts.
     */
    async function countMatches({ term, viewerId, memberIds }) {
        const [users, games, communities, posts] = await Promise.all([
            prisma.user.count({ where: buildUserWhere(term, viewerId) }),
            prisma.videogames.count({ where: buildGameWhere(term) }),
            prisma.communities.count({ where: buildCommunityWhere(term) }),
            prisma.post.count({ where: buildPostWhere(term, viewerId, memberIds) })
        ]);
        return { users, games, communities, posts };
    }

    async function findUsers({ viewerId, term, limit, offset }) {
        const rows = await prisma.user.findMany({
            where: buildUserWhere(term, viewerId),
            select: buildUserSelect(viewerId),
            orderBy: USER_SEARCH_ORDER,
            take: limit,
            skip: offset
        });
        return rows.map((row) => mapSearchUser(row, viewerId));
    }

    async function findGames({ term, limit, offset }) {
        const rows = await prisma.videogames.findMany({
            where: buildGameWhere(term),
            select: GAME_SEARCH_SELECT,
            orderBy: GAME_SEARCH_ORDER,
            take: limit,
            skip: offset
        });
        return rows.map(mapSearchGame);
    }

    async function findCommunities({ viewerId, term, memberIds, limit, offset }) {
        const rows = await prisma.communities.findMany({
            where: buildCommunityWhere(term),
            select: COMMUNITY_SEARCH_SELECT,
            orderBy: COMMUNITY_SEARCH_ORDER,
            take: limit,
            skip: offset
        });
        const joinedCommunities = new Set(memberIds);
        return rows.map((row) => mapSearchCommunity(row, joinedCommunities));
    }

    async function findPosts({ viewerId, term, memberIds, limit, offset }) {
        const rows = await prisma.post.findMany({
            where: buildPostWhere(term, viewerId, memberIds),
            select: POST_SELECT,
            orderBy: POST_SEARCH_ORDER,
            take: limit,
            skip: offset
        });
        const joinedCommunities = new Set(memberIds);
        return rows.map((row) => ({
            ...mapPublicPost(row),
            is_community_member: joinedCommunities.has(row.id_community)
        }));
    }

    const loaders = {
        users: findUsers,
        games: findGames,
        communities: findCommunities,
        posts: findPosts
    };

    /**
     * Runs the global search and returns the requested groups with their counts.
     *
     * @param {object} request - Search request.
     * @param {string} request.viewerId - Current account UUID.
     * @param {string} request.query - Trimmed query text.
     * @param {string} request.type - Group to load, or "all" for a preview of every group.
     * @param {number} request.limit - Maximum results per group.
     * @param {number} request.offset - Offset applied to the requested group.
     * @returns {Promise<object>} Counts and grouped results.
     */
    async function search({ viewerId, query, type, limit, offset }) {
        const term = escapeLikePattern(query);
        const memberIds = await findJoinedCommunityIds(viewerId);
        const counts = await countMatches({ term, viewerId, memberIds });
        const groups = type === "all" ? Object.keys(loaders) : [type];
        const groupOffset = type === "all" ? 0 : offset;
        const pages = await Promise.all(groups.map((group) => loaders[group]({
            viewerId,
            term,
            memberIds,
            limit,
            offset: groupOffset
        })));
        const results = { users: [], games: [], communities: [], posts: [] };
        groups.forEach((group, index) => {
            results[group] = pages[index];
        });

        return { counts, ...results };
    }

    return {
        search
    };
}

module.exports = {
    createSearchRepository,
    escapeLikePattern
};
