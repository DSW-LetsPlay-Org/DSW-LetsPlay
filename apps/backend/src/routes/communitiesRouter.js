const express = require("express");
const { createRequireSession } = require("../auth/authMiddleware");

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 50;

/**
 * Parses pagination query parameters safely.
 *
 * @param {object} query - Express request query.
 * @returns {{ limit: number, offset: number }|null} Bounded pagination or null when invalid.
 */
function parsePagination(query) {
    const parseIntParam = (value, fallback) => {
        if (value === undefined) {
            return fallback;
        }
        if (typeof value !== "string" || !/^\d+$/.test(value)) {
            return null;
        }
        return Number(value);
    };
    const limit = parseIntParam(query.limit, DEFAULT_LIMIT);
    const offset = parseIntParam(query.offset, 0);
    if (limit === null || offset === null || limit < 1 || !Number.isSafeInteger(offset)) {
        return null;
    }
    return { limit: Math.min(limit, MAX_LIMIT), offset };
}

/**
 * Creates the Express router for communities and community posts.
 *
 * @param {{ findActiveSessionUser: Function }} authRepository - Session auth repository.
 * @param {object} communitiesRepository - Communities repository.
 * @returns {import("express").Router} Configured Express router.
 */
function createCommunitiesRouter(authRepository, communitiesRepository) {
    const router = express.Router();
    const requireSession = createRequireSession(authRepository);

    router.use(requireSession);

    router.get("/", async (req, res, next) => {
        try {
            const communities = await communitiesRepository.listCommunities(req.currentUser.id_user);
            res.status(200).json({ communities });
        } catch (error) {
            next(error);
        }
    });

    router.get("/:communityId", async (req, res, next) => {
        try {
            const { communityId } = req.params;
            if (!UUID_REGEX.test(communityId)) {
                res.status(400).json({ error: "Invalid community id" });
                return;
            }
            const result = await communitiesRepository.findCommunityById(
                communityId,
                req.currentUser.id_user
            );
            if (!result) {
                res.status(404).json({ error: "Community not found" });
                return;
            }
            res.status(200).json(result);
        } catch (error) {
            next(error);
        }
    });

    router.get("/:communityId/posts", async (req, res, next) => {
        try {
            const { communityId } = req.params;
            if (!UUID_REGEX.test(communityId)) {
                res.status(400).json({ error: "Invalid community id" });
                return;
            }
            const pagination = parsePagination(req.query);
            if (!pagination) {
                res.status(400).json({ error: "Invalid pagination" });
                return;
            }
            const result = await communitiesRepository.listCommunityPosts(
                communityId,
                req.currentUser.id_user,
                pagination
            );
            if (!result) {
                res.status(404).json({ error: "Community not found" });
                return;
            }
            res.status(200).json(result);
        } catch (error) {
            next(error);
        }
    });

    router.post("/:communityId/join", async (req, res, next) => {
        try {
            const { communityId } = req.params;
            if (!UUID_REGEX.test(communityId)) {
                res.status(400).json({ error: "Invalid community id" });
                return;
            }
            const result = await communitiesRepository.joinPublicCommunity(
                communityId,
                req.currentUser.id_user
            );
            if (!result) {
                res.status(404).json({ error: "Community not found" });
                return;
            }
            if ("error" in result && result.error === "PRIVATE_COMMUNITY") {
                res.status(403).json({ error: "Private communities require approval to join" });
                return;
            }
            res.status(200).json(result);
        } catch (error) {
            next(error);
        }
    });

    return router;
}

module.exports = {
    createCommunitiesRouter
};
