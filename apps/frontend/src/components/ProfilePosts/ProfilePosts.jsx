import { useEffect, useState } from "react";
import { useTranslation } from "../../hooks/useTranslation.js";
import UserAvatar from "../UserAvatar/UserAvatar.jsx";
import EditPostModal from "../EditPostModal/EditPostModal.jsx";
import { fetchUserPosts, isPostEditable } from "../../services/postService.js";
import "./ProfilePosts.css";

const UNAUTHORIZED_STATUS = 401;

/**
 * Formats an ISO timestamp into a localized date and time string.
 *
 * @param {string|null|undefined} isoDate - Timestamp returned by the API.
 * @param {string} language - Active UI language code.
 * @returns {string} Localized date, or an empty string when invalid.
 */
function formatPostDate(isoDate, language) {
    if (!isoDate) {
        return "";
    }
    const parsed = new Date(isoDate);
    if (Number.isNaN(parsed.getTime())) {
        return "";
    }
    return new Intl.DateTimeFormat(language, {
        dateStyle: "medium",
        timeStyle: "short",
    }).format(parsed);
}

/**
 * Renders the author line of a post card.
 *
 * @param {Object} props - Component props.
 * @param {Object} props.post - Post record returned by the API.
 * @param {string} props.language - Active UI language code.
 * @param {string} props.fallbackName - Name used when the API has no display name.
 * @param {boolean} props.isEdited - Whether the post was edited after creation.
 * @param {string} props.editedLabel - Label shown next to the date after an edit.
 * @param {string} props.editLabel - Label of the edit action.
 * @param {Function|null} props.onEdit - Edit handler, or null when editing is unavailable.
 * @returns {JSX.Element} The rendered post header.
 */
function ProfilePostHeader({
    post,
    language,
    fallbackName,
    isEdited,
    editedLabel,
    editLabel,
    onEdit,
}) {
    const displayName = post.author_display_name || post.author_username || fallbackName;
    const formattedDate = formatPostDate(post.created_at, language);
    return (
        <header className="profile-post-header">
            <UserAvatar
                name={displayName}
                photoUrl={post.author_profile_photo_url}
                className="profile-post-avatar"
            />
            <div className="profile-post-author">
                <span className="profile-post-author-name">{displayName}</span>
                <span className="profile-post-date">
                    {formattedDate}
                    {isEdited && (
                        <span className="profile-post-edited">{editedLabel}</span>
                    )}
                </span>
            </div>
            {onEdit && (
                <button
                    type="button"
                    className="profile-post-edit"
                    onClick={() => onEdit(post)}
                >
                    {editLabel}
                </button>
            )}
        </header>
    );
}

/**
 * Lists the posts published by an account on its profile.
 *
 * @param {Object} props - Component props.
 * @param {string} props.userId - Account uuid whose posts are shown.
 * @param {string} props.language - Active UI language code.
 * @param {boolean} [props.canEdit] - Whether the posts belong to the signed-in account.
 * @param {number} [props.postsReloadTick] - Counter that triggers a posts refresh after publishing.
 * @param {Function} [props.onSessionExpired] - Called when the session has expired.
 * @returns {JSX.Element} The rendered posts section.
 */
function ProfilePosts({
    userId,
    language,
    canEdit = false,
    postsReloadTick = 0,
    onSessionExpired
}) {
    const translate = useTranslation(language);
    const [posts, setPosts] = useState([]);
    const [isLoading, setIsLoading] = useState(true);
    const [hasError, setHasError] = useState(false);
    const [editingPost, setEditingPost] = useState(null);

    function handlePostUpdated(updatedPost) {
        setPosts((previous) => previous.map((post) => (
            post.id_post === updatedPost.id_post ? updatedPost : post
        )));
        setEditingPost(null);
    }

    useEffect(() => {
        let isActive = true;
        const controller = new AbortController();

        async function loadPosts() {
            try {
                const loadedPosts = await fetchUserPosts(userId, { signal: controller.signal });
                if (isActive) {
                    setPosts(loadedPosts);
                    setHasError(false);
                    setIsLoading(false);
                }
            } catch (error) {
                if (!isActive || error.name === "AbortError") {
                    return;
                }
                if (error.status === UNAUTHORIZED_STATUS) {
                    onSessionExpired?.();
                    return;
                }
                setHasError(true);
                setIsLoading(false);
            }
        }

        loadPosts();
        return () => {
            isActive = false;
            controller.abort();
        };
    }, [userId, onSessionExpired, postsReloadTick]);

    return (
        <section className="profile-posts" aria-labelledby="profile-posts-title">
            <h2 id="profile-posts-title" className="profile-posts-title">
                {translate("profile.posts.title")}
            </h2>

            {isLoading && (
                <p className="profile-posts-state">{translate("profile.posts.loading")}</p>
            )}

            {hasError && (
                <p className="profile-posts-state profile-posts-error" role="alert">
                    {translate("profile.posts.loadError")}
                </p>
            )}

            {!isLoading && !hasError && posts.length === 0 && (
                <p className="profile-posts-state">{translate("profile.posts.empty")}</p>
            )}

            {posts.map((post) => (
                <article key={post.id_post} className="profile-post-card">
                    <ProfilePostHeader
                        post={post}
                        language={language}
                        fallbackName={translate("profile.posts.authorFallback")}
                        isEdited={Boolean(post.updated_at)}
                        editedLabel={translate("profile.posts.edited")}
                        editLabel={translate("profile.posts.edit")}
                        onEdit={canEdit && isPostEditable(post) ? setEditingPost : null}
                    />

                    {post.is_spoiler && (
                        <p className="profile-post-spoiler" role="note">
                            {translate("profile.posts.spoiler")}
                        </p>
                    )}

                    {post.content && (
                        <p className="profile-post-content">{post.content}</p>
                    )}

                    {Array.isArray(post.image_urls) && post.image_urls.length > 0 && (
                        <ul className="profile-post-images">
                            {post.image_urls.map((imageUrl, index) => (
                                <li
                                    key={`${post.id_post}-${index}`}
                                    className="profile-post-image-item"
                                >
                                    <img
                                        src={imageUrl}
                                        alt={translate("profile.posts.imageAlt", {
                                            index: index + 1,
                                        })}
                                        className="profile-post-image"
                                        loading="lazy"
                                    />
                                </li>
                            ))}
                        </ul>
                    )}

                    <footer className="profile-post-meta">
                        <span>
                            {translate("profile.posts.comments", {
                                count: post.comment_count ?? 0,
                            })}
                        </span>
                        <span>
                            {translate("profile.posts.reactions", {
                                count: post.reaction_count ?? 0,
                            })}
                        </span>
                    </footer>
                </article>
            ))}

            {editingPost && (
                <EditPostModal
                    post={editingPost}
                    language={language}
                    onClose={() => setEditingPost(null)}
                    onUpdated={handlePostUpdated}
                    onSessionExpired={onSessionExpired}
                />
            )}
        </section>
    );
}

export default ProfilePosts;
