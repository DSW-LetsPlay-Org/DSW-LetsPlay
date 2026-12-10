import { useEffect, useState } from "react";
import {
    fetchModerationUsers,
    suspendModerationUser,
    unsuspendModerationUser,
    updateModerationUserRole,
} from "../../services/reportService.js";

const SUSPENSION_DURATIONS = [1, 3, 7, 30];

/**
 * Moderation tab for managing platform moderator roles and temporary user sanctions
 * directly from the web UI without editing environment variables.
 *
 * @param {Object} props - Component props.
 * @param {(key: string, params?: Object) => string} props.translate - Translation helper.
 * @returns {JSX.Element} Rendered user & role management view.
 */
function ModerationUsers({ translate }) {
    const [query, setQuery] = useState("");
    const [users, setUsers] = useState([]);
    const [isLoading, setIsLoading] = useState(true);
    const [busyUserId, setBusyUserId] = useState("");
    const [feedback, setFeedback] = useState({ type: "", message: "" });
    const [selectedDaysByUser, setSelectedDaysByUser] = useState({});

    useEffect(() => {
        const controller = new AbortController();

        fetchModerationUsers(query, { signal: controller.signal })
            .then((rows) => {
                setUsers(rows);
                setIsLoading(false);
            })
            .catch((error) => {
                if (error.name === "AbortError") {
                    return;
                }
                setFeedback({
                    type: "error",
                    message: error.message || translate("moderation.users.loadError"),
                });
                setIsLoading(false);
            });

        return () => controller.abort();
    }, [query, translate]);

    async function handleRoleChange(userId, nextRole) {
        setBusyUserId(userId);
        setFeedback({ type: "", message: "" });
        try {
            const updated = await updateModerationUserRole(userId, nextRole);
            setUsers((prev) => prev.map((item) => (item.id_user === userId ? updated : item)));
            setFeedback({
                type: "success",
                message: translate("moderation.users.roleUpdated"),
            });
        } catch (error) {
            setFeedback({
                type: "error",
                message: error.message || translate("moderation.detail.actionError"),
            });
        } finally {
            setBusyUserId("");
        }
    }

    async function handleSuspend(userId) {
        const durationDays = Number(selectedDaysByUser[userId] || 3);
        setBusyUserId(userId);
        setFeedback({ type: "", message: "" });
        try {
            const updated = await suspendModerationUser(userId, { durationDays });
            setUsers((prev) => prev.map((item) => (item.id_user === userId ? updated : item)));
            setFeedback({
                type: "success",
                message: translate("moderation.users.suspendedSuccess", { days: durationDays }),
            });
        } catch (error) {
            setFeedback({
                type: "error",
                message: error.message || translate("moderation.detail.actionError"),
            });
        } finally {
            setBusyUserId("");
        }
    }

    async function handleUnsuspend(userId) {
        setBusyUserId(userId);
        setFeedback({ type: "", message: "" });
        try {
            const updated = await unsuspendModerationUser(userId);
            setUsers((prev) => prev.map((item) => (item.id_user === userId ? updated : item)));
            setFeedback({
                type: "success",
                message: translate("moderation.users.unsuspendedSuccess"),
            });
        } catch (error) {
            setFeedback({
                type: "error",
                message: error.message || translate("moderation.detail.actionError"),
            });
        } finally {
            setBusyUserId("");
        }
    }

    return (
        <div className="mod-card">
            <div className="mod-card-head-row">
                <h2 className="mod-card-title">{translate("moderation.users.title")}</h2>
                <input
                    type="search"
                    className="mod-type-filter"
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    placeholder={translate("moderation.users.searchPlaceholder")}
                    aria-label={translate("moderation.users.searchPlaceholder")}
                />
            </div>

            {feedback.message && (
                <p
                    className={`mod-feedback mod-feedback--${feedback.type || "success"}`}
                    role={feedback.type === "error" ? "alert" : "status"}
                >
                    {feedback.message}
                </p>
            )}

            {isLoading ? (
                <p className="mod-empty">{translate("moderation.users.loading")}</p>
            ) : users.length === 0 ? (
                <p className="mod-empty">{translate("moderation.users.empty")}</p>
            ) : (
                <ul className="mod-list">
                    {users.map((user) => {
                        const isBusy = busyUserId === user.id_user;
                        const isSuspended = user.account_status === "SUSPENDED";
                        const isMod = user.role === "MODERATOR" || user.role === "ADMIN";
                        return (
                            <li key={user.id_user} className="mod-list-item">
                                <div className="mod-list-meta">
                                    <strong>@{user.username}</strong>
                                    {user.display_name ? ` · ${user.display_name}` : ""}
                                    <span> · {user.role}</span>
                                    {isSuspended && user.suspended_until && (
                                        <span>
                                            {" · "}
                                            {translate("moderation.users.suspendedUntil", {
                                                date: new Date(user.suspended_until).toLocaleDateString(),
                                            })}
                                        </span>
                                    )}
                                </div>
                                <div className="mod-actions-row">
                                    {user.role !== "ADMIN" && (
                                        <button
                                            type="button"
                                            className="mod-btn mod-btn--outline"
                                            disabled={isBusy}
                                            onClick={() => handleRoleChange(user.id_user, isMod ? "USER" : "MODERATOR")}
                                        >
                                            {isMod
                                                ? translate("moderation.users.revokeModerator")
                                                : translate("moderation.users.grantModerator")}
                                        </button>
                                    )}
                                    {isSuspended ? (
                                        <button
                                            type="button"
                                            className="mod-btn mod-btn--primary"
                                            disabled={isBusy}
                                            onClick={() => handleUnsuspend(user.id_user)}
                                        >
                                            {translate("moderation.users.unsuspend")}
                                        </button>
                                    ) : (
                                        <>
                                            <select
                                                className="mod-type-filter"
                                                value={selectedDaysByUser[user.id_user] || 3}
                                                disabled={isBusy}
                                                aria-label={translate("moderation.users.durationLabel")}
                                                onChange={(event) => setSelectedDaysByUser((prev) => ({
                                                    ...prev,
                                                    [user.id_user]: Number(event.target.value),
                                                }))}
                                            >
                                                {SUSPENSION_DURATIONS.map((days) => (
                                                    <option key={days} value={days}>
                                                        {translate("moderation.users.daysOption", { days })}
                                                    </option>
                                                ))}
                                            </select>
                                            <button
                                                type="button"
                                                className="mod-btn mod-btn--danger"
                                                disabled={isBusy}
                                                onClick={() => handleSuspend(user.id_user)}
                                            >
                                                {translate("moderation.users.suspend")}
                                            </button>
                                        </>
                                    )}
                                </div>
                            </li>
                        );
                    })}
                </ul>
            )}
        </div>
    );
}

export default ModerationUsers;
