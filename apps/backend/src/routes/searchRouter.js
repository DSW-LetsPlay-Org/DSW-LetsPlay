const express = require("express");
const { createRequireSession } = require("../auth/authMiddleware");

const MIN_QUERY_LENGTH = 2;
const MAX_QUERY_LENGTH = 80;
const MAX_FILTER_LENGTH = 100;
const MAX_FILTER_VALUES = 10;
const DEFAULT_LIMIT = 10;
const MAX_LIMIT = 20;
const MAX_OFFSET = 1000;
const SEARCH_TYPES = new Set(["all", "users", "games", "communities", "posts"]);
const VISIBILITY_VALUES = new Set(["all", "public", "private"]);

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
 * Reads one or more exact-match values from the query string.
 *
 * @param {unknown} value - Raw query value.
 * @param {string} label - Parameter name used in validation errors.
 * @returns {{ value: Array<string> } | { error: string }} Parsed values or error.
 */
function parseFilterList(value, label) {
    if (value === undefined) {
        return { value: [] };
    }
    const rawValues = Array.isArray(value) ? value : [value];
    if (rawValues.some((item) => typeof item !== "string")) {
        return { error: `${label} must be a text value` };
    }

    const values = [];
    for (const rawValue of rawValues) {
        const trimmed = rawValue.trim();
        if (trimmed === "") {
            continue;
        }
        if (trimmed.length > MAX_FILTER_LENGTH) {
            return { error: `${label} must have at most ${MAX_FILTER_LENGTH} characters` };
        }
        if (!values.includes(trimmed)) {
            values.push(trimmed);
        }
    }
    if (values.length > MAX_FILTER_VALUES) {
        return {
            error: `${label} supports at most ${MAX_FILTER_VALUES} values`
        };
    }
    return { value: values };
}

/**
 * Reads an optional visibility filter from the query string.
 *
 * @param {unknown} value - Raw query value.
 * @param {string} label - Parameter name used in validation errors.
 * @returns {{ value: string } | { error: string }} Parsed visibility or error.
 */
function parseVisibility(value, label) {
    if (value === undefined) {
        return { value: "all" };
    }
    if (typeof value !== "string") {
        return { error: `${label} must be one of all, public or private` };
    }
    const normalized = value.trim().toLowerCase();
    if (!VISIBILITY_VALUES.has(normalized)) {
        return { error: `${label} must be one of all, public or private` };
    }
    return { value: normalized };
}

/**
 * Reads the optional filters of the global search.
 *
 * @param {object} query - Raw Express query object.
 * @returns {{ value: object } | { error: string }} Parsed filters or error.
 */
function parseFilters(query) {
    const genres = parseFilterList(query.genre, "genre");
    if (genres.error) {
        return genres;
    }
    const platforms = parseFilterList(query.platform, "platform");
    if (platforms.error) {
        return platforms;
    }
    const accountVisibility = parseVisibility(query.accountVisibility, "accountVisibility");
    if (accountVisibility.error) {
        return accountVisibility;
    }
    const communityVisibility = parseVisibility(
        query.communityVisibility,
        "communityVisibility"
    );
    if (communityVisibility.error) {
        return communityVisibility;
    }

    return {
        value: {
            genres: genres.value,
            platforms: platforms.value,
            accountVisibility: accountVisibility.value,
            communityVisibility: communityVisibility.value
        }
    };
}

/**
 * Checks whether at least one filter changes the default search scope.
 *
 * @param {object} filters - Parsed filters.
 * @returns {boolean} True when a filter is active.
 */
function hasActiveFilter(filters) {
    return filters.genres.length > 0
        || filters.platforms.length > 0
        || filters.accountVisibility !== "all"
        || filters.communityVisibility !== "all";
}

/**
 * Validates the global search query string.
 *
 * @param {object} query - Raw Express query object.
 * @returns {{ value: {
 *   query: string,
 *   type: string,
 *   limit: number,
 *   offset: number,
 *   filters: object
 * } } | { error: string }} Parsed request or a user-facing validation error.
 */
function parseSearchQuery(query) {
    const filtersResult = parseFilters(query);
    if (filtersResult.error) {
        return filtersResult;
    }
    const filters = filtersResult.value;

    const { q, type, limit, offset } = query;
    let queryText = "";
    if (q !== undefined) {
        if (typeof q !== "string") {
            return { error: "q must be a text query" };
        }
        queryText = q.trim();
        if (queryText.length > 0 && queryText.length < MIN_QUERY_LENGTH) {
            return { error: `q must have at least ${MIN_QUERY_LENGTH} characters` };
        }
        if (queryText.length > MAX_QUERY_LENGTH) {
            return { error: `q must have at most ${MAX_QUERY_LENGTH} characters` };
        }
    }
    if (queryText.length === 0 && !hasActiveFilter(filters)) {
        return {
            error: `q must have at least ${MIN_QUERY_LENGTH} characters `
                + "or at least one filter is required"
        };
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
            offset: resolvedOffset,
            filters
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
