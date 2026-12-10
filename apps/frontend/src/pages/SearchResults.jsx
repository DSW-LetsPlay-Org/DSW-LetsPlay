import { useState } from "react";
import { hasActiveFilters } from "../data/searchFilters.js";
import { useTranslation } from "../hooks/useTranslation.js";
import { useSearchResults } from "../hooks/useSearchResults.js";
import { followUser } from "../services/followService.js";
import { joinCommunity, requestJoinPrivateCommunity } from "../services/communityService.js";
import { MIN_SEARCH_LENGTH } from "../services/searchService.js";
import FeedPostCard from "../components/FeedPostCard/FeedPostCard.jsx";
import SearchFilters from "../components/SearchFilters/SearchFilters.jsx";
import UserAvatar from "../components/UserAvatar/UserAvatar.jsx";
import "./SearchResults.css";

const TABS = ["all", "users", "games", "communities", "posts"];
const GROUP_LABELS = {
    users: "search.tabs.users",
    games: "search.tabs.games",
    communities: "search.tabs.communities",
    posts: "search.tabs.posts"
};
const UNAUTHORIZED_STATUS = 401;

/**
 * Renders one tab button with its result count.
 *
 * @param {Object} props - Component props.
 * @param {string} props.tab - Tab identifier.
 * @param {boolean} props.isActive - Whether the tab is selected.
 * @param {number} props.count - Number of matches.
 * @param {Function} props.onSelect - Called with the selected tab.
 * @param {Function} props.translate - Translation function.
 * @returns {JSX.Element} The rendered tab.
 */
function SearchTab({ tab, isActive, count, onSelect, translate }) {
    return (
        <button
            type="button"
            role="tab"
            aria-selected={isActive}
            className={`search-tab${isActive ? " search-tab--active" : ""}`}
            onClick={() => onSelect(tab)}
        >
            <span>{translate(`search.tabs.${tab}`)}</span>
            <span className="search-tab-count">{count}</span>
        </button>
    );
}

/**
 * Renders one account result with its follow action.
 *
 * @param {Object} props - Component props.
 * @param {Object} props.user - Account result.
 * @param {boolean} props.isUpdating - Whether this account is being followed.
 * @param {Function} props.onOpenProfile - Opens the profile of the account.
 * @param {Function} props.onFollow - Follows the account.
 * @param {Function} props.translate - Translation function.
 * @returns {JSX.Element} The rendered account row.
 */
function UserResultRow({ user, isUpdating, onOpenProfile, onFollow, translate }) {
    const name = user.display_name || user.username;
    const connectionState = user.connection_state;
    const canFollow = !user.is_self && connectionState === "none";
    let actionLabel = translate("search.user.follow");
    if (connectionState === "following") {
        actionLabel = translate("search.user.following");
    } else if (connectionState === "pending") {
        actionLabel = translate("search.user.pending");
    }

    return (
        <li className="search-user-row">
            <button
                type="button"
                className="search-user-main"
                aria-label={translate("search.user.viewProfile", { name })}
                onClick={() => onOpenProfile(user.id_user)}
            >
                <UserAvatar
                    name={name}
                    photoUrl={user.profile_photo_url}
                    className="search-user-avatar"
                />
                <span className="search-user-text">
                    <span className="search-user-name">
                        {name}
                        {user.is_self && (
                            <span className="search-self-badge">
                                {translate("search.user.selfBadge")}
                            </span>
                        )}
                        {user.is_private && (
                            <span className="search-private-badge">
                                {translate("search.user.privateBadge")}
                            </span>
                        )}
                    </span>
                    <span className="search-user-handle">@{user.username}</span>
                    {!user.is_private && user.description && (
                        <span className="search-user-bio">{user.description}</span>
                    )}
                </span>
            </button>
            {!user.is_self && (
                <button
                    type="button"
                    className="search-follow-button"
                    disabled={!canFollow || isUpdating}
                    onClick={() => onFollow(user.id_user)}
                >
                    {isUpdating ? translate("search.loading") : actionLabel}
                </button>
            )}
        </li>
    );
}

/**
 * Renders one videogame result.
 *
 * @param {Object} props - Component props.
 * @param {Object} props.game - Videogame result.
 * @param {Function} props.onSelectGame - Opens the videogame page.
 * @param {Function} props.translate - Translation function.
 * @returns {JSX.Element} The rendered videogame card.
 */
function GameResultCard({ game, onSelectGame, translate }) {
    const meta = [game.genre, game.platform].filter(Boolean).join(" · ");
    return (
        <li className="search-game-item">
            <button
                type="button"
                className="search-game-card"
                aria-label={translate("search.game.open", { name: game.name })}
                onClick={() => onSelectGame(game.id_videogame)}
            >
                {game.cover_url ? (
                    <img
                        src={game.cover_url}
                        alt=""
                        className="search-game-cover"
                        loading="lazy"
                    />
                ) : (
                    <span
                        className="search-game-cover search-game-cover--fallback"
                        aria-hidden="true"
                    >
                        {game.name.slice(0, 2).toUpperCase()}
                    </span>
                )}
                <span className="search-game-text">
                    <span className="search-game-name">{game.name}</span>
                    {meta && <span className="search-game-meta">{meta}</span>}
                </span>
            </button>
        </li>
    );
}

/**
 * Renders one community result with its join action.
 *
 * @param {Object} props - Component props.
 * @param {Object} props.community - Community result.
 * @param {Function} props.translate - Translation function.
 * @returns {JSX.Element} The rendered community card.
 */
function CommunityResultCard({
    community,
    isJoined,
    isRequested,
    isJoining,
    onSelectCommunity,
    onJoinCommunity,
    translate,
}) {
    const isPrivate = community.type === "PRIVATE";
    const effectiveMember = Boolean(community.is_member || isJoined);
    const effectivePending = Boolean(community.has_pending_request || isRequested);
    const joinLabel = isPrivate
        ? translate("search.community.requestJoin")
        : translate("search.community.join");

    return (
        <li className="search-community-card">
            <button
                type="button"
                className="search-community-header"
                onClick={() => onSelectCommunity?.(community.id_community)}
                style={{ background: "none", border: 0, padding: 0, textAlign: "left", cursor: "pointer", width: "100%" }}
            >
                <UserAvatar
                    name={community.name}
                    photoUrl={community.image_url}
                    className="search-community-avatar"
                />
                <span className="search-community-text">
                    <span className="search-community-name">{community.name}</span>
                    <span className="search-community-meta">
                        <span
                            className={`search-type-badge${
                                isPrivate ? " search-type-badge--private" : ""
                            }`}
                        >
                            {translate(isPrivate
                                ? "search.community.private"
                                : "search.community.public")}
                        </span>
                        {translate("search.community.members", {
                            count: community.member_count
                        })}
                    </span>
                </span>
            </button>
            <p className="search-community-description">
                {community.description || translate("search.community.noDescription")}
            </p>
            {effectiveMember ? (
                <span className="search-community-member">
                    {translate("search.community.member")}
                </span>
            ) : effectivePending ? (
                <span className="search-community-member">
                    {translate("communities.requestPending")}
                </span>
            ) : (
                <button
                    type="button"
                    className="search-community-join"
                    disabled={isJoining}
                    onClick={() => onJoinCommunity?.(community)}
                >
                    {joinLabel}
                </button>
            )}
        </li>
    );
}

/**
 * Renders a titled result section with an optional "view all" action.
 *
 * @param {Object} props - Component props.
 * @param {string} props.title - Section heading.
 * @param {Function} [props.onViewAll] - Switches to the full tab.
 * @param {Function} props.translate - Translation function.
 * @param {JSX.Element} props.children - Section content.
 * @returns {JSX.Element} The rendered section.
 */
function ResultSection({ title, onViewAll, translate, children }) {
    return (
        <section className="search-section">
            <div className="search-section-header">
                <h2 className="search-section-title">{title}</h2>
                {onViewAll && (
                    <button type="button" className="search-section-action" onClick={onViewAll}>
                        {translate("search.viewAll")}
                    </button>
                )}
            </div>
            {children}
        </section>
    );
}

/**
 * Global search results page. Shows the grouped overview on the "all" tab and a
 * paginated list of the selected group on the other tabs.
 *
 * @param {Object} props - Component props.
 * @param {string} props.language - Active UI language code.
 * @param {string} props.query - Submitted search text.
 * @param {string} props.tab - Active tab.
 * @param {Function} props.onTabChange - Changes the active tab.
 * @param {Object} props.filters - Active search filters.
 * @param {Function} props.onFiltersChange - Changes the active filters.
 * @param {Function} props.onClearFilters - Clears every filter.
 * @param {Object} [props.filterOptions] - Available genres and platforms.
 * @param {boolean} [props.isLoadingFilterOptions] - Whether the options are loading.
 * @param {boolean} [props.filterOptionsError] - Whether the options failed to load.
 * @param {Function} props.onOpenProfile - Opens a user profile.
 * @param {Function} props.onSelectGame - Opens a videogame page.
 * @param {Function} [props.onSessionExpired] - Called when the session is rejected.
 * @returns {JSX.Element} The rendered results page.
 */
function SearchResults({
    language,
    query,
    tab,
    onTabChange,
    filters,
    onFiltersChange,
    onClearFilters,
    filterOptions = {},
    isLoadingFilterOptions = false,
    filterOptionsError = false,
    onOpenProfile,
    onSelectGame,
    onSelectCommunity,
    onSessionExpired
}) {
    const translate = useTranslation(language);
    const {
        results,
        counts,
        isLoading,
        isLoadingMore,
        hasError,
        hasMore,
        loadMore,
        reload,
        markUserFollowed
    } = useSearchResults({ query, tab, filters, onSessionExpired });
    const [followingUserId, setFollowingUserId] = useState(null);
    const [joiningCommunityId, setJoiningCommunityId] = useState(null);
    const [joinedCommunityIds, setJoinedCommunityIds] = useState(() => new Set());
    const [requestedCommunityIds, setRequestedCommunityIds] = useState(() => new Set());
    const [actionFailed, setActionFailed] = useState(false);
    const totalCount = counts.users + counts.games + counts.communities + counts.posts;
    const trimmedQuery = query.trim();
    const hasQuery = trimmedQuery.length > 0;
    const hasFilters = hasActiveFilters(filters);
    const isQueryValid = trimmedQuery.length >= MIN_SEARCH_LENGTH || hasFilters;
    let resultsTitle = translate("search.untitled");
    if (hasQuery) {
        resultsTitle = translate("search.title", { query });
    } else if (hasFilters) {
        resultsTitle = translate("search.filteredTitle");
    }

    async function handleFollow(userId) {
        setFollowingUserId(userId);
        setActionFailed(false);
        try {
            const data = await followUser(userId);
            markUserFollowed(userId, data.connectionState ?? "following");
        } catch (error) {
            if (error.status === UNAUTHORIZED_STATUS) {
                onSessionExpired?.();
                return;
            }
            setActionFailed(true);
        } finally {
            setFollowingUserId(null);
        }
    }

    async function handleJoinCommunity(community) {
        if (!community?.id_community || joiningCommunityId) {
            return;
        }
        setJoiningCommunityId(community.id_community);
        setActionFailed(false);
        try {
            if (community.type === "PRIVATE") {
                await requestJoinPrivateCommunity(community.id_community);
                setRequestedCommunityIds((prev) => new Set(prev).add(community.id_community));
            } else {
                await joinCommunity(community.id_community);
                setJoinedCommunityIds((prev) => new Set(prev).add(community.id_community));
            }
        } catch (error) {
            if (error.status === UNAUTHORIZED_STATUS) {
                onSessionExpired?.();
                return;
            }
            if (error.status === 409) {
                setRequestedCommunityIds((prev) => new Set(prev).add(community.id_community));
            } else {
                setActionFailed(true);
            }
        } finally {
            setJoiningCommunityId(null);
        }
    }

    function renderUsers(users) {
        return (
            <ul className="search-user-list">
                {users.map((user) => (
                    <UserResultRow
                        key={user.id_user}
                        user={user}
                        isUpdating={followingUserId === user.id_user}
                        onOpenProfile={onOpenProfile}
                        onFollow={handleFollow}
                        translate={translate}
                    />
                ))}
            </ul>
        );
    }

    function renderGames(games) {
        return (
            <ul className="search-game-list">
                {games.map((game) => (
                    <GameResultCard
                        key={game.id_videogame}
                        game={game}
                        onSelectGame={onSelectGame}
                        translate={translate}
                    />
                ))}
            </ul>
        );
    }

    function renderCommunities(communities) {
        return (
            <ul className="search-community-list">
                {communities.map((community) => (
                    <CommunityResultCard
                        key={community.id_community}
                        community={community}
                        isJoined={joinedCommunityIds.has(community.id_community)}
                        isRequested={requestedCommunityIds.has(community.id_community)}
                        isJoining={joiningCommunityId === community.id_community}
                        onSelectCommunity={onSelectCommunity}
                        onJoinCommunity={handleJoinCommunity}
                        translate={translate}
                    />
                ))}
            </ul>
        );
    }

    function renderPosts(posts) {
        return (
            <div className="search-post-list">
                {posts.map((post) => (
                    <FeedPostCard key={post.id_post} post={post} language={language} />
                ))}
            </div>
        );
    }

    function renderGroup(group) {
        const items = results[group];
        if (items.length === 0) {
            return (
                <p className="search-empty-group" role="status">
                    {translate("search.emptyGroup", {
                        group: translate(GROUP_LABELS[group]).toLowerCase()
                    })}
                </p>
            );
        }
        if (group === "users") {
            return renderUsers(items);
        }
        if (group === "games") {
            return renderGames(items);
        }
        if (group === "communities") {
            return renderCommunities(items);
        }
        return renderPosts(items);
    }

    function renderOverview() {
        return (
            <div className="search-overview">
                <div className="search-overview-main">
                    {results.communities.length > 0 && (
                        <ResultSection
                            title={translate("search.sections.communities")}
                            onViewAll={() => onTabChange("communities")}
                            translate={translate}
                        >
                            {renderCommunities(results.communities)}
                        </ResultSection>
                    )}
                    {results.posts.length > 0 && (
                        <ResultSection
                            title={translate("search.sections.posts")}
                            onViewAll={() => onTabChange("posts")}
                            translate={translate}
                        >
                            {renderPosts(results.posts)}
                        </ResultSection>
                    )}
                </div>
                <aside className="search-overview-aside">
                    {results.users.length > 0 && (
                        <ResultSection
                            title={translate("search.sections.users")}
                            onViewAll={() => onTabChange("users")}
                            translate={translate}
                        >
                            {renderUsers(results.users)}
                        </ResultSection>
                    )}
                    {results.games.length > 0 && (
                        <ResultSection
                            title={translate("search.sections.games")}
                            onViewAll={() => onTabChange("games")}
                            translate={translate}
                        >
                            {renderGames(results.games)}
                        </ResultSection>
                    )}
                </aside>
            </div>
        );
    }

    function renderContent() {
        if (!isQueryValid) {
            return (
                <p className="search-empty" role="status">
                    {translate("search.tooShort")}
                </p>
            );
        }
        if (isLoading) {
            return (
                <div className="search-state-card" role="status">
                    <div className="search-spinner" aria-hidden="true" />
                    <p>{translate("search.loading")}</p>
                </div>
            );
        }
        if (hasError) {
            return (
                <div className="search-state-card" role="alert">
                    <h2>{translate("search.loadError")}</h2>
                    <button type="button" className="search-retry" onClick={reload}>
                        {translate("search.retry")}
                    </button>
                </div>
            );
        }
        if (totalCount === 0) {
            return (
                <p className="search-empty" role="status">
                    {hasQuery
                        ? translate("search.empty", { query })
                        : translate("search.emptyFiltered")}
                </p>
            );
        }
        if (tab === "all") {
            return renderOverview();
        }
        return (
            <div className="search-group">
                {renderGroup(tab)}
                {hasMore && (
                    <button
                        type="button"
                        className="search-load-more"
                        disabled={isLoadingMore}
                        onClick={loadMore}
                    >
                        {translate(isLoadingMore ? "search.loadingMore" : "search.loadMore")}
                    </button>
                )}
                {!hasMore && results[tab].length > 0 && (
                    <p className="search-end" role="status">
                        {translate("search.end")}
                    </p>
                )}
            </div>
        );
    }

    return (
        <section className="search-results" aria-labelledby="search-results-title">
            <header className="search-results-header">
                <h1 id="search-results-title" className="search-results-title">
                    {resultsTitle}
                </h1>
                <p className="search-results-subtitle">
                    {translate("search.totalCount", { count: totalCount })}
                </p>
            </header>

            <div className="search-filter-bar">
                <SearchFilters
                    language={language}
                    variant="page"
                    filters={filters}
                    options={filterOptions}
                    isLoadingOptions={isLoadingFilterOptions}
                    optionsError={filterOptionsError}
                    onChange={onFiltersChange}
                    onClear={onClearFilters}
                />
            </div>

            <div
                className="search-tabs"
                role="tablist"
                aria-label={translate("search.tabsLabel")}
            >
                {TABS.map((tabKey) => (
                    <SearchTab
                        key={tabKey}
                        tab={tabKey}
                        isActive={tab === tabKey}
                        count={tabKey === "all" ? totalCount : counts[tabKey]}
                        onSelect={onTabChange}
                        translate={translate}
                    />
                ))}
            </div>

            {actionFailed && (
                <p className="search-action-error" role="alert">
                    {translate("search.actions.error")}
                </p>
            )}

            {renderContent()}
        </section>
    );
}

export default SearchResults;
