const {
    buildNotBlockedFilter,
    buildPublicCommunityConditions,
    buildVisibleAccountFilter
} = require("./visibilityFilters");
const { POST_SELECT, attachViewerReactions, mapPublicPost } = require("./postRepository");
const { applyReviewCensorship } = require("./reportRepository");

const CURSOR_SEPARATOR = "|";
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MULTIPLATFORM_NAME = "Multiplatform";
const FEED_ORDER = [{ created_at: "desc" }, { id_post: "desc" }];

const FEED_GENRE_MATCHES = {
    RPG: ["RPG", "Action RPG", "MMORPG"],
    "Shooter / FPS": ["Tactical Shooter", "Battle Royale"],
    Platformer: ["Platformer", "Metroidvania"],
    Strategy: ["Strategy", "MOBA"],
    Fighting: ["Fighting"],
    Sports: ["Sports", "Racing"],
    Indie: ["Roguelike", "Co-op Survival", "Puzzle", "Rhythm"],
    Simulation: ["Simulation", "Sandbox"]
};

const FEED_PLATFORM_MATCHES = {
    PC: ["PC"],
    "Xbox Series X|S": ["Xbox Series X|S"],
    "PlayStation 5": ["PlayStation 5"],
    "Nintendo Switch": ["Nintendo Switch"],
    Mobile: ["Mobile"],
    VR: []
};

/**
 * Converts a post row into the opaque cursor that resumes the feed after it.
 *
 * @param {{ created_at: Date, id_post: string }} post - Last post of a page.
 * @returns {string} Cursor in the form "<ISO date>|<post uuid>".
 */
function encodeFeedCursor(post) {
    return `${post.created_at.toISOString()}${CURSOR_SEPARATOR}${post.id_post}`;
}

/**
 * Decodes a feed cursor produced by encodeFeedCursor.
 *
 * @param {string} cursor - Cursor received from the client.
 * @returns {{ createdAt: Date, idPost: string } | null} The decoded position, or null when malformed.
 */
function parseFeedCursor(cursor) {
    if (typeof cursor !== "string") {
        return null;
    }
    const [createdAtText, idPost, extra] = cursor.split(CURSOR_SEPARATOR);
    const createdAt = new Date(createdAtText);
    if (extra !== undefined || Number.isNaN(createdAt.getTime()) || !UUID_PATTERN.test(idPost ?? "")) {
        return null;
    }
    return { createdAt, idPost };
}

/**
 * Builds the Prisma condition that keeps only posts older than the cursor position.
 *
 * @param {{ createdAt: Date, idPost: string }} position - Decoded cursor.
 * @returns {object} Prisma where clause.
 */
function buildCursorWhere({ createdAt, idPost }) {
    return {
        OR: [
            { created_at: { lt: createdAt } },
            { created_at: createdAt, id_post: { lt: idPost } }
        ]
    };
}

/**
 * Maps the labels of the welcome survey to the videogame genres and platforms they match.
 *
 * @param {{ favorite_genres: unknown, active_platforms: unknown }} preference - Stored labels.
 * @returns {object|null} Prisma where clause over the post videogame, or null when nothing matches.
 */
function buildPreferenceScope({ favorite_genres: genres, active_platforms: platforms }) {
    const genreNames = toLabelList(genres).flatMap((label) => matchesFor(FEED_GENRE_MATCHES, label));
    const platformNames = toLabelList(platforms).flatMap((label) => (
        matchesFor(FEED_PLATFORM_MATCHES, label)
    ));
    if (genreNames.length === 0 && platformNames.length === 0) {
        return null;
    }
    return {
        Videogames: {
            OR: [
                { genre: { in: genreNames } },
                { platform: { in: [MULTIPLATFORM_NAME, ...platformNames] } }
            ]
        }
    };
}

/**
 * Returns the stored labels as an array, ignoring malformed JSON values.
 *
 * @param {unknown} value - Raw JSON value from GamerPreference.
 * @returns {Array<string>} The labels, or an empty array.
 */
function toLabelList(value) {
    return Array.isArray(value) ? value : [];
}

/**
 * Looks up the database names that match a survey label.
 *
 * @param {Object<string, string[]>} matches - Catalogue of survey labels and database names.
 * @param {string} label - Survey label.
 * @returns {string[]} Matching database names, or an empty array for unknown labels.
 */
function matchesFor(matches, label) {
    return Object.hasOwn(matches, label) ? matches[label] : [];
}

/**
 * Creates a repository that builds the personalized home feed of an account.
 *
 * @param {import("@prisma/client").PrismaClient} prisma - Prisma client instance.
 * @returns {{ findFeedPage: Function }} Feed repository methods.
 */
function createFeedRepository(prisma) {
    /**
     * Lists the accounts followed by the viewer.
     *
     * @param {string} viewerId - Viewer account UUID.
     * @returns {Promise<Array<string>>} Followed account UUIDs.
     */
    async function findFollowedAccountIds(viewerId) {
        const follows = await prisma.follows.findMany({
            where: { id_follower: viewerId },
            select: { id_followed: true }
        });
        return follows.map((follow) => follow.id_followed);
    }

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
     * Combines the scope, the active and visibility rules and the optional cursor.
     *
     * @param {string} viewerId - Viewer account UUID.
     * @param {object} scopeWhere - Prisma clause that selects the candidate posts.
     * @param {{ createdAt: Date, idPost: string }|null} position - Decoded cursor or null.
     * @returns {object} Prisma where clause.
     */
    function buildFeedWhere(viewerId, scopeWhere, position) {
        const conditions = position ? [scopeWhere, buildCursorWhere(position)] : [scopeWhere];
        return {
            status: "ACTIVE",
            User: {
                account_status: "ACTIVE",
                ...buildNotBlockedFilter(viewerId),
                ...buildVisibleAccountFilter(viewerId)
            },
            AND: conditions
        };
    }

    /**
     * Selects posts from followed accounts and communities the viewer belongs to or that are public.
     *
     * @param {Array<string>} followedIds - Followed account UUIDs.
     * @param {Array<string>} memberIds - Joined community UUIDs.
     * @returns {object} Prisma where clause.
     */
    function buildPersonalizedScope(followedIds, memberIds) {
        return {
            AND: [
                {
                    OR: [
                        { id_user: { in: followedIds } },
                        { id_community: { in: memberIds } },
                        { Communities: { status: "ACTIVE", type: "PUBLIC" } }
                    ]
                },
                { OR: [...buildPublicCommunityConditions(), { id_community: { in: memberIds } }] }
            ]
        };
    }

    /**
     * Checks whether any post matches a scope, ignoring pagination.
     *
     * @param {string} viewerId - Viewer account UUID.
     * @param {object} scopeWhere - Prisma clause that selects the candidate posts.
     * @returns {Promise<boolean>} True when at least one post matches.
     */
    async function hasAnyPost(viewerId, scopeWhere) {
        const match = await prisma.post.findFirst({
            where: buildFeedWhere(viewerId, scopeWhere, null),
            select: { id_post: true }
        });
        return match !== null;
    }

    /**
     * Chooses the scope for accounts without follows or communities: posts related to
     * their survey preferences when any exist, otherwise general public posts.
     *
     * @param {string} viewerId - Viewer account UUID.
     * @returns {Promise<object>} Prisma where clause.
     */
    async function buildOnboardingScope(viewerId) {
        const publicScope = { OR: buildPublicCommunityConditions() };
        const preference = await prisma.gamerPreference.findUnique({
            where: { id_user: viewerId },
            select: { favorite_genres: true, active_platforms: true }
        });
        const preferenceScope = preference ? buildPreferenceScope(preference) : null;
        if (preferenceScope === null) {
            return publicScope;
        }
        const preferredScope = { AND: [publicScope, preferenceScope] };
        return (await hasAnyPost(viewerId, preferredScope)) ? preferredScope : publicScope;
    }

    /**
     * Returns one page of the personalized feed, newest first, with an opaque cursor for the next page.
     *
     * @param {{ viewerId: string, cursor?: string|null, limit: number }} params - Page request.
     * @returns {Promise<{ posts: Array<object>, nextCursor: string|null }>} Feed page.
     */
    async function findFeedPage({ viewerId, cursor = null, limit }) {
        const followedIds = await findFollowedAccountIds(viewerId);
        const memberIds = await findJoinedCommunityIds(viewerId);
        const hasSocialGraph = followedIds.length > 0 || memberIds.length > 0;
        const scopeWhere = hasSocialGraph
            ? buildPersonalizedScope(followedIds, memberIds)
            : await buildOnboardingScope(viewerId);

        const rows = await prisma.post.findMany({
            where: buildFeedWhere(viewerId, scopeWhere, cursor ? parseFeedCursor(cursor) : null),
            select: POST_SELECT,
            orderBy: FEED_ORDER,
            take: limit + 1
        });
        const hasMore = rows.length > limit;
        const pageRows = rows.slice(0, limit);
        const joinedCommunities = new Set(memberIds);

        const censoredPosts = await applyReviewCensorship(prisma, pageRows.map((row) => ({
            ...mapPublicPost(row),
            is_community_member: joinedCommunities.has(row.id_community)
        })));
        const posts = await attachViewerReactions(prisma, censoredPosts, viewerId);

        return {
            posts,
            nextCursor: hasMore ? encodeFeedCursor(pageRows.at(-1)) : null
        };
    }

    return {
        findFeedPage
    };
}

module.exports = {
    createFeedRepository,
    parseFeedCursor
};
