import { useTranslation } from "../../hooks/useTranslation.js";
import UserAvatar from "../UserAvatar/UserAvatar.jsx";
import "./NotificationsPopover.css";

const TYPE_MESSAGE_KEY = {
    NEW_FOLLOWER: "notifications.types.newFollower",
    NEW_COMMENT: "notifications.types.newComment",
    NEW_REACTION: "notifications.types.newReaction",
    MENTION: "notifications.types.mention",
    REMOVAL_SCHEDULED: "notifications.types.removalScheduled",
};

function formatNotificationDate(value, language) {
    if (!value) {
        return "";
    }
    const parsed = new Date(value);
    if (Number.isNaN(parsed.getTime())) {
        return "";
    }
    return new Intl.DateTimeFormat(language === "en" ? "en-US" : "es-ES", {
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
    }).format(parsed);
}

/**
 * Dropdown panel listing follower, comment, reaction, and mention notifications
 * (RF-115, RF-116, CU-37, CU-38).
 *
 * @param {Object} props - Component props.
 * @returns {JSX.Element|null} Rendered popover when open.
 */
function NotificationsPopover({
    isOpen,
    language,
    notifications,
    unreadCount,
    isLoading,
    hasError,
    onRetry,
    onMarkRead,
    onMarkAllRead,
    onOpenUserProfile,
    onClose,
}) {
    const translate = useTranslation(language);

    if (!isOpen) {
        return null;
    }

    return (
        <div
            className="notifications-popover"
            role="dialog"
            aria-label={translate("notifications.title")}
        >
            <header className="notifications-popover-header">
                <h2 className="notifications-popover-title">{translate("notifications.title")}</h2>
                {unreadCount > 0 && (
                    <button
                        type="button"
                        className="notifications-mark-all"
                        onClick={onMarkAllRead}
                    >
                        {translate("notifications.markAllRead")}
                    </button>
                )}
            </header>

            {isLoading ? (
                <p className="notifications-state">{translate("notifications.loading")}</p>
            ) : hasError ? (
                <div className="notifications-error" role="alert">
                    <p>{translate("notifications.loadError")}</p>
                    <button
                        type="button"
                        className="notifications-retry"
                        onClick={onRetry}
                    >
                        {translate("notifications.retry")}
                    </button>
                </div>
            ) : notifications.length === 0 ? (
                <p className="notifications-state">{translate("notifications.empty")}</p>
            ) : (
                <ul className="notifications-list">
                    {notifications.map((item) => {
                        const actorName = item.actor?.display_name || item.actor?.username || "?";
                        const messageKey = TYPE_MESSAGE_KEY[item.type] || "notifications.types.mention";
                        const isUnread = !item.read_at;
                        return (
                            <li
                                key={item.id_notification}
                                className={`notifications-item${isUnread ? " is-unread" : ""}`}
                            >
                                <button
                                    type="button"
                                    className="notifications-item-btn"
                                    onClick={() => {
                                        if (isUnread) {
                                            onMarkRead(item.id_notification);
                                        }
                                        if (item.actor?.id_user && onOpenUserProfile) {
                                            onOpenUserProfile(item.actor.id_user);
                                            onClose();
                                        }
                                    }}
                                >
                                    <UserAvatar
                                        name={actorName}
                                        photoUrl={item.actor?.avatar_url}
                                        className="notifications-avatar"
                                    />
                                    <div className="notifications-item-body">
                                        <p className="notifications-item-text">
                                            {translate(messageKey, { actor: actorName })}
                                        </p>
                                        <span className="notifications-item-time">
                                            {formatNotificationDate(item.created_at, language)}
                                        </span>
                                    </div>
                                    {isUnread && (
                                        <span
                                            className="notifications-unread-dot"
                                            aria-label={translate("notifications.unread")}
                                        />
                                    )}
                                </button>
                            </li>
                        );
                    })}
                </ul>
            )}
        </div>
    );
}

export default NotificationsPopover;
