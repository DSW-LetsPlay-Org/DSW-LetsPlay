import { useTranslation } from "../hooks/useTranslation.js";
import AccountPrivacySection from "../components/AccountPrivacySection.jsx";
import GamerPreferencesSection from "../components/GamerPreferencesSection.jsx";
import MessageNotificationsSection from "../components/MessageNotificationsSection.jsx";
import ReceivedReportsSection from "../components/ReceivedReports/ReceivedReportsSection.jsx";
// The preferences card reuses the profile card and button styles.
import "../ProfileForm.css";
import "./Settings.css";

/**
 * Settings and preferences view: account privacy on the left column and gaming
 * preferences plus message notifications on the right column, following the Figma "Split" layout.
 *
 * @param {Object} props - The component props.
 * @param {string} props.language - The current application language code.
 * @param {(userId: string) => void} props.onOpenUserProfile - Opens another account's profile.
 * @param {() => void} props.onSessionExpired - Called when the server reports that the session has expired.
 * @param {boolean} props.areMessageNotificationsEnabled - Whether message alerts are enabled.
 * @param {boolean} props.isSavingMessageNotifications - Whether the preference is being stored.
 * @param {boolean} props.hasMessageNotificationsSaveError - Whether the last save attempt failed.
 * @param {() => void} props.onToggleMessageNotifications - Requests the opposite preference.
 * @returns {JSX.Element} The rendered settings view.
 */
function Settings({
    language,
    onOpenUserProfile,
    onSessionExpired,
    areMessageNotificationsEnabled,
    isSavingMessageNotifications,
    hasMessageNotificationsSaveError,
    onToggleMessageNotifications
}) {
    const translate = useTranslation(language);

    return (
        <div className="settings">
            <h1 className="settings-title">{translate("settings.title")}</h1>
            <div className="settings-grid">
                <div className="settings-column">
                    <AccountPrivacySection
                        translate={translate}
                        onSessionExpired={onSessionExpired}
                        onOpenUserProfile={onOpenUserProfile}
                    />
                    <ReceivedReportsSection
                        language={language}
                        translate={translate}
                        onSessionExpired={onSessionExpired}
                    />
                </div>
                <div className="settings-column">
                    <GamerPreferencesSection
                        language={language}
                        onSessionExpired={onSessionExpired}
                    />
                    <MessageNotificationsSection
                        areMessageNotificationsEnabled={areMessageNotificationsEnabled}
                        isSaving={isSavingMessageNotifications}
                        hasSaveError={hasMessageNotificationsSaveError}
                        onToggle={onToggleMessageNotifications}
                        translate={translate}
                    />
                </div>
            </div>
        </div>
    );
}

export default Settings;
