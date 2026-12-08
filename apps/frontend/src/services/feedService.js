import { apiFetch } from "./apiConfig.js";
import { createHttpError } from "./postService.js";

export const DEFAULT_FEED_PAGE_SIZE = 20;

/**
 * Fetches one page of the personalized home feed of the signed-in account.
 * Posts come from followed accounts and communities, or from survey preferences
 * when the account has neither yet.
 *
 * @param {Object} [page] - Page request.
 * @param {string|null} [page.cursor=null] - Cursor returned by the previous page.
 * @param {number} [page.limit=DEFAULT_FEED_PAGE_SIZE] - Posts per page (1 to 50).
 * @param {Object} [options] - Optional fetch configuration.
 * @param {AbortSignal} [options.signal] - Signal to cancel the request.
 * @returns {Promise<{ posts: Array<Object>, nextCursor: string|null }>} Feed page.
 * @throws {Error} With a numeric status when the request fails.
 * @example
 * const firstPage = await fetchFeedPage({ limit: 20 });
 */
export async function fetchFeedPage({ cursor = null, limit = DEFAULT_FEED_PAGE_SIZE } = {}, options = {}) {
    const params = new URLSearchParams({ limit: String(limit) });
    if (cursor) {
        params.set("cursor", cursor);
    }

    const response = await apiFetch(`/api/feed?${params.toString()}`, { signal: options.signal });
    if (!response.ok) {
        const errorPayload = await response.json().catch(() => null);
        throw createHttpError(
            errorPayload?.error || `Failed to fetch feed (${response.status})`,
            response.status,
        );
    }

    const data = await response.json();
    return {
        posts: Array.isArray(data.posts) ? data.posts : [],
        nextCursor: typeof data.nextCursor === "string" ? data.nextCursor : null,
    };
}
