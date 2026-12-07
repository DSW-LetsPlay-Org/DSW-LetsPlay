import { useEffect, useState } from "react";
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
    resolvedQuery: null
};

/**
 * Loads a short preview of every search group while the account types in the omnibox.
 * Requests are debounced and aborted when the query changes or the box loses focus.
 *
 * @param {Object} options - Hook options.
 * @param {string} options.query - Current omnibox text.
 * @param {boolean} options.enabled - Whether the suggestion panel is open.
 * @param {Function} [options.onSessionExpired] - Called when the server rejects the session.
 * @returns {{
 *   suggestions: Object,
 *   counts: Object,
 *   isLoading: boolean
 * }} Suggested results and their totals.
 * @example
 * const { suggestions, isLoading } = useSearchSuggestions({ query, enabled });
 */
export function useSearchSuggestions({ query, enabled, onSessionExpired }) {
    const [state, setState] = useState(IDLE_STATE);
    const trimmedQuery = query.trim();
    const isQueryValid = enabled && trimmedQuery.length >= MIN_SEARCH_LENGTH;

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
                        limit: SEARCH_SUGGESTION_LIMIT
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
                    resolvedQuery: trimmedQuery
                });
            } catch (error) {
                if (error.name === "AbortError") {
                    return;
                }
                if (error.status === UNAUTHORIZED_STATUS) {
                    onSessionExpired?.();
                    return;
                }
                setState({ ...IDLE_STATE, resolvedQuery: trimmedQuery });
            }
        }, DEBOUNCE_MS);

        return () => {
            window.clearTimeout(timeoutId);
            controller.abort();
        };
    }, [trimmedQuery, isQueryValid, onSessionExpired]);

    if (!isQueryValid) {
        return { suggestions: EMPTY_SUGGESTIONS, counts: EMPTY_COUNTS, isLoading: false };
    }

    const isResolved = state.resolvedQuery === trimmedQuery;
    return {
        suggestions: isResolved ? state.suggestions : EMPTY_SUGGESTIONS,
        counts: isResolved ? state.counts : EMPTY_COUNTS,
        isLoading: !isResolved
    };
}
