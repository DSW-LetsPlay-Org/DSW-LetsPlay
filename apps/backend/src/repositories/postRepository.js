const crypto = require("node:crypto");
const {
    buildNotBlockedFilter,
    buildPublicCommunityConditions
} = require("./visibilityFilters");

const MAX_POST_IMAGES = 3;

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
    PostImages: {
        select: { image_url: true, position: true },
        orderBy: { position: "asc" }
    },
    _count: { select: { Reaction: true, Comment: true } }
};

/**
 * Converts a Prisma post row into the public post shape used by the API.
 *
 * @param {object} post - Post row selected with POST_SELECT.
 * @returns {object} Public post with flattened author, images and counters.
 */
function mapPublicPost(post) {
    const storedImages = (post.PostImages || []).map((image) => image.image_url);
    const legacyImage = post.image_url ? [post.image_url] : [];

    return {
        id_post: post.id_post,
        id_videogame: post.id_videogame,
        videogame_name: post.Videogames?.name ?? null,
        id_community: post.id_community,
        community_name: post.Communities?.name ?? null,
        content: post.content,
        image_url: post.image_url,
        image_urls: storedImages.length > 0 ? storedImages : legacyImage,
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
 * Builds the Prisma filter for active posts of an account visible to the viewer.
 *
 * @param {string} userId - Author account UUID.
 * @param {string|null} viewerId - Current account UUID.
 * @returns {object} Prisma where clause.
 */
function buildVisibleAuthorPostWhere(userId, viewerId) {
    return {
        id_user: userId,
        status: "ACTIVE",
        User: {
            account_status: "ACTIVE",
            ...buildNotBlockedFilter(viewerId)
        },
        OR: buildPublicCommunityConditions()
    };
}

/**
 * Normalizes optional text values, trimming blanks to null.
 *
 * @param {string|null|undefined} value - Raw text value.
 * @returns {string|null} Trimmed text or null.
 */
function normalizeText(value) {
    if (typeof value !== "string") {
        return null;
    }
    const trimmed = value.trim();
    return trimmed === "" ? null : trimmed;
}

/**
 * Creates a repository for creating posts and reading an account's posts.
 *
 * @param {import("@prisma/client").PrismaClient} prisma - Prisma client instance.
 * @returns {{
 *   createPost: Function,
 *   findPostsByUserId: Function
 * }} Post repository methods.
 */
function createPostRepository(prisma) {
    /**
     * Creates an active post with up to three attached images.
     *
     * @param {{
     *   idPost: string,
     *   userId: string,
     *   content: string|null,
     *   imageUrls: Array<string>,
     *   isSpoiler: boolean,
     *   videogameId: string|null
     * }} params - Post creation payload.
     * @returns {Promise<object|null>} Created post or null when the videogame is unavailable.
     */
    async function createPost({ idPost, userId, content, imageUrls, isSpoiler, videogameId }) {
        if (videogameId) {
            const videogame = await prisma.videogames.findFirst({
                where: { id_videogame: videogameId, status: "ACTIVE" },
                select: { id_videogame: true }
            });
            if (!videogame) {
                return null;
            }
        }

        const images = (imageUrls || []).slice(0, MAX_POST_IMAGES);
        const videogameRelation = videogameId
            ? { Videogames: { connect: { id_videogame: videogameId } } }
            : {};
        const post = await prisma.$transaction(async (tx) => {
            const createdPost = await tx.post.create({
                data: {
                    id_post: idPost,
                    content: normalizeText(content),
                    image_url: images[0] ?? null,
                    is_spoiler: Boolean(isSpoiler),
                    status: "ACTIVE",
                    User: { connect: { id_user: userId } },
                    ...videogameRelation,
                    PostImages: {
                        create: images.map((imageUrl, index) => ({
                            id_image: crypto.randomUUID(),
                            image_url: imageUrl,
                            position: index
                        }))
                    }
                },
                select: POST_SELECT
            });
            return createdPost;
        });

        return mapPublicPost(post);
    }

    /**
     * Finds active posts published by an account, newest first.
     *
     * @param {string} userId - Author account UUID.
     * @param {string|null} viewerId - Current account UUID.
     * @returns {Promise<Array<object>>} Public posts with author, images and counters.
     */
    async function findPostsByUserId(userId, viewerId) {
        const posts = await prisma.post.findMany({
            where: buildVisibleAuthorPostWhere(userId, viewerId),
            select: POST_SELECT,
            orderBy: { created_at: "desc" }
        });

        return posts.map(mapPublicPost);
    }

    return {
        createPost,
        findPostsByUserId
    };
}

module.exports = {
    MAX_POST_IMAGES,
    createPostRepository,
    mapPublicPost
};
