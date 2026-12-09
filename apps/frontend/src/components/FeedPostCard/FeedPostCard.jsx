import { useState } from "react";
import { useTranslation } from "../../hooks/useTranslation.js";
import UserAvatar from "../UserAvatar/UserAvatar.jsx";
import { resolveMediaUrl } from "../../services/apiConfig.js";
import { formatPostDate } from "../../services/postService.js";
import { togglePostReaction } from "../../services/notificationsService.js";
import PostReviewNotice from "../PostReviewNotice/PostReviewNotice.jsx";
import "./FeedPostCard.css";

/**
 * Renders the author line of a feed post, with its community and join action.
 *
 * @param {Object} props - Component props.
 * @param {Object} props.post - Post record returned by the feed API.
 * @param {string} props.language - Active UI language code.
 * @returns {JSX.Element} The rendered post header.
 */
function FeedPostHeader({ post, language }) {
    const translate = useTranslation(language);
    const displayName = post.author_display_name || post.author_username;
    const isCommunityOutsider = post.id_community !== null && !post.is_community_member;

    return (
        <header className="feed-post-header">
            <UserAvatar
                name={displayName}
                photoUrl={post.author_profile_photo_url}
                className="feed-post-avatar"
            />
            <div className="feed-post-author">
                <span className="feed-post-author-name">{displayName}</span>
                <span className="feed-post-date">
                    {formatPostDate(post.created_at, language)}
                    {post.updated_at && (
                        <span className="feed-post-edited">
                            {translate("profile.posts.edited")}
                        </span>
                    )}
                </span>
            </div>
            {post.community_name && (
                <span className="feed-post-community">{post.community_name}</span>
            )}
            {isCommunityOutsider && (
                <button
                    type="button"
                    className="feed-post-join"
                    disabled
                    title={translate("common.comingSoon")}
                >
                    {translate("feed.joinCommunity")}
                </button>
            )}
        </header>
    );
}

/**
 * Renders one post of the home feed: author, community, text, images and counters.
 *
 * @param {Object} props - Component props.
 * @param {Object} props.post - Post record returned by the feed API.
 * @param {string} props.language - Active UI language code.
 * @returns {JSX.Element} The rendered feed post.
 */
function FeedPostCard({ post, language }) {
    const translate = useTranslation(language);
    const hasImages = Array.isArray(post.image_urls) && post.image_urls.length > 0;
    const [reactionCount, setReactionCount] = useState(post.reaction_count ?? 0);
    const [isReacting, setIsReacting] = useState(false);

    async function handleToggleReaction() {
        if (isReacting || !post.id_post) {
            return;
        }
        setIsReacting(true);
        try {
            const result = await togglePostReaction(post.id_post);
            if (typeof result?.reactionCount === "number") {
                setReactionCount(result.reactionCount);
            }
        } catch {
            // Keep existing count if network fails.
        } finally {
            setIsReacting(false);
        }
    }

    return (
        <article className="feed-post-card">
            <FeedPostHeader post={post} language={language} />

            {post.is_spoiler && (
                <p className="feed-post-spoiler" role="note">
                    {translate("profile.posts.spoiler")}
                </p>
            )}

            {post.is_under_review && <PostReviewNotice language={language} />}

            {post.content && <p className="feed-post-content">{post.content}</p>}

            {hasImages && (
                <ul className="feed-post-images">
                    {post.image_urls.map((imageUrl, index) => (
                        <li key={`${post.id_post}-${index}`} className="feed-post-image-item">
                            <img
                                src={resolveMediaUrl(imageUrl)}
                                alt={translate("profile.posts.imageAlt", { index: index + 1 })}
                                className="feed-post-image"
                                loading="lazy"
                            />
                        </li>
                    ))}
                </ul>
            )}

            <footer className="feed-post-meta">
                <span>{translate("profile.posts.comments", { count: post.comment_count ?? 0 })}</span>
                <button
                    type="button"
                    className="feed-post-react-btn"
                    onClick={handleToggleReaction}
                    disabled={isReacting}
                >
                    {translate("profile.posts.reactions", { count: reactionCount })}
                </button>
            </footer>
        </article>
    );
}

export default FeedPostCard;
