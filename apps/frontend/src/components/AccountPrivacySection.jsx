import { useEffect, useState } from "react";
import {
    fetchBlockedUsers,
    fetchFollowRequests,
    fetchPrivacy,
    getProfileInitials,
    resolveFollowRequest,
    unblockUser,
    updatePrivacy
} from "../services/followService.js";
import "./AccountPrivacySection.css";

const UNAUTHORIZED_STATUS = 401;
const PAGE_SIZE = 50;
const PRIVACY_NOTICE_PANEL_ID = "privacy-data-notice-panel";

const PUBLIC_CONSEQUENCE_KEYS = [
    "privacy.consequences.publicProfile",
    "privacy.consequences.publicFollows",
    "privacy.consequences.publicMessages"
];

const PRIVATE_CONSEQUENCE_KEYS = [
    "privacy.consequences.privateProfile",
    "privacy.consequences.privateFollows",
    "privacy.consequences.privateMessages"
];

const NOTICE_ITEM_KEYS = [
    "dataCollected",
    "purpose",
    "sessionCookies",
    "messagesAndBlocks"
];

/**
 * Renders a user avatar photo with an automatic initials fallback.
 *
 * @param {Object} props - Component props.
 * @param {Object} props.user - User object with profile_photo_url, display_name, and username.
 * @returns {JSX.Element} Avatar image or initials fallback.
 */
function AccountAvatar({ user }) {
    const [failedPhotoUrl, setFailedPhotoUrl] = useState(null);
    const displayName = user.display_name || user.username;
    const photoUrl = typeof user.profile_photo_url === "string"
        ? user.profile_photo_url.trim()
        : "";
    const showImage = photoUrl !== "" && failedPhotoUrl !== photoUrl;

    return (
        <span className="privacy-account-avatar" aria-hidden="true">
            {showImage ? (
                <img
                    src={photoUrl}
                    alt=""
                    className="privacy-account-avatar-img"
                    onError={() => setFailedPhotoUrl(photoUrl)}
                />
            ) : (
                getProfileInitials(displayName)
            )}
        </span>
    );
}

/**
 * Renders the account visibility mode, status badge, consequences list, and toggle button.
 *
 * @param {Object} props - Component props.
 * @param {boolean} props.isPrivate - Whether the account is currently private.
 * @param {boolean} props.isUpdating - Whether a privacy update is in progress.
 * @param {() => void} props.onToggle - Toggles the account privacy mode.
 * @param {(key: string, values?: Object|null) => string} props.translate - Translation function.
 * @returns {JSX.Element} Account visibility settings card.
 */
function PrivacyModeSection({ isPrivate, isUpdating, onToggle, translate }) {
    const consequenceKeys = isPrivate ? PRIVATE_CONSEQUENCE_KEYS : PUBLIC_CONSEQUENCE_KEYS;
    const badgeClass = isPrivate
        ? "privacy-status-badge privacy-status-badge--private"
        : "privacy-status-badge privacy-status-badge--public";

    return (
        <section className="privacy-settings-section">
            <div className="privacy-account-header">
                <h3>{translate("privacy.accountTitle")}</h3>
                <span className={badgeClass}>
                    {translate(isPrivate ? "privacy.statusPrivate" : "privacy.statusPublic")}
                </span>
            </div>
            <p>
                {translate(isPrivate
                    ? "privacy.privateDescription"
                    : "privacy.publicDescription")}
            </p>
            <ul
                className="privacy-consequences-list"
                aria-label={translate("privacy.consequences.listLabel")}
            >
                {consequenceKeys.map((key) => (
                    <li key={key}>{translate(key)}</li>
                ))}
            </ul>
            <button
                type="button"
                className="privacy-action"
                disabled={isUpdating}
                onClick={onToggle}
            >
                {translate(isPrivate ? "privacy.makePublic" : "privacy.makePrivate")}
            </button>
        </section>
    );
}

/**
 * Renders the collapsible privacy notice and data handling summary (NFR-PRI-002).
 *
 * @param {Object} props - Component props.
 * @param {(key: string, values?: Object|null) => string} props.translate - Translation function.
 * @returns {JSX.Element} Collapsible privacy notice section.
 */
function PrivacyNoticeSection({ translate }) {
    const [isOpen, setIsOpen] = useState(false);

    return (
        <section
            className="privacy-settings-section"
            aria-labelledby="privacy-notice-title"
        >
            <div className="privacy-account-header">
                <h3 id="privacy-notice-title">{translate("privacy.notice.title")}</h3>
                <button
                    type="button"
                    className="privacy-action privacy-action--secondary privacy-notice-toggle"
                    aria-expanded={isOpen}
                    aria-controls={PRIVACY_NOTICE_PANEL_ID}
                    onClick={() => setIsOpen((previous) => !previous)}
                >
                    {translate(isOpen ? "privacy.notice.hide" : "privacy.notice.show")}
                </button>
            </div>
            <p>{translate("privacy.notice.summary")}</p>
            <div
                id={PRIVACY_NOTICE_PANEL_ID}
                className="privacy-notice-panel"
                hidden={!isOpen}
            >
                <dl className="privacy-notice-list">
                    {NOTICE_ITEM_KEYS.map((itemKey) => (
                        <div className="privacy-notice-item" key={itemKey}>
                            <dt>{translate(`privacy.notice.items.${itemKey}.label`)}</dt>
                            <dd>{translate(`privacy.notice.items.${itemKey}.detail`)}</dd>
                        </div>
                    ))}
                </dl>
            </div>
        </section>
    );
}

/**
 * Renders privacy controls, incoming follow requests, blocked accounts, and the privacy notice.
 *
 * @param {Object} props - Component props.
 * @param {(key: string, values?: Object|null) => string} props.translate - Translation function.
 * @param {() => void} props.onSessionExpired - Handles an expired session.
 * @param {(userId: string) => void} props.onOpenUserProfile - Opens an account profile.
 * @param {() => void} props.onRequestAccepted - Updates the local follower count.
 * @returns {JSX.Element} Privacy and social-account settings.
 */
function AccountPrivacySection({
    translate,
    onSessionExpired,
    onOpenUserProfile,
    onRequestAccepted
}) {
    const [isPrivate, setIsPrivate] = useState(false);
    const [requests, setRequests] = useState([]);
    const [blockedUsers, setBlockedUsers] = useState([]);
    const [requestTotal, setRequestTotal] = useState(0);
    const [blockedTotal, setBlockedTotal] = useState(0);
    const [confirmUnblockId, setConfirmUnblockId] = useState(null);
    const [isLoadingMore, setIsLoadingMore] = useState(false);
    const [isLoading, setIsLoading] = useState(true);
    const [isUpdating, setIsUpdating] = useState(false);
    const [statusKey, setStatusKey] = useState(null);
    const [errorKey, setErrorKey] = useState(null);

    useEffect(() => {
        let isActive = true;
        const controller = new AbortController();
        const loadSettings = async () => {
            try {
                const [privacy, requestData, blockData] = await Promise.all([
                    fetchPrivacy({ signal: controller.signal }),
                    fetchFollowRequests({ limit: PAGE_SIZE, signal: controller.signal }),
                    fetchBlockedUsers({ limit: PAGE_SIZE, signal: controller.signal })
                ]);
                if (isActive) {
                    setIsPrivate(privacy.isPrivate);
                    setRequests(requestData.users || []);
                    setRequestTotal(requestData.total || 0);
                    setBlockedUsers(blockData.users || []);
                    setBlockedTotal(blockData.total || 0);
                    setIsLoading(false);
                }
            } catch (error) {
                if (!isActive || error.name === "AbortError") {
                    return;
                }
                if (error.status === UNAUTHORIZED_STATUS) {
                    onSessionExpired();
                    return;
                }
                setErrorKey("privacy.errors.load");
                setIsLoading(false);
            }
        };
        loadSettings();
        return () => {
            isActive = false;
            controller.abort();
        };
    }, [onSessionExpired]);

    async function handlePrivacyToggle() {
        setIsUpdating(true);
        setErrorKey(null);
        setStatusKey(null);
        try {
            const saved = await updatePrivacy(!isPrivate);
            setIsPrivate(saved.isPrivate);
            setStatusKey(saved.isPrivate ? "privacy.savedPrivate" : "privacy.savedPublic");
        } catch (error) {
            handleError(error);
        } finally {
            setIsUpdating(false);
        }
    }

    async function handleRequest(requesterId, action) {
        setIsUpdating(true);
        setErrorKey(null);
        setStatusKey(null);
        try {
            await resolveFollowRequest(requesterId, action);
            setRequests((previous) => previous.filter((user) => user.id_user !== requesterId));
            setRequestTotal((previous) => Math.max(0, previous - 1));
            if (action === "accept") {
                onRequestAccepted();
                setStatusKey("privacy.requestAccepted");
            } else {
                setStatusKey("privacy.requestRejected");
            }
        } catch (error) {
            handleError(error);
        } finally {
            setIsUpdating(false);
        }
    }

    async function handleUnblock(userId) {
        setIsUpdating(true);
        setErrorKey(null);
        setStatusKey(null);
        try {
            await unblockUser(userId);
            setBlockedUsers((previous) => previous.filter((user) => user.id_user !== userId));
            setBlockedTotal((previous) => Math.max(0, previous - 1));
            setConfirmUnblockId(null);
            setStatusKey("privacy.userUnblocked");
        } catch (error) {
            handleError(error);
        } finally {
            setIsUpdating(false);
        }
    }

    function handleError(error) {
        if (error.status === UNAUTHORIZED_STATUS) {
            onSessionExpired();
            return;
        }
        setErrorKey("privacy.errors.action");
    }

    async function loadMore(listType) {
        setIsLoadingMore(true);
        setErrorKey(null);
        try {
            const data = listType === "requests"
                ? await fetchFollowRequests({
                    limit: PAGE_SIZE,
                    offset: requests.length
                })
                : await fetchBlockedUsers({
                    limit: PAGE_SIZE,
                    offset: blockedUsers.length
                });
            if (listType === "requests") {
                setRequests((previous) => [...previous, ...(data.users || [])]);
            } else {
                setBlockedUsers((previous) => [...previous, ...(data.users || [])]);
            }
        } catch (error) {
            handleError(error);
        } finally {
            setIsLoadingMore(false);
        }
    }

    if (isLoading) {
        return <p className="privacy-state">{translate("privacy.loading")}</p>;
    }

    return (
        <section className="privacy-settings" aria-labelledby="privacy-settings-title">
            <h2 id="privacy-settings-title" className="privacy-settings-title">
                {translate("privacy.title")}
            </h2>
            <p
                className="privacy-status"
                role="status"
                aria-live="polite"
                hidden={statusKey === null}
            >
                {statusKey !== null ? translate(statusKey) : ""}
            </p>
            {errorKey !== null && (
                <p className="privacy-error" role="alert">{translate(errorKey)}</p>
            )}
            <PrivacyModeSection
                isPrivate={isPrivate}
                isUpdating={isUpdating}
                onToggle={handlePrivacyToggle}
                translate={translate}
            />

            <section className="privacy-settings-section">
                <h3>{translate("privacy.requestsTitle", { count: requestTotal })}</h3>
                {requests.length === 0 ? (
                    <p>{translate("privacy.noRequests")}</p>
                ) : (
                    <div className="privacy-account-list">
                        {requests.map((user) => (
                            <div className="privacy-account-row" key={user.id_user}>
                                <button
                                    type="button"
                                    className="privacy-account-identity"
                                    onClick={() => onOpenUserProfile(user.id_user)}
                                >
                                    <AccountAvatar user={user} />
                                    <span>
                                        <strong>{user.display_name || user.username}</strong>
                                        <small>@{user.username}</small>
                                    </span>
                                </button>
                                <div className="privacy-account-actions">
                                    <button
                                        type="button"
                                        className="privacy-action"
                                        disabled={isUpdating}
                                        onClick={() => handleRequest(user.id_user, "accept")}
                                    >
                                        {translate("privacy.accept")}
                                    </button>
                                    <button
                                        type="button"
                                        className="privacy-action privacy-action--secondary"
                                        disabled={isUpdating}
                                        onClick={() => handleRequest(user.id_user, "reject")}
                                    >
                                        {translate("privacy.reject")}
                                    </button>
                                </div>
                            </div>
                        ))}
                    </div>
                )}
                {requests.length < requestTotal && (
                    <button
                        type="button"
                        className="privacy-action privacy-action--secondary"
                        disabled={isUpdating || isLoadingMore}
                        onClick={() => loadMore("requests")}
                    >
                        {translate("privacy.loadMore")}
                    </button>
                )}
            </section>

            <section className="privacy-settings-section">
                <h3>{translate("privacy.blockedTitleWithCount", { count: blockedTotal })}</h3>
                {blockedUsers.length === 0 ? (
                    <p>{translate("privacy.noBlockedUsers")}</p>
                ) : (
                    <div className="privacy-account-list">
                        {blockedUsers.map((user) => (
                            <div className="privacy-account-row" key={user.id_user}>
                                <div className="privacy-account-identity">
                                    <AccountAvatar user={user} />
                                    <span>
                                        <strong>{user.display_name || user.username}</strong>
                                        <small>@{user.username}</small>
                                    </span>
                                </div>
                                <button
                                    type="button"
                                    className="privacy-action privacy-action--secondary"
                                    disabled={isUpdating}
                                    onClick={() => setConfirmUnblockId(user.id_user)}
                                >
                                    {translate("privacy.unblock")}
                                </button>
                                {confirmUnblockId === user.id_user && (
                                    <div className="privacy-unblock-confirm">
                                        <span>{translate("privacy.confirmUnblock", {
                                            name: user.display_name || user.username
                                        })}</span>
                                        <button
                                            type="button"
                                            className="privacy-action"
                                            disabled={isUpdating}
                                            onClick={() => handleUnblock(user.id_user)}
                                        >
                                            {translate("privacy.unblock")}
                                        </button>
                                        <button
                                            type="button"
                                            className="privacy-action privacy-action--secondary"
                                            disabled={isUpdating}
                                            onClick={() => setConfirmUnblockId(null)}
                                        >
                                            {translate("follows.confirmCancel")}
                                        </button>
                                    </div>
                                )}
                            </div>
                        ))}
                    </div>
                )}
                {blockedUsers.length < blockedTotal && (
                    <button
                        type="button"
                        className="privacy-action privacy-action--secondary"
                        disabled={isUpdating || isLoadingMore}
                        onClick={() => loadMore("blocks")}
                    >
                        {translate("privacy.loadMore")}
                    </button>
                )}
            </section>

            <PrivacyNoticeSection translate={translate} />
        </section>
    );
}

export default AccountPrivacySection;
