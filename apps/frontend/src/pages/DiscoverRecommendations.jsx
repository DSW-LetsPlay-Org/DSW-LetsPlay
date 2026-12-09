import { useEffect, useState } from "react";
import { useTranslation } from "../hooks/useTranslation.js";
import { fetchRecommendations } from "../services/recommendationsService.js";
import { followUser } from "../services/followService.js";
import UserAvatar from "../components/UserAvatar/UserAvatar.jsx";
import "./DiscoverRecommendations.css";

const UNAUTHORIZED_STATUS = 401;

/**
 * Returns up to two uppercase initials for a videogame cover fallback.
 *
 * @param {string} name - Videogame title.
 * @returns {string} Initials.
 */
function getGameInitials(name) {
    if (typeof name !== "string" || name.trim() === "") {
        return "?";
    }
    const words = name.trim().split(/\s+/);
    if (words.length === 1) {
        return words[0].slice(0, 2).toUpperCase();
    }
    return `${words[0][0]}${words[1][0]}`.toUpperCase();
}

/**
 * Discover / Recommendations page (CU-48, RF-132, RF-134, RF-135):
 * deterministic player and videogame recommendations.
 *
 * @param {Object} props - Component props.
 * @param {string} props.language - Active language code.
 * @param {(gameId: string) => void} props.onSelectGame - Opens a videogame detail page.
 * @param {(userId: string) => void} props.onOpenUserProfile - Opens a user profile page.
 * @param {() => void} [props.onSessionExpired] - Called on 401 responses.
 * @returns {JSX.Element} The rendered Discover recommendations page.
 */
function DiscoverRecommendations({
    language,
    onSelectGame,
    onOpenUserProfile,
    onSessionExpired,
}) {
    const translate = useTranslation(language);
    const [videogames, setVideogames] = useState([]);
    const [users, setUsers] = useState([]);
    const [followStates, setFollowStates] = useState({});
    const [followPendingId, setFollowPendingId] = useState(null);
    const [failedCovers, setFailedCovers] = useState({});
    const [isLoading, setIsLoading] = useState(true);
    const [hasError, setHasError] = useState(false);
    const [reloadTick, setReloadTick] = useState(0);

    useEffect(() => {
        let isActive = true;
        const controller = new AbortController();

        fetchRecommendations({ signal: controller.signal })
            .then((data) => {
                if (!isActive) {
                    return;
                }
                setVideogames(data.videogames);
                setUsers(data.users);
                setHasError(false);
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
                setHasError(true);
                setIsLoading(false);
            });

        return () => {
            isActive = false;
            controller.abort();
        };
    }, [reloadTick, onSessionExpired]);

    const handleQuickFollow = async (targetUserId) => {
        setFollowPendingId(targetUserId);
        try {
            const result = await followUser(targetUserId);
            setFollowStates((prev) => ({
                ...prev,
                [targetUserId]: result.connectionState || "following",
            }));
        } catch (error) {
            if (error.status === UNAUTHORIZED_STATUS) {
                onSessionExpired?.();
            }
        } finally {
            setFollowPendingId(null);
        }
    };

    if (isLoading) {
        return (
            <section className="discover-page" aria-labelledby="discover-title">
                <h1 id="discover-title" className="discover-title">{translate("discover.title")}</h1>
                <p className="discover-state">{translate("discover.loading")}</p>
            </section>
        );
    }

    if (hasError) {
        return (
            <section className="discover-page" aria-labelledby="discover-title">
                <h1 id="discover-title" className="discover-title">{translate("discover.title")}</h1>
                <div className="discover-error-box" role="alert">
                    <p>{translate("discover.loadError")}</p>
                    <button
                        type="button"
                        className="discover-btn discover-btn--primary"
                        onClick={() => {
                            setIsLoading(true);
                            setHasError(false);
                            setReloadTick((prev) => prev + 1);
                        }}
                    >
                        {translate("discover.retry")}
                    </button>
                </div>
            </section>
        );
    }

    return (
        <section className="discover-page" aria-labelledby="discover-title">
            <header className="discover-header">
                <div>
                    <h1 id="discover-title" className="discover-title">{translate("discover.title")}</h1>
                    <p className="discover-subtitle">{translate("discover.subtitle")}</p>
                </div>
            </header>

            <section className="discover-section" aria-labelledby="discover-users-title">
                <h2 id="discover-users-title" className="discover-section-title">
                    {translate("discover.usersTitle")}
                </h2>
                {users.length === 0 ? (
                    <p className="discover-state">{translate("discover.emptyUsers")}</p>
                ) : (
                    <div className="discover-users-grid">
                        {users.map((user) => {
                            const displayName = user.display_name || user.username;
                            const state = followStates[user.id_user] || "none";
                            const isFollowBusy = followPendingId === user.id_user;

                            let followLabel = translate("follows.follow");
                            if (state === "following") {
                                followLabel = translate("follows.following");
                            } else if (state === "pending") {
                                followLabel = translate("follows.requested");
                            }

                            return (
                                <article key={user.id_user} className="discover-user-card">
                                    <div className="discover-user-top">
                                        <UserAvatar
                                            name={displayName}
                                            photoUrl={user.profile_photo_url}
                                            className="discover-user-avatar"
                                        />
                                        <div className="discover-user-identity">
                                            <strong className="discover-user-name">{displayName}</strong>
                                            <span className="discover-user-handle">@{user.username}</span>
                                        </div>
                                    </div>

                                    <div className="discover-tags">
                                        {user.sharedGamesCount > 0 && (
                                            <span className="discover-tag discover-tag--accent">
                                                {translate("discover.sharedGamesCount", { count: user.sharedGamesCount })}
                                            </span>
                                        )}
                                        {user.sharedPlatforms?.slice(0, 2).map((plat) => (
                                            <span key={plat} className="discover-tag">{plat}</span>
                                        ))}
                                        {user.sharedGenres?.slice(0, 2).map((genre) => (
                                            <span key={genre} className="discover-tag">{genre}</span>
                                        ))}
                                    </div>

                                    {user.sharedGames?.length > 0 && (
                                        <p className="discover-shared-games">
                                            {user.sharedGames.slice(0, 3).join(", ")}
                                        </p>
                                    )}

                                    <div className="discover-card-actions">
                                        <button
                                            type="button"
                                            className="discover-btn discover-btn--secondary"
                                            onClick={() => onOpenUserProfile(user.id_user)}
                                        >
                                            {translate("discover.viewProfile")}
                                        </button>
                                        <button
                                            type="button"
                                            className={`discover-btn ${state === "none" ? "discover-btn--primary" : "discover-btn--secondary"}`}
                                            disabled={state !== "none" || isFollowBusy}
                                            onClick={() => handleQuickFollow(user.id_user)}
                                        >
                                            {followLabel}
                                        </button>
                                    </div>
                                </article>
                            );
                        })}
                    </div>
                )}
            </section>

            <section className="discover-section" aria-labelledby="discover-games-title">
                <h2 id="discover-games-title" className="discover-section-title">
                    {translate("discover.gamesTitle")}
                </h2>
                {videogames.length === 0 ? (
                    <p className="discover-state">{translate("discover.emptyGames")}</p>
                ) : (
                    <div className="discover-games-grid">
                        {videogames.map((game) => {
                            const showCover = Boolean(game.cover_url) && !failedCovers[game.id_videogame];
                            const reasons = [
                                ...(game.matchedGenres || []),
                                ...(game.matchedPlatforms || []),
                            ];

                            return (
                                <article key={game.id_videogame} className="discover-game-card">
                                    <div className="discover-game-cover">
                                        {showCover ? (
                                            <img
                                                src={game.cover_url}
                                                alt={game.name}
                                                loading="lazy"
                                                className="discover-game-img"
                                                onError={() =>
                                                    setFailedCovers((prev) => ({
                                                        ...prev,
                                                        [game.id_videogame]: true,
                                                    }))
                                                }
                                            />
                                        ) : (
                                            <span className="discover-game-initials" aria-hidden="true">
                                                {getGameInitials(game.name)}
                                            </span>
                                        )}
                                    </div>
                                    <div className="discover-game-body">
                                        <h3 className="discover-game-name">{game.name}</h3>
                                        <div className="discover-tags">
                                            {game.genre && <span className="discover-tag">{game.genre}</span>}
                                            {game.platform && <span className="discover-tag">{game.platform}</span>}
                                        </div>
                                        {reasons.length > 0 && (
                                            <p className="discover-match-reason">
                                                {translate("discover.matchReason", {
                                                    reasons: reasons.slice(0, 3).join(", "),
                                                })}
                                            </p>
                                        )}
                                        <div className="discover-card-actions">
                                            <button
                                                type="button"
                                                className="discover-btn discover-btn--primary"
                                                onClick={() => onSelectGame(game.id_videogame)}
                                            >
                                                {translate("discover.viewGame")}
                                            </button>
                                        </div>
                                    </div>
                                </article>
                            );
                        })}
                    </div>
                )}
            </section>
        </section>
    );
}

export default DiscoverRecommendations;
