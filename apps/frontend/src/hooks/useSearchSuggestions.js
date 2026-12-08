import { useEffect, useState } from "react";
import { EMPTY_SEARCH_FILTERS, hasActiveFilters } from "../data/searchFilters.js";
import {
    MIN_SEARCH_LENGTH,
    SEARCH_SUGGESTION_LIMIT,
    fetchSearchResults
} from "../services/searchService.js";

const DEBOUNCE_MS = 250;
const UNAUTHORIZED_STATUS = 401;
const EMPTY_SUGGESTIONS = {
    users: [],
    games: [],
    communities: [],
    posts: []
};
const EMPTY_COUNTS = { users: 0, games: 0, communities: 0, posts: 0 };
const IDLE_STATE = {
    suggestions: EMPTY_SUGGESTIONS,
    counts: EMPTY_COUNTS,
    resolvedKey: null
};

/**
 * Builds a stable identity for a query and its active filters.
 *
 * @param {string} query - Trimmed query text.
 * @param {Object} filters - Search filters.
 * @returns {string} Resolution key.
 */
function buildResolutionKey(query, filters) {
    const genres = Array.isArray(filters.genres) ? [...filters.genres].sort() : [];
    const platforms = Array.isArray(filters.platforms) ? [...filters.platforms].sort() : [];
    return [
        query,
        genres.join(","),
        platforms.join(","),
        filters.accountVisibility,
        filters.communityVisibility
    ].join("|");
}

/**
 * Loads a short preview of every search group while the account types in the omnibox.
 * Requests are debounced and aborted when the query, the filters or the focus change.
 *
 * @param {Object} options - Hook options.
 * @param {string} options.query - Current omnibox text.
 * @param {boolean} options.enabled - Whether the suggestion panel is open.
 * @param {Object} [options.filters] - Active search filters.
 * @param {Function} [options.onSessionExpired] - Called when the server rejects the session.
 * @returns {{
 *   suggestions: Object,
 *   counts: Object,
 *   isLoading: boolean
 * }} Suggested results and their totals.
 * @example
 * const { suggestions, isLoading } = useSearchSuggestions({ query, enabled, filters });
 */
export function useSearchSuggestions({
    query,
    enabled,
    filters = EMPTY_SEARCH_FILTERS,
    onSessionExpired
}) {
    const [state, setState] = useState(IDLE_STATE);
    const trimmedQuery = query.trim();
    const hasFilters = hasActiveFilters(filters);
    const isQueryValid = enabled && (trimmedQuery.length >= MIN_SEARCH_LENGTH || hasFilters);
    const resolutionKey = buildResolutionKey(trimmedQuery, filters);

    useEffect(() => {
        if (!isQueryValid) {
            return undefined;
        }

        const controller = new AbortController();
        const timeoutId = window.setTimeout(async () => {
            try {
                const data = await fetchSearchResults(
                    {
                        query: trimmedQuery,
                        type: "all",
                        limit: SEARCH_SUGGESTION_LIMIT,
                        filters
                    },
                    { signal: controller.signal }
                );
                setState({
                    suggestions: {
                        users: data.users,
                        games: data.games,
                        communities: data.communities,
                        posts: data.posts
                    },
                    counts: data.counts,
                    resolvedKey: resolutionKey
                });
            } catch (error) {
                if (error.name === "AbortError") {
                    return;
                }
                if (error.status === UNAUTHORIZED_STATUS) {
                    onSessionExpired?.();
                    return;
                }
                setState({ ...IDLE_STATE, resolvedKey: resolutionKey });
            }
        }, DEBOUNCE_MS);

        return () => {
            window.clearTimeout(timeoutId);
            controller.abort();
        };
    }, [trimmedQuery, isQueryValid, resolutionKey, filters, onSessionExpired]);

    if (!isQueryValid) {
        return { suggestions: EMPTY_SUGGESTIONS, counts: EMPTY_COUNTS, isLoading: false };
    }

    const isResolved = state.resolvedKey === resolutionKey;
    return {
        suggestions: isResolved ? state.suggestions : EMPTY_SUGGESTIONS,
        counts: isResolved ? state.counts : EMPTY_COUNTS,
        isLoading: !isResolved
    };
}
