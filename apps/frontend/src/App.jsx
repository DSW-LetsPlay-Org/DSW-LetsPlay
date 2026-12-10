import { useCallback, useEffect, useRef, useState } from "react";
import { DEFAULT_LANGUAGE, LANGUAGE_CODES } from "./i18n/i18n.js";
import { useTranslation } from "./hooks/useTranslation.js";
import ExploreGames from "./pages/ExploreGames.jsx";
import GameDetail from "./pages/GameDetail.jsx";
import LfgSearch from "./pages/LfgSearch.jsx";
import UserProfile from "./pages/UserProfile.jsx";
import Messages from "./pages/Messages.jsx";
import Feed from "./pages/Feed.jsx";
import DiscoverRecommendations from "./pages/DiscoverRecommendations.jsx";
import Communities from "./pages/Communities.jsx";
import ModerationPanel from "./pages/ModerationPanel.jsx";
import SearchResults from "./pages/SearchResults.jsx";
import Settings from "./pages/Settings.jsx";
import CreatePostModal from "./components/CreatePostModal/CreatePostModal.jsx";
import NotificationsPopover from "./components/NotificationsPopover/NotificationsPopover.jsx";
import Omnibox from "./components/Omnibox/Omnibox.jsx";
import UserAvatar from "./components/UserAvatar/UserAvatar.jsx";
import LoginForm from "./components/LoginForm.jsx";
import RegisterForm from "./components/RegisterForm.jsx";
import RecoveryForm from "./components/RecoveryForm.jsx";
import { fetchCurrentUser, logout } from "./services/authService.js";
import {
    fetchNotifications,
    markAllNotificationsRead,
    markNotificationRead,
} from "./services/notificationsService.js";
import { MIN_SEARCH_LENGTH } from "./services/searchService.js";
import { EMPTY_SEARCH_FILTERS, hasActiveFilters } from "./data/searchFilters.js";
import { useVideogameFilterOptions } from "./hooks/useVideogameFilterOptions.js";
import { useUnreadMessages } from "./hooks/useUnreadMessages.js";
import { useMessageNotificationsPreference } from "./hooks/useMessageNotificationsPreference.js";
import { clearViewState, loadViewState, saveViewState } from "./services/viewStateService.js";
import { loadProfile } from "./services/profileService.js";
import { fetchCommunities } from "./services/communityService.js";
import ProfileForm from "./ProfileForm.jsx";
import WelcomeSurvey from "./WelcomeSurvey.jsx";
import { loadWelcomeSurvey } from "./services/welcomeSurveyService.js";
import "./App.css";
import "./Auth.css";

const VIEWS = {
    FEED: "feed",
    DISCOVER: "discover",
    COMMUNITIES: "communities",
    EXPLORE: "explore",
    LFG: "lfg",
    PROFILE: "profile",
    USER_PROFILE: "userProfile",
    MESSAGES: "messages",
    SEARCH: "search",
    SETTINGS: "settings",
};

const VIEW_VALUES = new Set(Object.values(VIEWS));

const PROFILE_RETURN_VIEWS = new Set([
    VIEWS.FEED,
    VIEWS.DISCOVER,
    VIEWS.COMMUNITIES,
    VIEWS.EXPLORE,
    VIEWS.LFG,
    VIEWS.PROFILE,
    VIEWS.MESSAGES,
    VIEWS.SEARCH,
    VIEWS.SETTINGS,
]);

const DEFAULT_VIEW_STATE = Object.freeze({
    activeView: VIEWS.FEED,
    selectedGameId: null,
    selectedUserId: null,
    selectedCommunityId: null,
    messagePeerId: null,
    profileReturnView: VIEWS.LFG,
    lfgPreselectedGameId: "",
});

const ADMIN_ROUTES = new Set(["/admin", "/admin/moderation"]);

const SURVEY_CHECK_FAILED = "failed";
const UNAUTHORIZED_STATUS = 401;

const LIBRARY_STORAGE_KEY = "letsPlay.gameLibrary";

const EXPLORE_NAV_ITEMS = [
    { key: "home", view: VIEWS.FEED },
    { key: "discover", view: VIEWS.DISCOVER },
    { key: "lfg", view: VIEWS.LFG },
    { key: "games", view: VIEWS.EXPLORE },
    { key: "communities", view: VIEWS.COMMUNITIES },
    { key: "createCommunity", view: VIEWS.COMMUNITIES, action: "create" },
    { key: "messages", view: VIEWS.MESSAGES },
    { key: "profile", view: VIEWS.PROFILE },
    { key: "settings", view: VIEWS.SETTINGS },
];

/**
 * Checks whether the browser pathname targets the isolated administration shell.
 *
 * @param {string} pathname - Current window.location.pathname value.
 * @returns {boolean} True when the pathname is an admin moderation route.
 */
function isAdminPathname(pathname) {
    return ADMIN_ROUTES.has(pathname);
}

/**
 * Loads the locally persisted videogame library from localStorage,
 * degrading safely to an empty array if missing or malformed.
 *
 * @returns {Array<{id_videogame: string, name: string}>} Saved library items.
 */
function loadLibraryGames() {
    try {
        const rawValue = window.localStorage.getItem(LIBRARY_STORAGE_KEY);
        if (!rawValue) {
            return [];
        }
        const parsed = JSON.parse(rawValue);
        if (!Array.isArray(parsed)) {
            return [];
        }
        return parsed.filter(
            (item) =>
                item &&
                typeof item.id_videogame === "string" &&
                item.id_videogame.trim() !== "" &&
                typeof item.name === "string" &&
                item.name.trim() !== ""
        );
    } catch {
        return [];
    }
}

/**
 * Persists the local videogame library list in localStorage.
 *
 * @param {Array<{id_videogame: string, name: string}>} games - Library items to save.
 */
function saveLibraryGames(games) {
    try {
        window.localStorage.setItem(LIBRARY_STORAGE_KEY, JSON.stringify(games));
    } catch {
        // Ignore storage quota or private browsing errors cleanly.
    }
}

/**
 * Normalizes an optional navigation id, returning null for empty values.
 *
 * @param {unknown} value - Candidate id read from the persisted snapshot.
 * @returns {string|null} The trimmed id, or null when it is not a valid id.
 */
function readNavigationId(value) {
    if (typeof value !== "string") {
        return null;
    }
    const trimmedValue = value.trim();
    return trimmedValue === "" ? null : trimmedValue;
}

/**
 * Validates a persisted navigation snapshot and falls back to safe defaults.
 *
 * @param {Object|null} savedState - Snapshot read from sessionStorage.
 * @returns {Object} A complete snapshot with valid views and ids.
 */
function normalizeViewState(savedState) {
    if (!savedState) {
        return DEFAULT_VIEW_STATE;
    }
    const requestedView = savedState.activeView === VIEWS.SEARCH
        ? VIEWS.FEED
        : VIEW_VALUES.has(savedState.activeView)
            ? savedState.activeView
            : VIEWS.FEED;
    const selectedUserId = readNavigationId(savedState.selectedUserId);
    const activeView = requestedView === VIEWS.USER_PROFILE && selectedUserId === null
        ? VIEWS.FEED
        : requestedView;
    return {
        activeView,
        selectedGameId: readNavigationId(savedState.selectedGameId),
        selectedUserId,
        selectedCommunityId: readNavigationId(savedState.selectedCommunityId),
        messagePeerId: readNavigationId(savedState.messagePeerId),
        profileReturnView: PROFILE_RETURN_VIEWS.has(savedState.profileReturnView)
            ? savedState.profileReturnView
            : VIEWS.LFG,
        lfgPreselectedGameId: readNavigationId(savedState.lfgPreselectedGameId) ?? "",
    };
}

/**
 * Application root: gates access behind authentication and the welcome survey,
 * then renders the Figma-aligned Top Header, Left Sidebar, and active workspace
 * view (Explore Games, Game Detail, Profile, LFG, or the admin moderation shell).
 *
 * @returns {JSX.Element} The rendered application.
 */
const THEME_STORAGE_KEY = "letsPlay.theme";
const THEMES = { DARK: "dark", LIGHT: "light" };

/**
 * Loads the persisted theme preference, defaulting to dark mode.
 *
 * @returns {"dark"|"light"} Active theme name.
 */
function loadSavedTheme() {
    try {
        const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
        return stored === THEMES.LIGHT ? THEMES.LIGHT : THEMES.DARK;
    } catch {
        return THEMES.DARK;
    }
}

/**
 * Persists the selected theme preference in localStorage.
 *
 * @param {"dark"|"light"} theme - Theme to persist.
 */
function saveTheme(theme) {
    try {
        window.localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
        // Ignore storage quota or private browsing errors cleanly.
    }
}

function App() {
    const [language, setLanguage] = useState(DEFAULT_LANGUAGE);
    const [theme, setTheme] = useState(loadSavedTheme);
    // Undefined while the session is checked with the server, null when signed out.
    const [currentUser, setCurrentUser] = useState(undefined);
    const [authView, setAuthView] = useState("login");
    // Null until the saved preferences of the account are read; SURVEY_CHECK_FAILED on error.
    const [surveyCompleted, setSurveyCompleted] = useState(null);
    const [surveyRetryCount, setSurveyRetryCount] = useState(0);
    const [isAdminRoute, setIsAdminRoute] = useState(() =>
        isAdminPathname(window.location.pathname)
    );
    const [isNotificationsOpen, setIsNotificationsOpen] = useState(false);
    const [notifications, setNotifications] = useState([]);
    const [unreadNotificationsCount, setUnreadNotificationsCount] = useState(0);
    const [isLoadingNotifications, setIsLoadingNotifications] = useState(false);
    const [hasNotificationsError, setHasNotificationsError] = useState(false);
    const notifWrapperRef = useRef(null);
    const [initialViewState] = useState(() => normalizeViewState(loadViewState()));
    const [activeView, setActiveView] = useState(initialViewState.activeView);
    const [selectedUserId, setSelectedUserId] = useState(initialViewState.selectedUserId);
    const [profileReturnView, setProfileReturnView] = useState(
        initialViewState.profileReturnView
    );
    const [selectedGameId, setSelectedGameId] = useState(initialViewState.selectedGameId);
    const [selectedCommunityId, setSelectedCommunityId] = useState(
        initialViewState.selectedCommunityId
    );
    const [messagePeerId, setMessagePeerId] = useState(initialViewState.messagePeerId);
    const [lfgPreselectedGameId, setLfgPreselectedGameId] = useState(
        initialViewState.lfgPreselectedGameId
    );
    const [isMobileNavigationOpen, setIsMobileNavigationOpen] = useState(false);
    const mobileNavigationButtonRef = useRef(null);
    const [isCreatePostOpen, setIsCreatePostOpen] = useState(false);
    const [isCreateCommunityOpen, setIsCreateCommunityOpen] = useState(false);
    const [joinedCommunities, setJoinedCommunities] = useState([]);
    const [communitiesReloadTick, setCommunitiesReloadTick] = useState(0);
    const [postsReloadTick, setPostsReloadTick] = useState(0);
    const [searchDraft, setSearchDraft] = useState("");
    const [searchQuery, setSearchQuery] = useState("");
    const [searchTab, setSearchTab] = useState("all");
    const [searchFilters, setSearchFilters] = useState(EMPTY_SEARCH_FILTERS);
    const [libraryGames, setLibraryGames] = useState(loadLibraryGames);
    const translate = useTranslation(language);
    const handleCloseMobileNavigation = useCallback(() => {
        setIsMobileNavigationOpen(false);
        if (isMobileNavigationOpen) {
            mobileNavigationButtonRef.current?.focus();
        }
    }, [isMobileNavigationOpen]);
    const videogameFilterOptions = useVideogameFilterOptions({
        enabled: Boolean(currentUser)
    });
    const {
        unreadPeerIds,
        hasUnreadMessages,
        markPeerUnread,
        clearPeerUnread,
        clearAllUnread
    } = useUnreadMessages({
        currentUserId: currentUser?.id ?? null,
        isMessagesView: activeView === VIEWS.MESSAGES
    });
    const {
        areMessageNotificationsEnabled,
        isSaving: isSavingMessageNotifications,
        hasSaveError: hasMessageNotificationsSaveError,
        toggleMessageNotifications
    } = useMessageNotificationsPreference(currentUser?.id ?? null);

    const handleSessionExpired = useCallback(() => {
        clearViewState();
        clearAllUnread();
        setCurrentUser(null);
        setSurveyCompleted(null);
        setAuthView("login");
        setActiveView(VIEWS.FEED);
        setSelectedGameId(null);
        setSelectedUserId(null);
        setMessagePeerId(null);
        setProfileReturnView(VIEWS.LFG);
        setLfgPreselectedGameId("");
        setSearchDraft("");
        setSearchQuery("");
        setSearchTab("all");
        setSearchFilters(EMPTY_SEARCH_FILTERS);
    }, [clearAllUnread]);

    useEffect(() => {
        function handlePopState() {
            setIsAdminRoute(isAdminPathname(window.location.pathname));
        }

        window.addEventListener("popstate", handlePopState);
        return () => window.removeEventListener("popstate", handlePopState);
    }, []);

    useEffect(() => {
        let isActive = true;
        const restoreSession = async () => {
            try {
                const user = await fetchCurrentUser();
                if (!isActive) {
                    return;
                }
                if (user) {
                    setCurrentUser(user);
                    return;
                }
                handleSessionExpired();
            } catch (error) {
                console.error("App.restoreSession", error);
                if (isActive) {
                    handleSessionExpired();
                }
            }
        };
        restoreSession();
        return () => {
            isActive = false;
        };
    }, [handleSessionExpired]);

    useEffect(() => {
        if (!currentUser) {
            return;
        }
        saveViewState({
            activeView: activeView === VIEWS.SEARCH ? VIEWS.FEED : activeView,
            selectedGameId,
            selectedUserId,
            selectedCommunityId,
            messagePeerId,
            profileReturnView,
            lfgPreselectedGameId,
        });
    }, [
        currentUser,
        activeView,
        selectedGameId,
        selectedUserId,
        selectedCommunityId,
        messagePeerId,
        profileReturnView,
        lfgPreselectedGameId,
    ]);

    useEffect(() => {
        if (!currentUser) {
            return undefined;
        }
        let isActive = true;
        const checkSurveyCompletion = async () => {
            try {
                const savedSelection = await loadWelcomeSurvey();
                if (isActive) {
                    setSurveyCompleted(savedSelection !== null);
                }
            } catch (error) {
                console.error("App.checkSurveyCompletion", error);
                if (!isActive) {
                    return;
                }
                if (error.status === UNAUTHORIZED_STATUS) {
                    handleSessionExpired();
                    return;
                }
                setSurveyCompleted(SURVEY_CHECK_FAILED);
            }
        };
        checkSurveyCompletion();
        return () => {
            isActive = false;
        };
    }, [currentUser, surveyRetryCount, handleSessionExpired]);

    function handleLoginSuccess(user) {
        setCurrentUser(user);
    }

    function handleSurveyCompleted() {
        setSurveyCompleted(true);
    }

    function handleRetrySurveyCheck() {
        setSurveyCompleted(null);
        setSurveyRetryCount((count) => count + 1);
    }

    async function handleLogout() {
        await logout();
        handleSessionExpired();
    }

    function handleSelectView(view) {
        handleCloseMobileNavigation();
        if (view === VIEWS.LFG) {
            setLfgPreselectedGameId("");
        }
        if (view === VIEWS.MESSAGES) {
            setMessagePeerId(null);
        }
        setActiveView(view);
        setSelectedGameId(null);
        setSelectedUserId(null);
    }

    function handlePostCreated() {
        setIsCreatePostOpen(false);
        handleSelectView(VIEWS.PROFILE);
        setPostsReloadTick((tick) => tick + 1);
    }

    const handleOpenUserProfile = useCallback((userId) => {
        if (typeof userId !== "string" || userId.trim() === "") {
            return;
        }
        setProfileReturnView(activeView === VIEWS.USER_PROFILE ? profileReturnView : activeView);
        setSelectedUserId(userId);
        setSelectedGameId(null);
        setActiveView(VIEWS.USER_PROFILE);
    }, [activeView, profileReturnView]);

    const handleOpenMessages = useCallback((userId) => {
        if (typeof userId !== "string" || userId.trim() === "") {
            return;
        }
        setMessagePeerId(userId);
        setSelectedGameId(null);
        setSelectedUserId(null);
        setActiveView(VIEWS.MESSAGES);
    }, []);

    function handleFindPlayersForGame(gameId) {
        setLfgPreselectedGameId(gameId || "");
        setSelectedGameId(null);
        setActiveView(VIEWS.LFG);
    }

    function handleOpenSearchResults(query, tab = "all", filters = EMPTY_SEARCH_FILTERS) {
        const trimmedQuery = query.trim();
        if (trimmedQuery.length < MIN_SEARCH_LENGTH && !hasActiveFilters(filters)) {
            return;
        }
        setSearchDraft(trimmedQuery);
        setSearchQuery(trimmedQuery);
        setSearchFilters(filters);
        setSearchTab(tab);
        setActiveView(VIEWS.SEARCH);
        setSelectedGameId(null);
        setSelectedUserId(null);
    }

    function handleSelectGame(gameId) {
        handleCloseMobileNavigation();
        setActiveView(VIEWS.EXPLORE);
        setSelectedGameId(gameId);
    }

    useEffect(() => {
        if (!isMobileNavigationOpen) {
            return undefined;
        }

        function handleNavigationKeyDown(event) {
            if (event.key === "Escape") {
                handleCloseMobileNavigation();
                return;
            }
            if (event.key !== "Tab") {
                return;
            }

            const sidebar = document.getElementById("app-sidebar");
            const focusableElements = sidebar.querySelectorAll("button:not(:disabled)");
            const firstFocusableElement = focusableElements[0];
            const lastFocusableElement = focusableElements[focusableElements.length - 1];

            if (!sidebar.contains(document.activeElement)) {
                event.preventDefault();
                firstFocusableElement?.focus();
            } else if (event.shiftKey && document.activeElement === firstFocusableElement) {
                event.preventDefault();
                lastFocusableElement?.focus();
            } else if (!event.shiftKey && document.activeElement === lastFocusableElement) {
                event.preventDefault();
                firstFocusableElement?.focus();
            }
        }

        document.addEventListener("keydown", handleNavigationKeyDown);
        return () => document.removeEventListener("keydown", handleNavigationKeyDown);
    }, [isMobileNavigationOpen, handleCloseMobileNavigation]);

    function handleToggleLibraryGame(game) {
        if (!game || typeof game.id_videogame !== "string") {
            return;
        }
        setLibraryGames((prev) => {
            const exists = prev.some((item) => item.id_videogame === game.id_videogame);
            const next = exists
                ? prev.filter((item) => item.id_videogame !== game.id_videogame)
                : [...prev, { id_videogame: game.id_videogame, name: game.name }];
            saveLibraryGames(next);
            return next;
        });
    }

    const libraryGameIds = new Set(libraryGames.map((item) => item.id_videogame));

    useEffect(() => {
        if (!currentUser?.id) {
            return undefined;
        }
        let isActive = true;
        const controller = new AbortController();

        loadProfile({ signal: controller.signal })
            .then((profile) => {
                const games = Array.isArray(profile?.videogames)
                    ? profile.videogames.filter(
                        (item) => item && typeof item.id_videogame === "string" && typeof item.name === "string"
                    )
                    : [];
                if (!isActive) {
                    return;
                }
                setLibraryGames(games);
                saveLibraryGames(games);
            })
            .catch(() => {
                // Keep cached libraryGames when offline or profile is not ready.
            });

        return () => {
            isActive = false;
            controller.abort();
        };
    }, [currentUser?.id]);

    useEffect(() => {
        if (!currentUser?.id) {
            return undefined;
        }
        let isActive = true;
        const controller = new AbortController();

        fetchCommunities({ signal: controller.signal })
            .then((list) => {
                if (!isActive) {
                    return;
                }
                setJoinedCommunities(list.filter((item) => item.is_member));
            })
            .catch(() => {});

        return () => {
            isActive = false;
            controller.abort();
        };
    }, [currentUser?.id, communitiesReloadTick]);

    useEffect(() => {
        document.documentElement.setAttribute("data-theme", theme);
        saveTheme(theme);
    }, [theme]);

    function handleToggleTheme() {
        setTheme((prev) => (prev === THEMES.DARK ? THEMES.LIGHT : THEMES.DARK));
    }

    function renderThemeToggle() {
        const isDark = theme === THEMES.DARK;
        const nextLabel = isDark ? translate("header.themeLight") : translate("header.themeDark");

        return (
            <button
                type="button"
                className="app-theme-button"
                aria-label={translate("header.themeToggle")}
                aria-pressed={isDark}
                onClick={handleToggleTheme}
            >
                {isDark ? (
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <circle cx="12" cy="12" r="4" />
                        <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
                    </svg>
                ) : (
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />
                    </svg>
                )}
                <span>{nextLabel}</span>
            </button>
        );
    }

    function renderLanguageToggle() {
        return (
            <div
                className="app-language-toggle"
                role="group"
                aria-label={translate("header.languageToggle")}
            >
                {LANGUAGE_CODES.map((languageCode) => (
                    <button
                        type="button"
                        key={languageCode}
                        className={`app-language-button${language === languageCode ? " app-language-button--active" : ""}`}
                        aria-pressed={language === languageCode}
                        onClick={() => setLanguage(languageCode)}
                    >
                        {languageCode.toUpperCase()}
                    </button>
                ))}
            </div>
        );
    }

    function renderUserBar() {
        return (
            <div className="app-user-bar">
                <button
                    type="button"
                    className="app-user-info"
                    aria-label={translate("header.profileButton")}
                    onClick={() => handleSelectView(VIEWS.PROFILE)}
                >
                    <UserAvatar
                        name={currentUser.displayName || currentUser.username}
                        photoUrl={currentUser.avatarUrl}
                        className="app-user-avatar"
                    />
                    <span className="app-user-name">@{currentUser.username}</span>
                </button>
                <button
                    type="button"
                    className="app-logout-button"
                    onClick={handleLogout}
                >
                    {translate("auth.session.logout")}
                </button>
            </div>
        );
    }

    const currentUserId = currentUser?.id ?? null;

    const loadNotifications = useCallback(async () => {
        if (!currentUserId) {
            return;
        }
        setIsLoadingNotifications(true);
        setHasNotificationsError(false);
        try {
            const data = await fetchNotifications({ limit: 30 });
            setNotifications(Array.isArray(data.notifications) ? data.notifications : []);
            setUnreadNotificationsCount(Number(data.unreadCount) || 0);
        } catch {
            setHasNotificationsError(true);
        } finally {
            setIsLoadingNotifications(false);
        }
    }, [currentUserId]);

    useEffect(() => {
        if (!currentUserId) {
            return undefined;
        }
        let isActive = true;
        const controller = new AbortController();
        fetchNotifications({ limit: 30, signal: controller.signal })
            .then((data) => {
                if (!isActive) {
                    return;
                }
                setNotifications(Array.isArray(data.notifications) ? data.notifications : []);
                setUnreadNotificationsCount(Number(data.unreadCount) || 0);
            })
            .catch(() => {});
        return () => {
            isActive = false;
            controller.abort();
        };
    }, [currentUserId]);

    useEffect(() => {
        if (!isNotificationsOpen) {
            return undefined;
        }
        function handleOutsideClick(event) {
            if (notifWrapperRef.current && !notifWrapperRef.current.contains(event.target)) {
                setIsNotificationsOpen(false);
            }
        }
        function handleEscape(event) {
            if (event.key === "Escape") {
                setIsNotificationsOpen(false);
            }
        }
        document.addEventListener("mousedown", handleOutsideClick);
        window.addEventListener("keydown", handleEscape);
        return () => {
            document.removeEventListener("mousedown", handleOutsideClick);
            window.removeEventListener("keydown", handleEscape);
        };
    }, [isNotificationsOpen]);

    async function handleMarkNotificationRead(notificationId) {
        try {
            const { notification } = await markNotificationRead(notificationId);
            setNotifications((prev) =>
                prev.map((item) => (item.id_notification === notificationId ? notification : item))
            );
            setUnreadNotificationsCount((prev) => Math.max(0, prev - 1));
        } catch {
            // Keep current state on transient failure.
        }
    }

    async function handleMarkAllNotificationsRead() {
        try {
            await markAllNotificationsRead();
            const now = new Date().toISOString();
            setNotifications((prev) => prev.map((item) => ({ ...item, read_at: item.read_at ?? now })));
            setUnreadNotificationsCount(0);
        } catch {
            // Keep current state on transient failure.
        }
    }

    function renderNotificationsButton() {
        return (
            <div className="app-notif-wrapper" ref={notifWrapperRef}>
                <button
                    type="button"
                    className="app-notif-button"
                    aria-label={translate("header.notifications")}
                    aria-expanded={isNotificationsOpen}
                    onClick={() => {
                        const nextOpen = !isNotificationsOpen;
                        setIsNotificationsOpen(nextOpen);
                        if (nextOpen) {
                            loadNotifications();
                        }
                    }}
                >
                    <svg
                        width="18"
                        height="18"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                    >
                        <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
                        <path d="M13.73 21a2 2 0 0 1-3.46 0" />
                    </svg>
                    {unreadNotificationsCount > 0 && (
                        <span className="app-notif-badge">
                            {unreadNotificationsCount > 99 ? "99+" : unreadNotificationsCount}
                        </span>
                    )}
                </button>
                <NotificationsPopover
                    isOpen={isNotificationsOpen}
                    language={language}
                    notifications={notifications}
                    unreadCount={unreadNotificationsCount}
                    isLoading={isLoadingNotifications}
                    hasError={hasNotificationsError}
                    onRetry={loadNotifications}
                    onMarkRead={handleMarkNotificationRead}
                    onMarkAllRead={handleMarkAllNotificationsRead}
                    onOpenUserProfile={handleOpenUserProfile}
                    onClose={() => setIsNotificationsOpen(false)}
                />
            </div>
        );
    }

    function renderHeaderActions() {
        return (
            <>
                {renderUserBar()}
                {renderThemeToggle()}
                {renderLanguageToggle()}
                <button
                    type="button"
                    className="app-create-post-button"
                    onClick={() => {
                        setIsMobileNavigationOpen(false);
                        setIsCreatePostOpen(true);
                    }}
                >
                    {translate("header.createPost")}
                </button>
                {renderNotificationsButton()}
            </>
        );
    }

    function renderAuthView() {
        return (
            <div className="auth-view-container">
                {authView === "login" && (
                    <LoginForm
                        translate={translate}
                        onNavigate={setAuthView}
                        onLoginSuccess={handleLoginSuccess}
                    />
                )}
                {authView === "register" && (
                    <RegisterForm
                        translate={translate}
                        onNavigate={setAuthView}
                        onLoginSuccess={handleLoginSuccess}
                    />
                )}
                {authView === "recovery" && (
                    <RecoveryForm
                        translate={translate}
                        onNavigate={setAuthView}
                    />
                )}
            </div>
        );
    }

    function renderSurveyCheckError() {
        return (
            <div className="auth-card-wrapper">
                <p className="survey-error" role="alert">{translate("survey.errors.load")}</p>
                <button type="button" className="survey-submit" onClick={handleRetrySurveyCheck}>
                    {translate("survey.actions.retry")}
                </button>
            </div>
        );
    }

    function renderGateLayout(content) {
        return (
            <div className="app" data-theme={theme}>
                <header className="app-header">
                    <p className="app-brand">
                        <span className="app-brand-name">{translate("header.title")}</span>
                    </p>

                    <div className="app-header-actions">
                        {currentUser && renderUserBar()}
                        {renderThemeToggle()}
                        {renderLanguageToggle()}
                    </div>
                </header>

                <main className="app-main">{content}</main>
            </div>
        );
    }

    function renderWorkspaceContent() {
        if (activeView === VIEWS.DISCOVER) {
            return (
                <DiscoverRecommendations
                    language={language}
                    onSelectGame={handleSelectGame}
                    onOpenUserProfile={handleOpenUserProfile}
                    onSessionExpired={handleSessionExpired}
                />
            );
        }
        if (activeView === VIEWS.COMMUNITIES) {
            return (
                <Communities
                    language={language}
                    currentUser={currentUser}
                    selectedCommunityId={selectedCommunityId}
                    onSelectCommunityId={setSelectedCommunityId}
                    onCommunitiesChanged={() => setCommunitiesReloadTick((prev) => prev + 1)}
                    isCreateModalOpen={isCreateCommunityOpen}
                    onOpenCreateModal={() => setIsCreateCommunityOpen(true)}
                    onCloseCreateModal={() => setIsCreateCommunityOpen(false)}
                    onSessionExpired={handleSessionExpired}
                />
            );
        }
        if (activeView === VIEWS.FEED) {
            return (
                <Feed
                    language={language}
                    onSessionExpired={handleSessionExpired}
                />
            );
        }
        if (activeView === VIEWS.MESSAGES) {
            return (
                <Messages
                    key={messagePeerId ?? "inbox"}
                    language={language}
                    currentUserId={currentUser.id}
                    initialPeerId={messagePeerId}
                    unreadPeerIds={unreadPeerIds}
                    onPeerUnread={markPeerUnread}
                    onPeerRead={clearPeerUnread}
                    onSessionExpired={handleSessionExpired}
                />
            );
        }
        if (activeView === VIEWS.PROFILE) {
            return (
                <ProfileForm
                    language={language}
                    currentUserId={currentUser.id}
                    postsReloadTick={postsReloadTick}
                    onOpenUserProfile={handleOpenUserProfile}
                    onOpenSettings={() => handleSelectView(VIEWS.SETTINGS)}
                    onProfileUpdated={(updatedProfile) => {
                        const games = Array.isArray(updatedProfile.videogames)
                            ? updatedProfile.videogames.filter(
                                (item) => item && typeof item.id_videogame === "string" && typeof item.name === "string"
                            )
                            : null;
                        if (games) {
                            setLibraryGames(games);
                            saveLibraryGames(games);
                        }
                        setCurrentUser((prev) => (prev
                            ? {
                                ...prev,
                                displayName: updatedProfile.visibleName,
                                avatarUrl: updatedProfile.avatarUrl,
                            }
                            : prev));
                    }}
                    onSessionExpired={handleSessionExpired}
                />
            );
        }
        if (activeView === VIEWS.USER_PROFILE && selectedUserId !== null) {
            return (
                <UserProfile
                    key={selectedUserId}
                    userId={selectedUserId}
                    language={language}
                    currentUserId={currentUser.id}
                    onBack={() => handleSelectView(profileReturnView)}
                    onOpenProfile={handleOpenUserProfile}
                    onOpenMessages={handleOpenMessages}
                    onSessionExpired={handleSessionExpired}
                />
            );
        }
        if (activeView === VIEWS.SETTINGS) {
            return (
                <Settings
                    language={language}
                    onOpenUserProfile={handleOpenUserProfile}
                    onSessionExpired={handleSessionExpired}
                    areMessageNotificationsEnabled={areMessageNotificationsEnabled}
                    isSavingMessageNotifications={isSavingMessageNotifications}
                    hasMessageNotificationsSaveError={hasMessageNotificationsSaveError}
                    onToggleMessageNotifications={toggleMessageNotifications}
                />
            );
        }
        if (activeView === VIEWS.SEARCH) {
            return (
                <SearchResults
                    language={language}
                    query={searchQuery}
                    tab={searchTab}
                    onTabChange={setSearchTab}
                    filters={searchFilters}
                    onFiltersChange={setSearchFilters}
                    onClearFilters={() => setSearchFilters(EMPTY_SEARCH_FILTERS)}
                    filterOptions={videogameFilterOptions}
                    isLoadingFilterOptions={videogameFilterOptions.isLoading}
                    filterOptionsError={videogameFilterOptions.hasError}
                    onOpenProfile={handleOpenUserProfile}
                    onSelectGame={handleSelectGame}
                    onSelectCommunity={(communityId) => {
                        setSelectedCommunityId(communityId);
                        setActiveView(VIEWS.COMMUNITIES);
                    }}
                    onSessionExpired={handleSessionExpired}
                />
            );
        }
        if (activeView === VIEWS.LFG) {
            return (
                <LfgSearch
                    language={language}
                    currentUserId={currentUser.id}
                    initialGameId={lfgPreselectedGameId}
                    onOpenUserProfile={handleOpenUserProfile}
                    onOpenMessages={handleOpenMessages}
                />
            );
        }
        if (selectedGameId) {
            return (
                <GameDetail
                    gameId={selectedGameId}
                    language={language}
                    currentUser={currentUser}
                    onBack={() => setSelectedGameId(null)}
                    isInLibrary={libraryGameIds.has(selectedGameId)}
                    onToggleLibrary={handleToggleLibraryGame}
                    onFindPlayers={handleFindPlayersForGame}
                />
            );
        }
        return (
            <ExploreGames
                language={language}
                onSelectGame={handleSelectGame}
                libraryGameIds={libraryGameIds}
                onToggleLibrary={handleToggleLibraryGame}
            />
        );
    }

    if (currentUser === undefined) {
        return renderGateLayout(null);
    }
    if (!currentUser) {
        return renderGateLayout(renderAuthView());
    }
    if (surveyCompleted === null) {
        return renderGateLayout(null);
    }
    if (surveyCompleted === SURVEY_CHECK_FAILED) {
        return renderGateLayout(renderSurveyCheckError());
    }
    if (!surveyCompleted) {
        return renderGateLayout(
            <WelcomeSurvey
                language={language}
                onCompleted={handleSurveyCompleted}
                onSessionExpired={handleSessionExpired}
            />
        );
    }

    if (isAdminRoute) {
        return (
            <div className="app" data-theme={theme}>
                <header className="app-header app-header--admin">
                    <div className="app-brand app-brand--static">
                        <span className="app-brand-avatar" aria-hidden="true">L</span>
                        <span className="app-brand-name">
                            {translate("header.title")}
                        </span>
                        <span className="app-admin-separator" aria-hidden="true">·</span>
                        <span className="app-admin-badge">
                            {translate("adminHeader.badge")}
                        </span>
                    </div>

                    <div className="app-header-actions">
                        {renderUserBar()}
                        {renderThemeToggle()}
                        {renderLanguageToggle()}
                        <a href="/" className="app-admin-back-link">
                            {translate("adminHeader.backToApp")}
                        </a>
                    </div>
                </header>

                <main className="app-workspace app-workspace--admin">
                    <ModerationPanel language={language} />
                </main>
            </div>
        );
    }

    return (
        <div className="app" data-theme={theme}>
            <header className="app-header">
                <button
                    type="button"
                    className="app-brand"
                    onClick={() => handleSelectView(VIEWS.FEED)}
                >
                    <span className="app-brand-avatar" aria-hidden="true">L</span>
                    <span className="app-brand-name">{translate("header.title")}</span>
                </button>

                <button
                    type="button"
                    className="app-mobile-navigation-button"
                    ref={mobileNavigationButtonRef}
                    aria-label={translate(
                        isMobileNavigationOpen
                            ? "sidebar.closeNavigation"
                            : "sidebar.openNavigation"
                    )}
                    aria-controls="app-sidebar"
                    aria-expanded={isMobileNavigationOpen}
                    onClick={() => setIsMobileNavigationOpen(true)}
                >
                    <svg
                        width="20"
                        height="20"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        aria-hidden="true"
                    >
                        <path d="M4 6h16M4 12h16M4 18h16" />
                    </svg>
                </button>

                <div className="app-header-search">
                    <Omnibox
                        language={language}
                        value={searchDraft}
                        onChange={setSearchDraft}
                        onSearch={handleOpenSearchResults}
                        onSelectUser={handleOpenUserProfile}
                        onSelectGame={handleSelectGame}
                        onSelectCommunity={(communityId) => {
                            setSelectedCommunityId(communityId);
                            setActiveView(VIEWS.COMMUNITIES);
                        }}
                        onOpenResults={handleOpenSearchResults}
                        filterOptions={videogameFilterOptions}
                        isLoadingFilterOptions={videogameFilterOptions.isLoading}
                        filterOptionsError={videogameFilterOptions.hasError}
                        onSessionExpired={handleSessionExpired}
                    />
                </div>

                <div className="app-header-actions">
                    {renderHeaderActions()}
                </div>
            </header>

            <div className="app-body">
                {isMobileNavigationOpen && (
                    <button
                        type="button"
                        className="app-sidebar-backdrop"
                        aria-label={translate("sidebar.closeNavigation")}
                        onClick={handleCloseMobileNavigation}
                    />
                )}
                <aside
                    id="app-sidebar"
                    className={`app-sidebar${isMobileNavigationOpen ? " app-sidebar--open" : ""}`}
                    role={isMobileNavigationOpen ? "dialog" : undefined}
                    aria-modal={isMobileNavigationOpen ? "true" : undefined}
                    aria-label={translate("sidebar.navigationLabel")}
                >
                    <div className="app-sidebar-tools">
                        {isMobileNavigationOpen && (
                            <button
                                type="button"
                                className="app-sidebar-close"
                                autoFocus
                                aria-label={translate("sidebar.closeNavigation")}
                                onClick={handleCloseMobileNavigation}
                            >
                                <svg
                                    width="20"
                                    height="20"
                                    viewBox="0 0 24 24"
                                    fill="none"
                                    stroke="currentColor"
                                    strokeWidth="2"
                                    strokeLinecap="round"
                                    aria-hidden="true"
                                >
                                    <path d="m18 6-12 12M6 6l12 12" />
                                </svg>
                            </button>
                        )}
                        <div className="app-sidebar-actions">
                            {renderHeaderActions()}
                        </div>
                    </div>
                    <nav className="app-sidebar-section" aria-label={translate("header.nav.navigation")}>
                        <p className="app-sidebar-heading">
                            {translate("sidebar.exploreSection")}
                        </p>
                        {EXPLORE_NAV_ITEMS.map((item) => {
                            const isEnabled = item.view !== null;
                            const isActive = isEnabled && !item.action && activeView === item.view;
                            const isUnread = item.view === VIEWS.MESSAGES
                                && hasUnreadMessages
                                && areMessageNotificationsEnabled;
                            return (
                                <button
                                    key={item.key}
                                    type="button"
                                    disabled={!isEnabled}
                                    title={!isEnabled ? translate("common.comingSoon") : undefined}
                                    aria-current={isActive ? "page" : undefined}
                                    className={`app-sidebar-item${isActive ? " app-sidebar-item--active" : ""}${!isEnabled ? " app-sidebar-item--disabled" : ""}`}
                                    onClick={isEnabled ? () => {
                                        if (item.action === "create") {
                                            setIsCreateCommunityOpen(true);
                                        }
                                        handleSelectView(item.view);
                                    } : undefined}
                                >
                                    <span
                                        className={`app-sidebar-dot${isActive ? " app-sidebar-dot--active" : ""}`}
                                        aria-hidden="true"
                                    />
                                    <span className="app-sidebar-label">
                                        {translate(`sidebar.items.${item.key}`)}
                                    </span>
                                    {isUnread && (
                                        <span className="app-sidebar-unread-dot" aria-hidden="true" />
                                    )}
                                    {isUnread && (
                                        <span className="app-sr-only">
                                            {translate("sidebar.unreadMessages")}
                                        </span>
                                    )}
                                </button>
                            );
                        })}
                    </nav>

                    <div className="app-sidebar-divider" aria-hidden="true" />

                    <div className="app-sidebar-section">
                        <p className="app-sidebar-heading">
                            {translate("sidebar.communitiesSection")}
                        </p>
                        {joinedCommunities.length === 0 ? (
                            <p className="app-sidebar-empty">
                                {translate("sidebar.communitiesEmpty")}
                            </p>
                        ) : (
                            joinedCommunities.map((community) => {
                                const isCommunityActive = activeView === VIEWS.COMMUNITIES
                                    && selectedCommunityId === community.id_community;
                                return (
                                    <button
                                        key={community.id_community}
                                        type="button"
                                        className={`app-sidebar-item${isCommunityActive ? " app-sidebar-item--active" : ""}`}
                                        onClick={() => {
                                            setSelectedCommunityId(community.id_community);
                                            handleSelectView(VIEWS.COMMUNITIES);
                                        }}
                                    >
                                        <span className="app-sidebar-dot app-sidebar-dot--community" aria-hidden="true" />
                                        <span className="app-sidebar-label">{community.name}</span>
                                    </button>
                                );
                            })
                        )}
                    </div>

                    <div className="app-sidebar-divider" aria-hidden="true" />

                    <div className="app-sidebar-section">
                        <p className="app-sidebar-heading">
                            {translate("sidebar.yourGamesSection")}
                        </p>
                        {libraryGames.length === 0 ? (
                            <p className="app-sidebar-empty">
                                {translate("sidebar.yourGamesEmpty")}
                            </p>
                        ) : (
                            <div className="app-sidebar-games">
                                {libraryGames.map((game) => (
                                    <button
                                        key={game.id_videogame}
                                        type="button"
                                        className="app-game-pill"
                                        onClick={() => handleSelectGame(game.id_videogame)}
                                    >
                                        <span className="app-game-pill-dot" aria-hidden="true" />
                                        <span className="app-game-pill-text">{game.name}</span>
                                    </button>
                                ))}
                            </div>
                        )}
                    </div>
                </aside>

                <main className="app-workspace">
                    {renderWorkspaceContent()}
                </main>
            </div>

            <CreatePostModal
                isOpen={isCreatePostOpen}
                language={language}
                user={currentUser}
                onClose={() => setIsCreatePostOpen(false)}
                onCreated={handlePostCreated}
            />
        </div>
    );
}

export default App;
