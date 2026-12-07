const express = require("express");
const { createRequireSession } = require("../auth/authMiddleware");
const { MAX_POST_IMAGES } = require("../repositories/postRepository");

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_POST_CONTENT_LENGTH = 2000;
const POST_IMAGE_URL_PATTERN =
    /^\/uploads\/posts\/([0-9a-f-]{36})-([0-9]{8}T[0-9]{9}Z)-([0-9a-f]+)\.(png|jpg|gif|webp)$/i;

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
 * Validates the post creation payload and returns a normalized shape or an error message.
 *
 * @param {object} body - Raw request body.
 * @returns {{ value: object }|{ error: string }} Validation result.
 */
function parsePostPayload(body) {
    const { idPost, content, imageUrls, isSpoiler, videogameId } = body || {};

    if (typeof idPost !== "string" || !UUID_REGEX.test(idPost)) {
        return { error: "Invalid post id" };
    }

    if (content !== undefined && content !== null && typeof content !== "string") {
        return { error: "Invalid post content" };
    }

    const trimmedContent = typeof content === "string" ? content.trim() : "";
    if (trimmedContent.length > MAX_POST_CONTENT_LENGTH) {
        return { error: "Post content must be 2000 characters or fewer" };
    }

    const rawImages = imageUrls === undefined || imageUrls === null ? [] : imageUrls;
    if (!Array.isArray(rawImages) || rawImages.length > MAX_POST_IMAGES) {
        return { error: "A post can include up to 3 images" };
    }

    if (!rawImages.every((imageUrl) => isOwnedImageUrl(imageUrl, idPost))) {
        return { error: "Invalid post image" };
    }

    if (videogameId !== undefined && videogameId !== null
        && (typeof videogameId !== "string" || !UUID_REGEX.test(videogameId))) {
        return { error: "Invalid videogame id" };
    }

    if (trimmedContent === "" && rawImages.length === 0) {
        return { error: "Post content or image is required" };
    }

    return {
        value: {
            idPost,
            content: trimmedContent || null,
            imageUrls: rawImages,
            isSpoiler: Boolean(isSpoiler),
            videogameId: videogameId ?? null
        }
    };
}

/**
 * Creates the Express router for general post endpoints.
 *
 * @param {{
 *   createPost: Function,
 *   findPostsByUserId: Function
 * }} postRepository - Post repository instance.
 * @param {{ findActiveSessionUser: Function }} [authRepository] - Auth repository instance.
 * @returns {import("express").Router} Configured Express router.
 */
function createPostsRouter(postRepository, authRepository) {
    const router = express.Router();
    const requireSession = authRepository
        ? createRequireSession(authRepository)
        : (_req, _res, next) => next();

    router.get("/user/:userId", requireSession, async (req, res, next) => {
        try {
            const { userId } = req.params;
            if (!UUID_REGEX.test(userId)) {
                res.status(400).json({ error: "Invalid user id" });
                return;
            }

            const posts = await postRepository.findPostsByUserId(
                userId,
                req.currentUser?.id_user ?? null
            );
            res.status(200).json({ posts });
        } catch (error) {
            next(error);
        }
    });

    router.post("/", requireSession, async (req, res, next) => {
        try {
            const parsed = parsePostPayload(req.body);
            if (parsed.error) {
                res.status(400).json({ error: parsed.error });
                return;
            }

            const post = await postRepository.createPost({
                ...parsed.value,
                userId: req.currentUser.id_user
            });

            if (!post) {
                res.status(404).json({ error: "Videogame not found" });
                return;
            }

            res.status(201).json({ post });
        } catch (error) {
            if (error?.code === "P2002") {
                res.status(409).json({ error: "Post already exists" });
                return;
            }
            next(error);
        }
    });

    return router;
}

module.exports = {
    createPostsRouter,
    parsePostPayload
};
