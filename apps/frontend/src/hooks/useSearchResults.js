import { useCallback, useEffect, useState } from "react";
import { EMPTY_SEARCH_FILTERS, hasActiveFilters } from "../data/searchFilters.js";
import {
    MIN_SEARCH_LENGTH,
    SEARCH_PAGE_SIZE,
    fetchSearchResults
} from "../services/searchService.js";

const UNAUTHORIZED_STATUS = 401;
const EMPTY_COUNTS = { users: 0, games: 0, communities: 0, posts: 0 };
const EMPTY_RESULTS = { users: [], games: [], communities: [], posts: [] };
const ID_FIELDS = {
    users: "id_user",
    games: "id_videogame",
    communities: "id_community",
    posts: "id_post"
};

/**
 * Appends a page of results to the current list, skipping repeated entries.
 *
 * @param {string} group - Result group.
 * @param {Array<Object>} previous - Results already shown.
 * @param {Array<Object>} incoming - Results of the new page.
 * @returns {Array<Object>} Combined list.
 */
function mergeUnique(group, previous, incoming) {
    const idField = ID_FIELDS[group];
    const knownIds = new Set(previous.map((item) => item[idField]));
    return [...previous, ...incoming.filter((item) => !knownIds.has(item[idField]))];
}

/**
 * Routes a failed search request: aborts are ignored, expired sessions end the
 * session and any other failure sets the error state.
 *
 * @param {Error} error - Error thrown by fetchSearchResults.
 * @param {{ onSessionExpired?: Function, onFailure: Function }} handlers - Outcomes.
 */
function handleSearchError(error, { onSessionExpired, onFailure }) {
    if (error.name === "AbortError") {
        return;
    }
    if (error.status === UNAUTHORIZED_STATUS) {
        onSessionExpired?.();
        return;
    }
    onFailure();
}

/**
 * Loads the search results page for one query, tab and filter set, with manual
 * pagination.
 *
 * @param {Object} options - Hook options.
 * @param {string} options.query - Submitted search text. It may be empty when
 *   at least one filter is active.
 * @param {string} options.tab - Active group or "all".
 * @param {Object} [options.filters] - Active search filters.
 * @param {Function} [options.onSessionExpired] - Called when the server rejects the session.
 * @returns {{
 *   results: Object,
 *   counts: Object,
 *   isLoading: boolean,
 *   isLoadingMore: boolean,
 *   hasError: boolean,
 *   hasMore: boolean,
 *   loadMore: Function,
 *   reload: Function,
 *   markUserFollowed: Function
 * }} Search state and actions.
 * @example
 * const { results, counts, loadMore } = useSearchResults({ query, tab, filters });
 */
export function useSearchResults({
    query,
    tab,
    filters = EMPTY_SEARCH_FILTERS,
    onSessionExpired
}) {
    const { genres, platforms, accountVisibility, communityVisibility } = filters;
    const isSearchValid = query.trim().length >= MIN_SEARCH_LENGTH
        || hasActiveFilters(filters);
    const [results, setResults] = useState(EMPTY_RESULTS);
    const [counts, setCounts] = useState(EMPTY_COUNTS);
    const [isLoading, setIsLoading] = useState(isSearchValid);
    const [isLoadingMore, setIsLoadingMore] = useState(false);
    const [hasError, setHasError] = useState(false);
    const [reloadTick, setReloadTick] = useState(0);

    useEffect(() => {
        if (!isSearchValid) {
            return undefined;
        }

        const controller = new AbortController();
        const requestFilters = { genres, platforms, accountVisibility, communityVisibility };
        async function loadResults() {
            setIsLoading(true);
            setHasError(false);
            try {
                const data = await fetchSearchResults(
                    {
                        query: query.trim(),
                        type: tab,
                        limit: SEARCH_PAGE_SIZE,
                        filters: requestFilters
                    },
                    { signal: controller.signal }
                );
                setResults({
                    users: data.users,
                    games: data.games,
                    communities: data.communities,
                    posts: data.posts
                });
                setCounts(data.counts);
            } catch (error) {
                handleSearchError(error, {
                    onSessionExpired,
                    onFailure: () => setHasError(true)
                });
            } finally {
                if (!controller.signal.aborted) {
                    setIsLoading(false);
                }
            }
        }

        loadResults();
        return () => controller.abort();
    }, [
        query,
        tab,
        reloadTick,
        isSearchValid,
        genres,
        platforms,
        accountVisibility,
        communityVisibility,
        onSessionExpired
    ]);

    const loadMore = useCallback(async () => {
        if (tab === "all" || isLoadingMore || !isSearchValid) {
            return;
        }
        setIsLoadingMore(true);
        setHasError(false);
        try {
            const data = await fetchSearchResults({
                query: query.trim(),
                type: tab,
                limit: SEARCH_PAGE_SIZE,
                offset: results[tab].length,
                filters: { genres, platforms, accountVisibility, communityVisibility }
            });
            setResults((previous) => ({
                ...previous,
                [tab]: mergeUnique(tab, previous[tab], data[tab])
            }));
            setCounts(data.counts);
        } catch (error) {
            handleSearchError(error, {
                onSessionExpired,
                onFailure: () => setHasError(true)
            });
        } finally {
            setIsLoadingMore(false);
        }
    }, [
        query,
        tab,
        results,
        isLoadingMore,
        isSearchValid,
        genres,
        platforms,
        accountVisibility,
        communityVisibility,
        onSessionExpired
    ]);

    const reload = useCallback(() => {
        setReloadTick((tick) => tick + 1);
    }, []);

    const markUserFollowed = useCallback((userId, connectionState) => {
        setResults((previous) => ({
            ...previous,
            users: previous.users.map((user) => (
                user.id_user === userId ? { ...user, connection_state: connectionState } : user
            ))
        }));
    }, []);

    return {
        results: isSearchValid ? results : EMPTY_RESULTS,
        counts: isSearchValid ? counts : EMPTY_COUNTS,
        isLoading: isSearchValid && isLoading,
        isLoadingMore,
        hasError: isSearchValid && hasError,
        hasMore: isSearchValid && tab !== "all" && counts[tab] > results[tab].length,
        loadMore,
        reload,
        markUserFollowed
    };
}
