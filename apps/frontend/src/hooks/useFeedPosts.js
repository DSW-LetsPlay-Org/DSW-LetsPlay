import { useCallback, useEffect, useState } from "react";
import { fetchFeedPage } from "../services/feedService.js";

const UNAUTHORIZED_STATUS = 401;

/**
 * Appends a page of posts to the list, skipping posts that are already shown.
 *
 * @param {Array<Object>} previous - Posts already in the feed.
 * @param {Array<Object>} incoming - Posts of the page that was just loaded.
 * @returns {Array<Object>} The combined list without duplicates.
 */
function mergeUniquePosts(previous, incoming) {
    const knownIds = new Set(previous.map((post) => post.id_post));
    return [...previous, ...incoming.filter((post) => !knownIds.has(post.id_post))];
}

/**
 * Routes a failed feed request: aborts are ignored, expired sessions end the session
 * and any other failure is reported to the caller.
 *
 * @param {Error} error - Error thrown by fetchFeedPage.
 * @param {{ onSessionExpired?: Function, onFailure: Function }} handlers - Outcome callbacks.
 */
function handleFeedError(error, { onSessionExpired, onFailure }) {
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
 * Manages the paginated home feed: loads the first page, appends the next pages
 * on demand for infinite scroll and reloads the feed on request.
 *
 * @param {Object} options - Hook options.
 * @param {Function} [options.onSessionExpired] - Called when the server rejects the session.
 * @returns {{
 *   posts: Array<Object>,
 *   hasMore: boolean,
 *   isLoading: boolean,
 *   isLoadingMore: boolean,
 *   hasError: boolean,
 *   loadMore: Function,
 *   reload: Function
 * }} Feed state and actions.
 * @example
 * const { posts, loadMore } = useFeedPosts({ onSessionExpired });
 */
export function useFeedPosts({ onSessionExpired }) {
    const [posts, setPosts] = useState([]);
    const [nextCursor, setNextCursor] = useState(null);
    const [isLoading, setIsLoading] = useState(true);
    const [isLoadingMore, setIsLoadingMore] = useState(false);
    const [hasError, setHasError] = useState(false);
    const [reloadTick, setReloadTick] = useState(0);

    useEffect(() => {
        const controller = new AbortController();

        async function loadFirstPage() {
            setIsLoading(true);
            setHasError(false);
            try {
                const page = await fetchFeedPage({}, { signal: controller.signal });
                setPosts(page.posts);
                setNextCursor(page.nextCursor);
            } catch (error) {
                handleFeedError(error, {
                    onSessionExpired,
                    onFailure: () => setHasError(true),
                });
            } finally {
                if (!controller.signal.aborted) {
                    setIsLoading(false);
                }
            }
        }

        loadFirstPage();
        return () => controller.abort();
    }, [reloadTick, onSessionExpired]);

    const loadMore = useCallback(async () => {
        if (nextCursor === null || isLoadingMore) {
            return;
        }
        setIsLoadingMore(true);
        try {
            const page = await fetchFeedPage({ cursor: nextCursor });
            setPosts((previous) => mergeUniquePosts(previous, page.posts));
            setNextCursor(page.nextCursor);
        } catch (error) {
            handleFeedError(error, {
                onSessionExpired,
                onFailure: () => setHasError(true),
            });
        } finally {
            setIsLoadingMore(false);
        }
    }, [nextCursor, isLoadingMore, onSessionExpired]);

    function reload() {
        setReloadTick((tick) => tick + 1);
    }

    return {
        posts,
        hasMore: nextCursor !== null,
        isLoading,
        isLoadingMore,
        hasError,
        loadMore,
        reload,
    };
}
