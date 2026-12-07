const express = require("express");
const { createRequireSession } = require("../auth/authMiddleware");
const { parseFeedCursor } = require("../repositories/feedRepository");

const DEFAULT_FEED_PAGE_SIZE = 20;
const MAX_FEED_PAGE_SIZE = 50;

/**
 * Validates the feed query string and returns the page size and optional cursor.
 *
 * @param {object} query - Raw request query.
 * @returns {{ value: { limit: number, cursor: string|null } }|{ error: string }} Validation result.
 */
function parseFeedQuery(query) {
    const { limit, cursor } = query;
    const rawLimit = limit === undefined ? DEFAULT_FEED_PAGE_SIZE : Number(limit);
    const isValidLimit = typeof limit !== "object"
        && Number.isInteger(rawLimit)
        && rawLimit >= 1
        && rawLimit <= MAX_FEED_PAGE_SIZE;
    if (!isValidLimit) {
        return { error: `limit must be an integer between 1 and ${MAX_FEED_PAGE_SIZE}` };
    }

    if (cursor !== undefined && parseFeedCursor(cursor) === null) {
        return { error: "Invalid feed cursor" };
    }

    return { value: { limit: rawLimit, cursor: cursor ?? null } };
}

/**
 * Creates the Express router for the personalized home feed of the signed-in account.
 *
 * @param {{ findFeedPage: Function }} feedRepository - Feed repository instance.
 * @param {{ findActiveSessionUser: Function }} authRepository - Auth repository instance.
 * @returns {import("express").Router} Configured Express router.
 */
function createFeedRouter(feedRepository, authRepository) {
    const router = express.Router();
    const requireSession = createRequireSession(authRepository);

    router.get("/", requireSession, async (req, res, next) => {
        try {
            const parsed = parseFeedQuery(req.query);
            if (parsed.error) {
                res.status(400).json({ error: parsed.error });
                return;
            }

            const page = await feedRepository.findFeedPage({
                viewerId: req.currentUser.id_user,
                ...parsed.value
            });
            res.status(200).json(page);
        } catch (error) {
            next(error);
        }
    });

    return router;
}

module.exports = {
    createFeedRouter,
    parseFeedQuery
};
