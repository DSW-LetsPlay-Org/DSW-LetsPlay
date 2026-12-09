import { useState } from "react";
import {
    createReportAppeal,
    MAX_APPEAL_MESSAGE_LENGTH,
    REPORT_APPEAL_TYPES,
} from "../../services/reportService.js";

const APPEAL_TYPE_OPTIONS = [REPORT_APPEAL_TYPES.UNJUST, REPORT_APPEAL_TYPES.MISTAKE];

/**
 * Modal form that sends the single appeal of a received report.
 *
 * @param {Object} props - Component props.
 * @param {Object} props.report - Report being appealed.
 * @param {(key: string, values?: Object|null) => string} props.translate - Translation function.
 * @param {() => void} props.onClose - Closes the modal without sending.
 * @param {() => void} props.onSubmitted - Called after the appeal is stored.
 * @returns {JSX.Element} The appeal dialog.
 */
function AppealReportModal({ report, translate, onClose, onSubmitted }) {
    const [appealType, setAppealType] = useState(REPORT_APPEAL_TYPES.UNJUST);
    const [message, setMessage] = useState("");
    const [errorMessage, setErrorMessage] = useState("");
    const [isSubmitting, setIsSubmitting] = useState(false);

    async function handleSubmit(event) {
        event.preventDefault();
        const trimmedMessage = message.trim();
        if (trimmedMessage === "") {
            setErrorMessage(translate("settings.receivedReports.appeal.messageRequired"));
            return;
        }
        if (trimmedMessage.length > MAX_APPEAL_MESSAGE_LENGTH) {
            setErrorMessage(translate("settings.receivedReports.appeal.messageTooLong"));
            return;
        }

        setIsSubmitting(true);
        setErrorMessage("");
        try {
            await createReportAppeal(report.id_report, { appealType, message: trimmedMessage });
            onSubmitted();
        } catch (error) {
            setErrorMessage(translate("settings.receivedReports.appeal.submitError"));
            console.error("ReceivedReports.submitAppeal", error);
        } finally {
            setIsSubmitting(false);
        }
    }

    return (
        <div className="received-appeal-overlay">
            <div
                className="received-appeal-dialog"
                role="dialog"
                aria-modal="true"
                aria-labelledby="received-appeal-title"
            >
                <h4 id="received-appeal-title">{translate("settings.receivedReports.appeal.title")}</h4>
                <form className="received-appeal-form" onSubmit={handleSubmit}>
                    <fieldset className="received-appeal-fieldset" disabled={isSubmitting}>
                        <legend>{translate("settings.receivedReports.appeal.typeLabel")}</legend>
                        {APPEAL_TYPE_OPTIONS.map((type) => (
                            <label key={type} className="received-appeal-option">
                                <input
                                    type="radio"
                                    name="appealType"
                                    value={type}
                                    checked={appealType === type}
                                    onChange={() => setAppealType(type)}
                                />
                                <span>{translate(`settings.receivedReports.appeal.types.${type}`)}</span>
                            </label>
                        ))}
                    </fieldset>
                    <label className="received-appeal-label">
                        {translate("settings.receivedReports.appeal.messageLabel")}
                        <textarea
                            className="received-appeal-textarea"
                            rows={5}
                            maxLength={MAX_APPEAL_MESSAGE_LENGTH}
                            placeholder={translate("settings.receivedReports.appeal.messagePlaceholder")}
                            value={message}
                            disabled={isSubmitting}
                            onChange={(event) => setMessage(event.target.value)}
                        />
                    </label>
                    {errorMessage && <p role="alert" className="received-appeal-error">{errorMessage}</p>}
                    <div className="received-appeal-actions">
                        <button type="button" className="received-reports-button" onClick={onClose}>
                            {translate("settings.receivedReports.appeal.cancel")}
                        </button>
                        <button
                            type="submit"
                            className="received-reports-button received-reports-button--primary"
                            disabled={isSubmitting}
                        >
                            {isSubmitting
                                ? translate("settings.receivedReports.appeal.submitting")
                                : translate("settings.receivedReports.appeal.submit")}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
}

export default AppealReportModal;
