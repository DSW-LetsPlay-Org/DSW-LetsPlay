const express = require("express");
const { createRequireSession } = require("../auth/authMiddleware");
const {
    MODERATION_ACTIONS,
    INAPPROPRIATE_CONTENT_ERROR_KEY,
    INAPPROPRIATE_CONTENT_MESSAGE,
    analyzeContent,
    createAutoReportHelper
} = require("../moderation/contentModerator");

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_POST_CONTENT_LENGTH = 2000;
const MAX_IMAGE_URL_LENGTH = 500;

/**
 * Creates the Express router for public videogame catalog endpoints.
 *
 * @param {{
 *   findPublicVideogames: Function,
 *   findPublicVideogameFilters: Function,
 *   findPublicVideogameById: Function,
 *   findRelatedCommunitiesByVideogameId: Function,
 *   findPublicPostsByVideogameId: Function,
 *   findCommentsByPostId: Function,
 *   createPublicPostForVideogame: Function
 * }} repository - Videogame repository instance.
 * @param {object} [authRepository] - Optional auth repository for session checks.
 * @param {{ createReport?: Function }} [reportRepository] - Optional report repository.
 * @returns {import("express").Router} Configured Express router.
 */
function createVideogamesRouter(repository, authRepository, reportRepository) {
    const router = express.Router();
    const autoReport = createAutoReportHelper(reportRepository);
    const requireSession = authRepository
        ? createRequireSession(authRepository)
        : (_req, _res, next) => next();

    router.get("/", async (req, res) => {
        const genre = typeof req.query.genre === "string" ? req.query.genre : undefined;
        const platform = typeof req.query.platform === "string" ? req.query.platform : undefined;
        const search = typeof req.query.search === "string" ? req.query.search : undefined;

        const videogames = await repository.findPublicVideogames({
            genre,
            platform,
            search
        });

        res.status(200).json({ videogames });
    });

    // Registered before /:id so "filters" is not treated as a videogame UUID.
    router.get("/filters", async (_req, res) => {
        const filters = await repository.findPublicVideogameFilters();
        res.status(200).json(filters);
    });

    // Registered before /:id so "/posts/:postId/comments" is not shadowed.
    router.get("/posts/:postId/comments", requireSession, async (req, res) => {
        const { postId } = req.params;
        if (!UUID_REGEX.test(postId)) {
            res.status(400).json({ error: "Invalid post id" });
            return;
        }

        const comments = await repository.findCommentsByPostId(
            postId,
            req.currentUser?.id_user
        );
        res.status(200).json({ comments });
    });

    router.get("/:id", async (req, res) => {
        const { id } = req.params;
        if (!UUID_REGEX.test(id)) {
            res.status(400).json({ error: "Invalid videogame id" });
            return;
        }

        const videogame = await repository.findPublicVideogameById(id);
        if (!videogame) {
            res.status(404).json({ error: "Videogame not found" });
            return;
        }

        res.status(200).json({ videogame });
    });

    router.get("/:id/communities", async (req, res) => {
        const { id } = req.params;
        if (!UUID_REGEX.test(id)) {
            res.status(400).json({ error: "Invalid videogame id" });
            return;
        }

        const communities = await repository.findRelatedCommunitiesByVideogameId(id);
        res.status(200).json({ communities });
    });

    router.get("/:id/posts", requireSession, async (req, res) => {
        const { id } = req.params;
        if (!UUID_REGEX.test(id)) {
            res.status(400).json({ error: "Invalid videogame id" });
            return;
        }

        const posts = await repository.findPublicPostsByVideogameId(
            id,
            req.currentUser?.id_user
        );
        res.status(200).json({ posts });
    });

    router.post("/:id/posts", requireSession, async (req, res) => {
        const { id } = req.params;
        if (!UUID_REGEX.test(id)) {
            res.status(400).json({ error: "Invalid videogame id" });
            return;
        }

        const { content, imageUrl, isSpoiler } = req.body || {};

        if (content !== undefined && content !== null && typeof content !== "string") {
            res.status(400).json({ error: "Invalid post content" });
            return;
        }

        if (imageUrl !== undefined && imageUrl !== null && typeof imageUrl !== "string") {
            res.status(400).json({ error: "Invalid image URL" });
            return;
        }

        const trimmedContent = typeof content === "string" ? content.trim() : "";
        const trimmedImageUrl = typeof imageUrl === "string" ? imageUrl.trim() : "";

        if (trimmedContent.length === 0 && trimmedImageUrl.length === 0) {
            res.status(400).json({ error: "Post content or imageUrl is required" });
            return;
        }

        if (trimmedContent.length > MAX_POST_CONTENT_LENGTH) {
            res.status(400).json({ error: "Post content must be 2000 characters or fewer" });
            return;
        }

        if (trimmedImageUrl.length > MAX_IMAGE_URL_LENGTH) {
            res.status(400).json({ error: "Image URL must be 500 characters or fewer" });
            return;
        }

        const analysis = trimmedContent.length > 0 ? analyzeContent(trimmedContent) : null;
        if (analysis && analysis.action === MODERATION_ACTIONS.BLOCK) {
            res.status(400).json({
                error: INAPPROPRIATE_CONTENT_MESSAGE,
                errorKey: INAPPROPRIATE_CONTENT_ERROR_KEY
            });
            return;
        }

        const post = await repository.createPublicPostForVideogame({
            videogameId: id,
            userId: req.currentUser?.id_user,
            content: trimmedContent || null,
            imageUrl: trimmedImageUrl || null,
            isSpoiler: Boolean(isSpoiler)
        });

        if (!post) {
            res.status(404).json({ error: "Videogame not found" });
            return;
        }

        if (analysis && analysis.action === MODERATION_ACTIONS.FLAG) {
            await autoReport.recordFlaggedContent({
                reporterId: post.id_user || userId || undefined,
                contentType: "POST",
                reportedContentId: post.id_post,
                analysis,
                contextLabel: "Videogame post"
            });
        }

        res.status(201).json({ post });
    });

    const rejectCatalogMutation = (_req, res) => {
        res.status(403).json({
            error: "Official videogame catalog cannot be modified by users",
            code: "CATALOG_READ_ONLY"
        });
    };

    router.post("/", rejectCatalogMutation);
    router.put("/:id", rejectCatalogMutation);
    router.patch("/:id", rejectCatalogMutation);
    router.delete("/:id", rejectCatalogMutation);

    return router;
}

module.exports = {
    createVideogamesRouter
};
