import ToggleSwitch from "./ToggleSwitch/ToggleSwitch.jsx";
import "./MessageNotificationsSection.css";

/**
 * Settings card that enables or disables message notifications for the account.
 *
 * @param {Object} props - The component props.
 * @param {boolean} props.areMessageNotificationsEnabled - Whether the alerts are enabled.
 * @param {boolean} props.isSaving - Whether the preference is being stored.
 * @param {boolean} props.hasSaveError - Whether the last save attempt failed.
 * @param {() => void} props.onToggle - Requests the opposite preference.
 * @param {(key: string, values?: Object|null) => string} props.translate - Translation function.
 * @returns {JSX.Element} The rendered notifications card.
 */
function MessageNotificationsSection({
    areMessageNotificationsEnabled,
    isSaving,
    hasSaveError,
    onToggle,
    translate
}) {
    const statusKey = areMessageNotificationsEnabled
        ? "settings.messageNotifications.enabled"
        : "settings.messageNotifications.disabled";

    return (
        <section className="message-notifications" aria-labelledby="message-notifications-title">
            <h2 id="message-notifications-title" className="message-notifications-title">
                {translate("settings.messageNotifications.title")}
            </h2>
            <div className="message-notifications-card">
                <p className="message-notifications-description">
                    {translate("settings.messageNotifications.description")}
                </p>
                <ToggleSwitch
                    isChecked={areMessageNotificationsEnabled}
                    onChange={onToggle}
                    label={translate("settings.messageNotifications.label")}
                    isDisabled={isSaving}
                />
                <p className="message-notifications-status" role="status" aria-live="polite">
                    {translate(statusKey)}
                </p>
                {hasSaveError && (
                    <p className="message-notifications-error" role="alert">
                        {translate("settings.messageNotifications.saveError")}
                    </p>
                )}
            </div>
        </section>
    );
}

export default MessageNotificationsSection;
