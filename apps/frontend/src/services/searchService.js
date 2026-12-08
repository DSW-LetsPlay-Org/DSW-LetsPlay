import { apiFetch } from "./apiConfig.js";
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
 * Adds only the active filters to the request parameters.
 *
 * @param {URLSearchParams} params - Request parameters.
 * @param {Object} filters - Search filters.
 * @returns {void}
 */
function appendFilters(params, filters) {
    if (!filters || typeof filters !== "object") {
        return;
    }
    const genres = Array.isArray(filters.genres) ? filters.genres : [];
    genres.forEach((genre) => {
        const trimmed = typeof genre === "string" ? genre.trim() : "";
        if (trimmed !== "") {
            params.append("genre", trimmed);
        }
    });
    const platforms = Array.isArray(filters.platforms) ? filters.platforms : [];
    platforms.forEach((platform) => {
        const trimmed = typeof platform === "string" ? platform.trim() : "";
        if (trimmed !== "") {
            params.append("platform", trimmed);
        }
    });
    if (filters.accountVisibility && filters.accountVisibility !== "all") {
        params.set("accountVisibility", filters.accountVisibility);
    }
    if (filters.communityVisibility && filters.communityVisibility !== "all") {
        params.set("communityVisibility", filters.communityVisibility);
    }
}

/**
 * Fetches one page of the signed-in global search.
 *
 * @param {Object} request - Search request.
 * @param {string} request.query - Text to search (2 to 80 characters), or empty
 *   when at least one filter is active.
 * @param {string} [request.type="all"] - Group to load or "all" for every group.
 * @param {number} [request.limit=SEARCH_PAGE_SIZE] - Results per group.
 * @param {number} [request.offset=0] - Offset for a single group.
 * @param {Object} [request.filters] - Exact filters for the matching groups.
 * @param {Array<string>} [request.filters.genres] - Exact videogame genres.
 * @param {Array<string>} [request.filters.platforms] - Exact videogame platforms.
 * @param {string} [request.filters.accountVisibility] - "all", "public" or "private".
 * @param {string} [request.filters.communityVisibility] - "all", "public" or "private".
 * @param {Object} [options] - Optional fetch configuration.
 * @param {AbortSignal} [options.signal] - Signal to cancel the request.
 * @returns {Promise<Object>} Counts and grouped results.
 * @throws {Error} With a numeric status when the request fails.
 * @example
 * const results = await fetchSearchResults({ query: "coop", type: "users" });
 */
export async function fetchSearchResults(
    { query, type = "all", limit = SEARCH_PAGE_SIZE, offset = 0, filters = {} },
    options = {}
) {
    const params = new URLSearchParams({
        q: query,
        type,
        limit: String(limit),
        offset: String(offset)
    });
    appendFilters(params, filters);
    const response = await apiFetch(`/api/search?${params.toString()}`, {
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
