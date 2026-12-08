import { createHttpError } from "./postService.js";

export const MIN_SEARCH_LENGTH = 2;
export const MAX_SEARCH_LENGTH = 80;
export const SEARCH_SUGGESTION_LIMIT = 3;
export const SEARCH_PAGE_SIZE = 10;

const EMPTY_COUNTS = { users: 0, games: 0, communities: 0, posts: 0 };

/**
 * Reads a non-negative count from the API payload, falling back to zero.
 *
 * @param {unknown} value - Raw count value.
 * @returns {number} Safe count.
 */
function readCount(value) {
    return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : 0;
}

/**
 * Normalizes the counts object returned by the search endpoint.
 *
 * @param {Object|null|undefined} counts - Raw counts payload.
 * @returns {{users: number, games: number, communities: number, posts: number}} Counts.
 */
function normalizeCounts(counts) {
    if (!counts || typeof counts !== "object") {
        return { ...EMPTY_COUNTS };
    }
    return {
        users: readCount(counts.users),
        games: readCount(counts.games),
        communities: readCount(counts.communities),
        posts: readCount(counts.posts)
    };
}

/**
 * Fetches one page of the signed-in global search.
 *
 * @param {Object} request - Search request.
 * @param {string} request.query - Text to search (2 to 80 characters).
 * @param {string} [request.type="all"] - Group to load or "all" for every group.
 * @param {number} [request.limit=SEARCH_PAGE_SIZE] - Results per group.
 * @param {number} [request.offset=0] - Offset for a single group.
 * @param {Object} [options] - Optional fetch configuration.
 * @param {AbortSignal} [options.signal] - Signal to cancel the request.
 * @returns {Promise<Object>} Counts and grouped results.
 * @throws {Error} With a numeric status when the request fails.
 * @example
 * const results = await fetchSearchResults({ query: "coop", type: "users" });
 */
export async function fetchSearchResults(
    { query, type = "all", limit = SEARCH_PAGE_SIZE, offset = 0 },
    options = {}
) {
    const params = new URLSearchParams({
        q: query,
        type,
        limit: String(limit),
        offset: String(offset)
    });
    const response = await fetch(`/api/search?${params.toString()}`, {
        signal: options.signal
    });
    if (!response.ok) {
        const payload = await response.json().catch(() => null);
        throw createHttpError(
            payload?.error || `Search request failed (${response.status})`,
            response.status
        );
    }

    const data = await response.json();
    return {
        query: typeof data.query === "string" ? data.query : query,
        type: typeof data.type === "string" ? data.type : type,
        counts: normalizeCounts(data.counts),
        users: Array.isArray(data.users) ? data.users : [],
        games: Array.isArray(data.games) ? data.games : [],
        communities: Array.isArray(data.communities) ? data.communities : [],
        posts: Array.isArray(data.posts) ? data.posts : []
    };
}
