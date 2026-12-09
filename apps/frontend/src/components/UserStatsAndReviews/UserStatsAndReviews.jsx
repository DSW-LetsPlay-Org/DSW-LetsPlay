import { useEffect, useState } from "react";
import { useTranslation } from "../../hooks/useTranslation.js";
import UserAvatar from "../UserAvatar/UserAvatar.jsx";
import { formatPostDate } from "../../services/postService.js";
import {
    fetchUserStats,
    fetchUserReviews,
    saveUserReview,
    deleteUserReview,
} from "../../services/userReviewsService.js";
import "./UserStatsAndReviews.css";

const MAX_REVIEW_LENGTH = 500;
const RATING_VALUES = [1, 2, 3, 4, 5];
const UNAUTHORIZED_STATUS = 401;

/**
 * Displays basic user statistics, rating summary, and interactive user reviews.
 *
 * @param {Object} props - Component props.
 * @param {string} props.userId - Target user UUID.
 * @param {string} props.language - Active language code.
 * @param {boolean} [props.canReview] - Whether the viewer can submit a rating/review.
 * @param {(userId: string) => void} [props.onOpenProfile] - Opens a reviewer's profile.
 * @param {() => void} [props.onSessionExpired] - Called on 401 responses.
 * @returns {JSX.Element} The rendered stats and reviews panel.
 */
function UserStatsAndReviews({
    userId,
    language,
    canReview = false,
    onOpenProfile,
    onSessionExpired,
}) {
    const translate = useTranslation(language);
    const [stats, setStats] = useState(null);
    const [summary, setSummary] = useState({ averageRating: null, totalReviews: 0 });
    const [reviews, setReviews] = useState([]);
    const [myReview, setMyReview] = useState(null);
    const [isPrivateRestricted, setIsPrivateRestricted] = useState(false);
    const [isLoading, setIsLoading] = useState(true);
    const [loadError, setLoadError] = useState(false);
    const [reloadTick, setReloadTick] = useState(0);

    const [rating, setRating] = useState(0);
    const [comment, setComment] = useState("");
    const [formError, setFormError] = useState(null);
    const [isSaving, setIsSaving] = useState(false);

    useEffect(() => {
        let isActive = true;
        const controller = new AbortController();

        Promise.all([
            fetchUserStats(userId, { signal: controller.signal }),
            fetchUserReviews(userId, { signal: controller.signal }),
        ])
            .then(([statsData, reviewsData]) => {
                if (!isActive) {
                    return;
                }
                const restricted = Boolean(statsData.isPrivateRestricted || reviewsData.isPrivateRestricted);
                setIsPrivateRestricted(restricted);
                setStats(statsData.stats || null);
                setSummary(reviewsData.summary || { averageRating: null, totalReviews: 0 });
                setReviews(Array.isArray(reviewsData.reviews) ? reviewsData.reviews : []);
                setMyReview(reviewsData.myReview || null);
                setRating(reviewsData.myReview?.rating || 0);
                setComment(reviewsData.myReview?.comment || "");
                setLoadError(false);
                setIsLoading(false);
            })
            .catch((error) => {
                if (!isActive || error.name === "AbortError") {
                    return;
                }
                if (error.status === UNAUTHORIZED_STATUS) {
                    onSessionExpired?.();
                    return;
                }
                setLoadError(true);
                setIsLoading(false);
            });

        return () => {
            isActive = false;
            controller.abort();
        };
    }, [userId, reloadTick, onSessionExpired]);

    const handleSubmitReview = async (event) => {
        event.preventDefault();
        setFormError(null);

        if (rating < 1 || rating > 5) {
            setFormError(translate("userReviews.errors.ratingRequired"));
            return;
        }
        if (comment.trim().length > MAX_REVIEW_LENGTH) {
            setFormError(translate("userReviews.errors.commentTooLong", { count: MAX_REVIEW_LENGTH }));
            return;
        }

        setIsSaving(true);
        try {
            const result = await saveUserReview(userId, { rating, comment });
            setSummary(result.summary);
            setMyReview(result.review);
            setReviews((prev) => {
                const withoutMine = prev.filter((item) => item.id_review !== result.review.id_review);
                return [result.review, ...withoutMine];
            });
            setStats((prev) => (prev
                ? {
                    ...prev,
                    averageRating: result.summary.averageRating,
                    reviewsCount: result.summary.totalReviews,
                }
                : prev));
        } catch (error) {
            if (error.status === UNAUTHORIZED_STATUS) {
                onSessionExpired?.();
                return;
            }
            if (error.errorKey === "inappropriateContent") {
                setFormError(translate("moderation.inappropriateContentError"));
            } else {
                setFormError(translate("userReviews.errors.save"));
            }
        } finally {
            setIsSaving(false);
        }
    };

    const handleDeleteReview = async () => {
        setIsSaving(true);
        setFormError(null);
        try {
            const result = await deleteUserReview(userId);
            setSummary(result.summary);
            if (myReview) {
                setReviews((prev) => prev.filter((item) => item.id_review !== myReview.id_review));
            }
            setMyReview(null);
            setRating(0);
            setComment("");
            setStats((prev) => (prev
                ? {
                    ...prev,
                    averageRating: result.summary.averageRating,
                    reviewsCount: result.summary.totalReviews,
                }
                : prev));
        } catch (error) {
            if (error.status === UNAUTHORIZED_STATUS) {
                onSessionExpired?.();
                return;
            }
            setFormError(translate("userReviews.errors.delete"));
        } finally {
            setIsSaving(false);
        }
    };

    if (isLoading) {
        return (
            <section className="user-stats-card">
                <p className="user-stats-state">{translate("userReviews.loading")}</p>
            </section>
        );
    }

    if (loadError) {
        return (
            <section className="user-stats-card">
                <p className="user-stats-error" role="alert">{translate("userReviews.errors.load")}</p>
                <button
                    type="button"
                    className="user-reviews-btn user-reviews-btn--secondary"
                    onClick={() => {
                        setIsLoading(true);
                        setLoadError(false);
                        setReloadTick((prev) => prev + 1);
                    }}
                >
                    {translate("userReviews.actions.retry")}
                </button>
            </section>
        );
    }

    if (isPrivateRestricted) {
        return (
            <section className="user-stats-card">
                <p className="user-stats-state">{translate("privacy.privateProfile")}</p>
            </section>
        );
    }

    const statItems = stats
        ? [
            {
                key: "rating",
                label: translate("userReviews.stats.rating"),
                value: stats.averageRating !== null ? `★ ${stats.averageRating}` : "—",
            },
            {
                key: "reviews",
                label: translate("userReviews.stats.reviews"),
                value: stats.reviewsCount,
            },
            {
                key: "posts",
                label: translate("userReviews.stats.posts"),
                value: stats.postsCount,
            },
            {
                key: "comments",
                label: translate("userReviews.stats.comments"),
                value: stats.commentsCount,
            },
            {
                key: "reactions",
                label: translate("userReviews.stats.reactions"),
                value: stats.reactionsReceived,
            },
            {
                key: "games",
                label: translate("userReviews.stats.games"),
                value: stats.videogamesCount,
            },
            {
                key: "communities",
                label: translate("userReviews.stats.communities"),
                value: stats.communitiesCount,
            },
            {
                key: "followers",
                label: translate("userReviews.stats.followers"),
                value: stats.followersCount,
            },
        ]
        : [];

    return (
        <div className="user-stats-reviews">
            <section className="user-stats-card" aria-labelledby="user-stats-heading">
                <h2 id="user-stats-heading" className="user-stats-title">
                    {translate("userReviews.statsTitle")}
                </h2>
                <div className="user-stats-grid">
                    {statItems.map((item) => (
                        <div key={item.key} className="user-stat-box">
                            <span className="user-stat-value">{item.value}</span>
                            <span className="user-stat-label">{item.label}</span>
                        </div>
                    ))}
                </div>
            </section>

            <section className="user-stats-card" aria-labelledby="user-reviews-heading">
                <div className="user-reviews-header">
                    <div>
                        <h2 id="user-reviews-heading" className="user-stats-title">
                            {translate("userReviews.reviewsTitle")}
                        </h2>
                        <p className="user-reviews-summary">
                            {summary.totalReviews > 0
                                ? translate("userReviews.summary", {
                                    average: summary.averageRating,
                                    count: summary.totalReviews,
                                })
                                : translate("userReviews.emptySummary")}
                        </p>
                    </div>
                </div>

                {canReview && (
                    <form className="user-review-form" onSubmit={handleSubmitReview}>
                        <div className="user-review-stars" role="group" aria-label={translate("userReviews.ratingLabel")}>
                            {RATING_VALUES.map((star) => (
                                <button
                                    key={star}
                                    type="button"
                                    className={`user-review-star${star <= rating ? " user-review-star--active" : ""}`}
                                    aria-label={translate("userReviews.starAria", { count: star })}
                                    aria-pressed={star <= rating}
                                    onClick={() => {
                                        setRating(star);
                                        setFormError(null);
                                    }}
                                >
                                    ★
                                </button>
                            ))}
                        </div>
                        <div className="user-review-textarea-wrap">
                            <textarea
                                className="user-review-textarea"
                                value={comment}
                                maxLength={MAX_REVIEW_LENGTH}
                                placeholder={translate("userReviews.commentPlaceholder")}
                                aria-label={translate("userReviews.commentLabel")}
                                onChange={(event) => {
                                    setComment(event.target.value);
                                    setFormError(null);
                                }}
                            />
                            <span className="user-review-counter">
                                {comment.length}/{MAX_REVIEW_LENGTH}
                            </span>
                        </div>
                        {formError !== null && (
                            <p className="user-stats-error" role="alert">{formError}</p>
                        )}
                        <div className="user-review-actions">
                            {myReview && (
                                <button
                                    type="button"
                                    className="user-reviews-btn user-reviews-btn--danger"
                                    disabled={isSaving}
                                    onClick={handleDeleteReview}
                                >
                                    {translate("userReviews.actions.delete")}
                                </button>
                            )}
                            <button
                                type="submit"
                                className="user-reviews-btn user-reviews-btn--primary"
                                disabled={isSaving}
                            >
                                {isSaving
                                    ? translate("userReviews.actions.saving")
                                    : myReview
                                        ? translate("userReviews.actions.update")
                                        : translate("userReviews.actions.submit")}
                            </button>
                        </div>
                    </form>
                )}

                {reviews.length === 0 ? (
                    <p className="user-stats-state">{translate("userReviews.emptyReviews")}</p>
                ) : (
                    <ul className="user-review-list">
                        {reviews.map((item) => {
                            const reviewer = item.reviewer;
                            const reviewerName = reviewer?.display_name || reviewer?.username || "";
                            return (
                                <li key={item.id_review} className="user-review-item">
                                    <div className="user-review-item-header">
                                        <button
                                            type="button"
                                            className="user-review-author"
                                            disabled={!onOpenProfile || !reviewer?.id_user}
                                            onClick={() => onOpenProfile?.(reviewer.id_user)}
                                        >
                                            <UserAvatar
                                                name={reviewerName}
                                                photoUrl={reviewer?.profile_photo_url}
                                                className="user-review-avatar"
                                            />
                                            <span>
                                                <strong className="user-review-author-name">{reviewerName}</strong>
                                                {reviewer?.username && (
                                                    <span className="user-review-author-handle"> @{reviewer.username}</span>
                                                )}
                                            </span>
                                        </button>
                                        <div className="user-review-meta">
                                            <span className="user-review-badge" aria-label={`${item.rating}/5`}>
                                                {"★".repeat(item.rating)}
                                                {"☆".repeat(5 - item.rating)}
                                            </span>
                                            <time className="user-review-date">
                                                {formatPostDate(item.updated_at || item.created_at, language)}
                                            </time>
                                        </div>
                                    </div>
                                    {item.comment && (
                                        <p className="user-review-comment">{item.comment}</p>
                                    )}
                                </li>
                            );
                        })}
                    </ul>
                )}
            </section>
        </div>
    );
}

export default UserStatsAndReviews;
