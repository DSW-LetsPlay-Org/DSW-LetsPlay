const express = require("express");
const { createRequireSession } = require("../auth/authMiddleware");

const MIN_QUERY_LENGTH = 2;
const MAX_QUERY_LENGTH = 80;
const DEFAULT_LIMIT = 10;
const MAX_LIMIT = 20;
const MAX_OFFSET = 1000;
const SEARCH_TYPES = new Set(["all", "users", "games", "communities", "posts"]);

/**
 * Reads a non-negative integer from a query string value.
 *
 * @param {unknown} value - Raw query value.
 * @param {number} fallback - Value used when the parameter is absent.
 * @returns {number|null} Parsed integer, or null when it is not a valid value.
 */
function parseInteger(value, fallback) {
    if (value === undefined) {
        return fallback;
    }
    if (typeof value !== "string" || !/^\d+$/.test(value)) {
        return null;
    }
    return Number(value);
}

/**
 * Validates the global search query string.
 *
 * @param {object} query - Raw Express query object.
 * @returns {{ value: { query: string, type: string, limit: number, offset: number } }
 *   | { error: string }} Parsed request or a user-facing validation error.
 */
function parseSearchQuery(query) {
    const { q, type, limit, offset } = query;
    if (typeof q !== "string") {
        return { error: "q must be a text query" };
    }
    const queryText = q.trim();
    if (queryText.length < MIN_QUERY_LENGTH) {
        return { error: `q must have at least ${MIN_QUERY_LENGTH} characters` };
    }
    if (queryText.length > MAX_QUERY_LENGTH) {
        return { error: `q must have at most ${MAX_QUERY_LENGTH} characters` };
    }

    const resolvedType = type === undefined ? "all" : type;
    if (typeof resolvedType !== "string" || !SEARCH_TYPES.has(resolvedType)) {
        return { error: "type must be one of all, users, games, communities or posts" };
    }

    const resolvedLimit = parseInteger(limit, DEFAULT_LIMIT);
    if (resolvedLimit === null || resolvedLimit < 1 || resolvedLimit > MAX_LIMIT) {
        return { error: `limit must be an integer between 1 and ${MAX_LIMIT}` };
    }

    const resolvedOffset = parseInteger(offset, 0);
    if (resolvedOffset === null || resolvedOffset > MAX_OFFSET) {
        return { error: `offset must be an integer between 0 and ${MAX_OFFSET}` };
    }
    if (resolvedType === "all" && resolvedOffset !== 0) {
        return { error: "offset is only supported for a single result type" };
    }

    return {
        value: {
            query: queryText,
            type: resolvedType,
            limit: resolvedLimit,
            offset: resolvedOffset
        }
    };
}

/**
 * Creates the Express router for the signed-in global search.
 *
 * @param {{ search: Function }} searchRepository - Search repository instance.
 * @param {{ findActiveSessionUser: Function }} authRepository - Auth repository instance.
 * @returns {import("express").Router} Configured Express router.
 */
function createSearchRouter(searchRepository, authRepository) {
    const router = express.Router();
    const requireSession = createRequireSession(authRepository);

    router.get("/", requireSession, async (req, res, next) => {
        try {
            const parsed = parseSearchQuery(req.query);
            if (parsed.error) {
                res.status(400).json({ error: parsed.error });
                return;
            }

            const results = await searchRepository.search({
                viewerId: req.currentUser.id_user,
                ...parsed.value
            });
            res.status(200).json({
                query: parsed.value.query,
                type: parsed.value.type,
                ...results
            });
        } catch (error) {
            next(error);
        }
    });

    return router;
}

module.exports = {
    createSearchRouter,
    parseSearchQuery
};
