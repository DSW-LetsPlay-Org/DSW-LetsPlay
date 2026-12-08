import { useState } from "react";
import { useTranslation } from "../hooks/useTranslation.js";
import { loadWelcomeSurvey } from "../services/welcomeSurveyService.js";
import WelcomeSurvey from "../WelcomeSurvey.jsx";

const UNAUTHORIZED_STATUS = 401;

/**
 * Settings section that shows the gaming preferences of the account and opens the
 * survey form in edit mode, pre-filled with the saved answers.
 *
 * @param {Object} props - The component props.
 * @param {string} props.language - The current application language code.
 * @param {() => void} [props.onSessionExpired] - Called when the server reports that the session has expired.
 * @returns {JSX.Element} The rendered preferences section.
 */
function GamerPreferencesSection({ language, onSessionExpired }) {
    const translate = useTranslation(language);
    const [status, setStatus] = useState("idle");
    const [savedSelection, setSavedSelection] = useState(null);

    const handleOpenEditor = async () => {
        setStatus("loading");
        try {
            const selection = await loadWelcomeSurvey();
            setSavedSelection(selection);
            setStatus("editing");
        } catch (error) {
            console.error("GamerPreferencesSection.handleOpenEditor", error);
            if (error.status === UNAUTHORIZED_STATUS) {
                onSessionExpired?.();
                return;
            }
            setStatus("error");
        }
    };

    const handleCloseEditor = () => {
        setSavedSelection(null);
        setStatus("idle");
    };

    return (
        <section className="gamer-preferences" aria-labelledby="gamer-preferences-title">
            <h2 id="gamer-preferences-title" className="gamer-preferences-title">
                {translate("settings.gamerPreferences.title")}
            </h2>
            <div className="profile-card">
                <p className="profile-section-description">
                    {translate("settings.gamerPreferences.description")}
                </p>
                {status === "idle" && (
                    <button
                        type="button"
                        className="profile-button profile-button--primary"
                        onClick={handleOpenEditor}
                    >
                        {translate("settings.gamerPreferences.edit")}
                    </button>
                )}
                {status === "loading" && (
                    <p className="profile-section-description">
                        {translate("settings.gamerPreferences.loading")}
                    </p>
                )}
                {status === "error" && (
                    <>
                        <p className="profile-error" role="alert">
                            {translate("settings.gamerPreferences.loadError")}
                        </p>
                        <button
                            type="button"
                            className="profile-button profile-button--primary"
                            onClick={handleOpenEditor}
                        >
                            {translate("survey.actions.retry")}
                        </button>
                    </>
                )}
                {status === "editing" && (
                    <WelcomeSurvey
                        language={language}
                        mode="edit"
                        initialSelection={savedSelection}
                        onCompleted={handleCloseEditor}
                        onCancel={handleCloseEditor}
                        onSessionExpired={onSessionExpired}
                    />
                )}
            </div>
        </section>
    );
}

export default GamerPreferencesSection;
