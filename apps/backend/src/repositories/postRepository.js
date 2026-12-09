const crypto = require("node:crypto");
const {
    buildNotBlockedFilter,
    buildPublicCommunityConditions,
    buildVisibleAccountFilter
} = require("./visibilityFilters");

const { applyReviewCensorship } = require("./reportRepository");

const MAX_POST_IMAGES = 3;
const POST_EDIT_WINDOW_MINUTES = 15;
const POST_EDIT_WINDOW_MS = POST_EDIT_WINDOW_MINUTES * 60 * 1000;
const POST_IMAGE_URL_PATTERN =
    /^\/uploads\/posts\/([0-9a-f-]{36})-([0-9]{8}T[0-9]{9}Z)-([0-9a-f]+)\.(png|jpg|gif|webp)$/i;

const POST_SELECT = {
    id_post: true,
    id_videogame: true,
    id_community: true,
    content: true,
    image_url: true,
    is_spoiler: true,
    created_at: true,
    updated_at: true,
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
        updated_at: post.updated_at,
        author_username: post.User.username,
        author_display_name: post.User.display_name,
        author_profile_photo_url: post.User.profile_photo_url ?? null,
        reaction_count: post._count.Reaction,
        comment_count: post._count.Comment
    };
}

/**
 * Builds the Prisma filter for active posts of an account visible to the viewer.
 * Posts of a private account are only readable by its owner and by accepted followers.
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
            ...buildNotBlockedFilter(viewerId),
            ...buildVisibleAccountFilter(viewerId)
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
 * Checks whether a post is still inside its sliding edit window.
 *
 * @param {Date} lastEditAt - Creation time or the time of the latest edit.
 * @param {Date} [now] - Current instant.
 * @returns {boolean} True while the post can still be edited.
 */
function isWithinPostEditWindow(lastEditAt, now = new Date()) {
    return now.getTime() - lastEditAt.getTime() <= POST_EDIT_WINDOW_MS;
}

/**
 * Checks whether an image URL belongs to the given post and upload layout.
 *
 * @param {unknown} imageUrl - Candidate image URL.
 * @param {string} postId - Post UUID the image must belong to.
 * @returns {boolean} True when the URL is a valid upload path for that post.
 */
function isOwnedImageUrl(imageUrl, postId) {
    if (typeof imageUrl !== "string") {
        return false;
    }
    const match = POST_IMAGE_URL_PATTERN.exec(imageUrl);
    return match !== null && match[1].toLowerCase() === postId.toLowerCase();
}

/**
 * Creates a repository for creating, reading and updating posts.
 *
 * @param {import("@prisma/client").PrismaClient} prisma - Prisma client instance.
 * @returns {{
 *   createPost: Function,
 *   findPostsByUserId: Function,
 *   updatePost: Function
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
     *   videogameId: string|null,
     *   communityId?: string|null
     * }} params - Post creation payload.
     * @returns {Promise<object|{ error: string }|null>} Created post, error descriptor, or null when missing.
     */
    async function createPost({
        idPost,
        userId,
        content,
        imageUrls,
        isSpoiler,
        videogameId,
        communityId = null
    }) {
        if (communityId) {
            if (!videogameId) {
                return { error: "COMMUNITY_VIDEOGAME_REQUIRED" };
            }
            const community = await prisma.communities.findFirst({
                where: { id_community: communityId, status: "ACTIVE" },
                select: { id_community: true }
            });
            if (!community) {
                return { error: "COMMUNITY_NOT_FOUND" };
            }
            const membership = await prisma.communityMembers.findUnique({
                where: {
                    id_community_id_user: {
                        id_community: communityId,
                        id_user: userId
                    }
                },
                select: { id_community: true }
            });
            if (!membership) {
                return { error: "COMMUNITY_MEMBERSHIP_REQUIRED" };
            }
            const linkedGame = await prisma.communityVideogames.findUnique({
                where: {
                    id_community_id_videogame: {
                        id_community: communityId,
                        id_videogame: videogameId
                    }
                },
                select: {
                    Videogames: { select: { status: true } }
                }
            });
            if (!linkedGame || linkedGame.Videogames?.status !== "ACTIVE") {
                return { error: "VIDEOGAME_NOT_IN_COMMUNITY" };
            }
        } else if (videogameId) {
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
        const communityRelation = communityId
            ? { Communities: { connect: { id_community: communityId } } }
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
                    ...communityRelation,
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

        return applyReviewCensorship(prisma, posts.map(mapPublicPost));
    }

    /**
     * Updates the editable fields of an active post owned by the given account.
     *
     * @param {{
     *   postId: string,
     *   userId: string,
     *   content?: string,
     *   isSpoiler?: boolean,
     *   imageUrls?: Array<string>
     * }} params - Update payload. Omitted fields keep their current value.
     * @returns {Promise<
     *   { outcome: "updated", post: object }
     *   | { outcome: "notFound" }
     *   | { outcome: "expired" }
     *   | { outcome: "invalidImage" }
     *   | { outcome: "empty" }
     * >} Update result.
     */
    async function updatePost({ postId, userId, content, isSpoiler, imageUrls }) {
        const existing = await prisma.post.findFirst({
            where: { id_post: postId, status: "ACTIVE" },
            select: {
                id_user: true,
                content: true,
                image_url: true,
                created_at: true,
                updated_at: true,
                PostImages: { select: { image_url: true } }
            }
        });

        if (!existing || existing.id_user !== userId) {
            return { outcome: "notFound" };
        }

        const lastEditAt = existing.updated_at ?? existing.created_at;
        if (!isWithinPostEditWindow(lastEditAt)) {
            return { outcome: "expired" };
        }

        if (imageUrls !== undefined) {
            const existingImageUrls = new Set([
                ...(existing.image_url ? [existing.image_url] : []),
                ...existing.PostImages.map((image) => image.image_url)
            ]);
            const hasInvalidImage = imageUrls.some((imageUrl) => (
                !existingImageUrls.has(imageUrl) && !isOwnedImageUrl(imageUrl, postId)
            ));
            if (hasInvalidImage) {
                return { outcome: "invalidImage" };
            }
        }

        const finalContent = content !== undefined ? normalizeText(content) : existing.content;
        const finalImageCount = imageUrls !== undefined
            ? imageUrls.length
            : (existing.image_url ? 1 : existing.PostImages.length);
        if (finalContent === null && finalImageCount === 0) {
            return { outcome: "empty" };
        }

        const updated = await prisma.$transaction(async (tx) => {
            if (imageUrls !== undefined) {
                await tx.postImages.deleteMany({ where: { id_post: postId } });
            }

            return tx.post.update({
                where: { id_post: postId },
                data: {
                    ...(content !== undefined ? { content: normalizeText(content) } : {}),
                    ...(isSpoiler !== undefined ? { is_spoiler: isSpoiler } : {}),
                    ...(imageUrls !== undefined ? {
                        image_url: imageUrls[0] ?? null,
                        ...(imageUrls.length > 0 ? {
                            PostImages: {
                                create: imageUrls.map((imageUrl, index) => ({
                                    id_image: crypto.randomUUID(),
                                    image_url: imageUrl,
                                    position: index
                                }))
                            }
                        } : {})
                    } : {})
                },
                select: POST_SELECT
            });
        });

        return { outcome: "updated", post: mapPublicPost(updated) };
    }

    return {
        createPost,
        findPostsByUserId,
        updatePost
    };
}

/**
 * Annotates mapped posts with viewer_has_reacted when a viewer session is present.
 *
 * @param {import("@prisma/client").PrismaClient} prisma - Prisma client instance.
 * @param {Array<object>} posts - Mapped posts.
 * @param {string|null|undefined} viewerId - Signed-in viewer UUID.
 * @returns {Promise<Array<object>>} Posts annotated with viewer_has_reacted.
 */
async function attachViewerReactions(prisma, posts, viewerId) {
    if (!viewerId || !Array.isArray(posts) || posts.length === 0 || !prisma?.reaction?.findMany) {
        return posts;
    }

    const postIds = posts.map((post) => post.id_post).filter(Boolean);
    if (postIds.length === 0) {
        return posts;
    }

    const rows = await prisma.reaction.findMany({
        where: {
            id_user: viewerId,
            id_post: { in: postIds }
        },
        select: { id_post: true }
    });
    const reactedSet = new Set(rows.map((row) => row.id_post));
    return posts.map((post) => ({
        ...post,
        viewer_has_reacted: reactedSet.has(post.id_post)
    }));
}

module.exports = {
    MAX_POST_IMAGES,
    POST_EDIT_WINDOW_MINUTES,
    POST_SELECT,
    attachViewerReactions,
    createPostRepository,
    isOwnedImageUrl,
    isWithinPostEditWindow,
    mapPublicPost
};
