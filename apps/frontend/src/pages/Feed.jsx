import { useEffect, useRef } from "react";
import { useTranslation } from "../hooks/useTranslation.js";
import { useFeedPosts } from "../hooks/useFeedPosts.js";
import FeedPostCard from "../components/FeedPostCard/FeedPostCard.jsx";
import "./Feed.css";

const LOAD_MORE_ROOT_MARGIN = "0px 0px 240px 0px";

/**
 * Home view: the personalized feed with infinite scroll. The next page loads when the
 * sentinel at the end of the list approaches the viewport.
 *
 * @param {Object} props - Component props.
 * @param {string} props.language - Active UI language code.
 * @param {Function} [props.onSessionExpired] - Called when the session has expired.
 * @returns {JSX.Element} The rendered home feed.
 */
function Feed({ language, onSessionExpired }) {
    const translate = useTranslation(language);
    const {
        posts,
        hasMore,
        isLoading,
        isLoadingMore,
        hasError,
        loadMore,
        reload,
    } = useFeedPosts({ onSessionExpired });
    const sentinelRef = useRef(null);

    useEffect(() => {
        const sentinel = sentinelRef.current;
        if (!hasMore || !sentinel) {
            return undefined;
        }
        const observer = new IntersectionObserver(
            (entries) => {
                if (entries[0].isIntersecting) {
                    loadMore();
                }
            },
            { rootMargin: LOAD_MORE_ROOT_MARGIN },
        );
        observer.observe(sentinel);
        return () => observer.disconnect();
    }, [hasMore, loadMore]);

    const isEmpty = !isLoading && !hasError && posts.length === 0;
    const isEnd = !isLoading && !hasMore && posts.length > 0;

    return (
        <section className="feed-page" aria-labelledby="feed-title">
            <h1 id="feed-title" className="feed-title">{translate("feed.title")}</h1>

            {isLoading && <p className="feed-state">{translate("feed.loading")}</p>}

            {hasError && (
                <div className="feed-error" role="alert">
                    <p>{translate("feed.loadError")}</p>
                    <button type="button" className="feed-retry" onClick={reload}>
                        {translate("feed.retry")}
                    </button>
                </div>
            )}

            {isEmpty && <p className="feed-state">{translate("feed.empty")}</p>}

            <div className="feed-list">
                {posts.map((post) => (
                    <FeedPostCard key={post.id_post} post={post} language={language} />
                ))}
            </div>

            {isLoadingMore && <p className="feed-state">{translate("feed.loadingMore")}</p>}
            {isEnd && <p className="feed-state">{translate("feed.end")}</p>}
            {hasMore && <div ref={sentinelRef} className="feed-sentinel" aria-hidden="true" />}
        </section>
    );
}

export default Feed;
