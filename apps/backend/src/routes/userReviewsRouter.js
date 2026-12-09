const express = require("express");
const { createRequireSession } = require("../auth/authMiddleware");
const { analyzeContent } = require("../moderation/contentModerator");
const { rejectBlockedContent } = require("../moderation/moderationGuard");

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MIN_RATING = 1;
const MAX_RATING = 5;
const MAX_COMMENT_LENGTH = 500;
const DEFAULT_LIMIT = 10;
const MAX_LIMIT = 50;

/**
 * Parses pagination query parameters safely.
 *
 * @param {object} query - Request query object.
 * @returns {{ limit: number, offset: number }|null} Bounded pagination or null if invalid.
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
 * Validates the rating and optional review comment payload.
 *
 * @param {unknown} body - Request body.
 * @returns {{ rating: number, comment: string|null }|{ error: string }} Validated payload or error.
 */
function parseReviewInput(body) {
    if (!body || typeof body !== "object") {
        return { error: "Invalid review payload" };
    }

    const { rating, comment } = body;
    if (!Number.isInteger(rating) || rating < MIN_RATING || rating > MAX_RATING) {
        return { error: "Rating must be an integer between 1 and 5" };
    }

    if (comment !== undefined && comment !== null && typeof comment !== "string") {
        return { error: "Review comment must be a string" };
    }

    const trimmedComment = typeof comment === "string" ? comment.trim() : "";
    if (trimmedComment.length > MAX_COMMENT_LENGTH) {
        return { error: "Review comment cannot exceed 500 characters" };
    }

    return {
        rating,
        comment: trimmedComment === "" ? null : trimmedComment
    };
}

/**
 * Creates the Express router for user profile statistics, ratings, and reviews.
 *
 * @param {{ findActiveSessionUser: Function }} authRepository - Session auth repository.
 * @param {object} userReviewsRepository - User reviews and stats repository.
 * @returns {import("express").Router} Configured Express router.
 */
function createUserReviewsRouter(authRepository, userReviewsRepository) {
    const router = express.Router();
    const requireSession = createRequireSession(authRepository);

    router.use(requireSession);

    router.get("/:userId/stats", async (req, res, next) => {
        try {
            const { userId } = req.params;
            if (!UUID_REGEX.test(userId)) {
                res.status(400).json({ error: "Invalid user id" });
                return;
            }

            const result = await userReviewsRepository.getUserStats(userId, req.currentUser.id_user);
            if (!result) {
                res.status(404).json({ error: "User not found" });
                return;
            }

            res.status(200).json(result);
        } catch (error) {
            next(error);
        }
    });

    router.get("/:userId/reviews", async (req, res, next) => {
        try {
            const { userId } = req.params;
            if (!UUID_REGEX.test(userId)) {
                res.status(400).json({ error: "Invalid user id" });
                return;
            }

            const pagination = parsePagination(req.query);
            if (!pagination) {
                res.status(400).json({ error: "Invalid pagination" });
                return;
            }

            const result = await userReviewsRepository.listUserReviews(
                userId,
                req.currentUser.id_user,
                pagination
            );
            if (!result) {
                res.status(404).json({ error: "User not found" });
                return;
            }

            res.status(200).json(result);
        } catch (error) {
            next(error);
        }
    });

    router.put("/:userId/reviews", async (req, res, next) => {
        try {
            const { userId } = req.params;
            const viewerId = req.currentUser.id_user;

            if (!UUID_REGEX.test(userId)) {
                res.status(400).json({ error: "Invalid user id" });
                return;
            }
            if (userId.toLowerCase() === viewerId.toLowerCase()) {
                res.status(400).json({ error: "You cannot review your own profile" });
                return;
            }

            const parsed = parseReviewInput(req.body);
            if ("error" in parsed) {
                res.status(400).json({ error: parsed.error });
                return;
            }

            if (parsed.comment !== null) {
                const analysis = analyzeContent(parsed.comment);
                if (rejectBlockedContent(res, analysis)) {
                    return;
                }
            }

            const result = await userReviewsRepository.upsertUserReview(viewerId, userId, parsed);
            if (!result) {
                res.status(404).json({ error: "User not found" });
                return;
            }

            res.status(200).json(result);
        } catch (error) {
            next(error);
        }
    });

    router.delete("/:userId/reviews", async (req, res, next) => {
        try {
            const { userId } = req.params;
            if (!UUID_REGEX.test(userId)) {
                res.status(400).json({ error: "Invalid user id" });
                return;
            }

            const result = await userReviewsRepository.deleteUserReview(
                req.currentUser.id_user,
                userId
            );
            if (!result) {
                res.status(404).json({ error: "Review not found" });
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
    createUserReviewsRouter,
    parseReviewInput
};
