const crypto = require("node:crypto");
const express = require("express");
const { createRequireSession } = require("../auth/authMiddleware");
const {
    MODERATION_ACTIONS,
    analyzeContent,
    createAutoReportHelper
} = require("../moderation/contentModerator");
const {
    rejectBlockedContent,
    createSpamFloodGuard,
    rejectSpamFlood
} = require("../moderation/moderationGuard");
const {
    MAX_POST_IMAGES,
    isOwnedImageUrl
} = require("../repositories/postRepository");

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_POST_CONTENT_LENGTH = 2000;
const POST_UPDATE_FAILURES = {
    notFound: { status: 404, error: "Post not found" },
    expired: { status: 403, error: "Post edit window has expired" },
    invalidImage: { status: 400, error: "Invalid post image" },
    empty: { status: 400, error: "Post content or image is required" }
};

/**
 * Validates the post creation payload and returns a normalized shape or an error message.
 *
 * @param {object} body - Raw request body.
 * @returns {{ value: object }|{ error: string }} Validation result.
 */
function parsePostPayload(body) {
    const { idPost, content, imageUrls, isSpoiler, videogameId, communityId } = body || {};

    const rawImages = imageUrls === undefined || imageUrls === null ? [] : imageUrls;
    let resolvedPostId = idPost;
    if ((resolvedPostId === undefined || resolvedPostId === null)
        && (!Array.isArray(rawImages) || rawImages.length === 0)) {
        resolvedPostId = crypto.randomUUID();
    }
    if (typeof resolvedPostId !== "string" || !UUID_REGEX.test(resolvedPostId)) {
        return { error: "Invalid post id" };
    }

    if (content !== undefined && content !== null && typeof content !== "string") {
        return { error: "Invalid post content" };
    }

    const trimmedContent = typeof content === "string" ? content.trim() : "";
    if (trimmedContent.length > MAX_POST_CONTENT_LENGTH) {
        return { error: "Post content must be 2000 characters or fewer" };
    }

    if (!Array.isArray(rawImages) || rawImages.length > MAX_POST_IMAGES) {
        return { error: "A post can include up to 3 images" };
    }

    if (!rawImages.every((imageUrl) => isOwnedImageUrl(imageUrl, resolvedPostId))) {
        return { error: "Invalid post image" };
    }

    if (videogameId !== undefined && videogameId !== null
        && (typeof videogameId !== "string" || !UUID_REGEX.test(videogameId))) {
        return { error: "Invalid videogame id" };
    }

    if (communityId !== undefined && communityId !== null
        && (typeof communityId !== "string" || !UUID_REGEX.test(communityId))) {
        return { error: "Invalid community id" };
    }

    if (communityId && !videogameId) {
        return { error: "A videogame linked to the community is required" };
    }

    if (trimmedContent === "" && rawImages.length === 0) {
        return { error: "Post content or image is required" };
    }

    return {
        value: {
            idPost: resolvedPostId,
            content: trimmedContent || null,
            imageUrls: rawImages,
            isSpoiler: Boolean(isSpoiler),
            videogameId: videogameId ?? null,
            communityId: communityId ?? null
        }
    };
}

/**
 * Validates the post update payload and returns only the supplied fields.
 *
 * @param {object} body - Raw request body.
 * @returns {{ value: object }|{ error: string }} Validation result.
 */
function parsePostUpdatePayload(body) {
    const { content, isSpoiler, imageUrls } = body || {};
    const hasContent = content !== undefined;
    const hasSpoiler = isSpoiler !== undefined;
    const hasImages = imageUrls !== undefined;

    if (!hasContent && !hasSpoiler && !hasImages) {
        return { error: "At least one field is required" };
    }

    if (hasContent && typeof content !== "string") {
        return { error: "Invalid post content" };
    }

    const trimmedContent = hasContent ? content.trim() : undefined;
    if (hasContent && trimmedContent.length > MAX_POST_CONTENT_LENGTH) {
        return { error: `Post content must be ${MAX_POST_CONTENT_LENGTH} characters or fewer` };
    }

    if (hasSpoiler && typeof isSpoiler !== "boolean") {
        return { error: "Invalid spoiler flag" };
    }

    if (hasImages && (!Array.isArray(imageUrls) || imageUrls.length > MAX_POST_IMAGES)) {
        return { error: "A post can include up to 3 images" };
    }

    if (hasImages && !imageUrls.every((imageUrl) => typeof imageUrl === "string")) {
        return { error: "Invalid post image" };
    }

    return {
        value: {
            ...(hasContent ? { content: trimmedContent } : {}),
            ...(hasSpoiler ? { isSpoiler } : {}),
            ...(hasImages ? { imageUrls } : {})
        }
    };
}

/**
 * Writes the HTTP response for a post update result.
 *
 * @param {import("express").Response} res - Express response.
 * @param {object} result - Repository update result.
 * @returns {void}
 */
function sendUpdateResult(res, result) {
    if (result.outcome === "updated") {
        res.status(200).json({ post: result.post });
        return;
    }

    const failure = POST_UPDATE_FAILURES[result.outcome];
    res.status(failure.status).json({ error: failure.error });
}

/**
 * Records an automatic moderation report for a flagged post without breaking the request.
 *
 * @param {{ recordFlaggedContent: Function }} autoReport - Auto-report helper.
 * @param {{ action: string }} analysis - Moderation analysis of the post text.
 * @param {{ reporterId: string, reportedContentId: string }} attribution - Report attribution.
 * @returns {Promise<void>} Resolves once the report attempt finishes.
 */
async function recordFlaggedPost(autoReport, analysis, { reporterId, reportedContentId }) {
    if (analysis.action !== MODERATION_ACTIONS.FLAG) {
        return;
    }

    await autoReport.recordFlaggedContent({
        reporterId,
        contentType: "POST",
        reportedContentId,
        analysis,
        contextLabel: "Post"
    });
}

/**
 * Creates the Express router for general post endpoints.
 *
 * @param {{
 *   createPost: Function,
 *   findPostsByUserId: Function,
 *   updatePost: Function
 * }} postRepository - Post repository instance.
 * @param {{ findActiveSessionUser: Function }} [authRepository] - Auth repository instance.
 * @param {{ createReport?: Function }} [reportRepository] - Optional report repository.
 * @returns {import("express").Router} Configured Express router.
 */
function createPostsRouter(
    postRepository,
    authRepository,
    reportRepository,
    notificationsRepository = null
) {
    const router = express.Router();
    const autoReport = createAutoReportHelper(reportRepository);
    const spamGuard = createSpamFloodGuard();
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

            const analysis = analyzeContent(parsed.value.content ?? "");
            if (rejectBlockedContent(res, analysis)) {
                return;
            }
            if (rejectSpamFlood(res, spamGuard, req.currentUser?.id_user, "posts", parsed.value.content ?? "")) {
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
            if ("error" in post) {
                const communityErrors = {
                    COMMUNITY_VIDEOGAME_REQUIRED: { status: 400, error: "A videogame linked to the community is required" },
                    COMMUNITY_NOT_FOUND: { status: 404, error: "Community not found" },
                    COMMUNITY_MEMBERSHIP_REQUIRED: { status: 403, error: "You must be a member of the community to post" },
                    VIDEOGAME_NOT_IN_COMMUNITY: { status: 400, error: "Selected videogame is not linked to this community" }
                };
                const mapped = communityErrors[post.error] || { status: 400, error: "Invalid community post" };
                res.status(mapped.status).json({ error: mapped.error, errorKey: post.error });
                return;
            }

            await recordFlaggedPost(autoReport, analysis, {
                reporterId: req.currentUser.id_user,
                reportedContentId: post.id_post
            });

            if (notificationsRepository?.notifyMentions) {
                try {
                    await notificationsRepository.notifyMentions({
                        actorId: req.currentUser.id_user,
                        text: parsed.value.content ?? "",
                        postId: post.id_post
                    });
                } catch (notifError) {
                    console.error("Failed to create post mention notifications:", notifError);
                }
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

    router.post("/:postId/reactions", requireSession, async (req, res, next) => {
        try {
            const { postId } = req.params;
            if (!UUID_REGEX.test(postId)) {
                res.status(400).json({ error: "Invalid post id" });
                return;
            }
            if (!notificationsRepository?.togglePostReaction) {
                res.status(501).json({ error: "Reactions not configured" });
                return;
            }

            const result = await notificationsRepository.togglePostReaction(
                postId,
                req.currentUser.id_user
            );
            if (!result) {
                res.status(404).json({ error: "Post not found" });
                return;
            }
            res.status(200).json(result);
        } catch (error) {
            next(error);
        }
    });

    router.patch("/:postId", requireSession, async (req, res, next) => {
        try {
            const { postId } = req.params;
            if (!UUID_REGEX.test(postId)) {
                res.status(400).json({ error: "Invalid post id" });
                return;
            }

            const parsed = parsePostUpdatePayload(req.body);
            if (parsed.error) {
                res.status(400).json({ error: parsed.error });
                return;
            }

            const analysis = analyzeContent(parsed.value.content ?? "");
            if (rejectBlockedContent(res, analysis)) {
                return;
            }
            if (rejectSpamFlood(res, spamGuard, req.currentUser?.id_user, "posts", parsed.value.content ?? "")) {
                return;
            }

            const result = await postRepository.updatePost({
                postId,
                userId: req.currentUser.id_user,
                ...parsed.value
            });

            if (result.outcome === "updated") {
                await recordFlaggedPost(autoReport, analysis, {
                    reporterId: req.currentUser.id_user,
                    reportedContentId: result.post.id_post
                });
            }

            sendUpdateResult(res, result);
        } catch (error) {
            if (error?.code === "P2025") {
                res.status(404).json({ error: "Post not found" });
                return;
            }
            next(error);
        }
    });

    return router;
}

module.exports = {
    createPostsRouter,
    parsePostPayload,
    parsePostUpdatePayload
};
