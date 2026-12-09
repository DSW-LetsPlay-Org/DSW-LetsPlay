import { useState } from "react";
import { useModerationAppeals } from "../../hooks/useModerationAppeals.js";
import {
    formatReportDate,
    REPORT_APPEAL_STATUSES,
    reviewReportAppeal,
} from "../../services/reportService.js";
import "./ModerationAppeals.css";

/**
 * Renders one pending appeal in the queue with its reason and appellant.
 *
 * @param {Object} props - Component props.
 * @param {Object} props.appeal - Pending appeal as returned by the API.
 * @param {string} props.language - Active UI language code.
 * @param {(key: string, values?: Object|null) => string} props.translate - Translation function.
 * @param {() => void} props.onSelect - Opens the appeal for review.
 * @returns {JSX.Element} Queue item button.
 */
function AppealQueueItem({ appeal, language, translate, onSelect }) {
    return (
        <li>
            <button type="button" className="mod-appeal-item" onClick={onSelect}>
                <span className="mod-appeal-item-title">
                    {translate(`moderation.contentTypes.${appeal.report.content_type}`)} ·{" "}
                    {translate(`report.reasons.${appeal.report.reason}`)}
                </span>
                <span className="mod-appeal-item-meta">
                    <span>
                        {translate("moderation.appeals.appellant", {
                            user: appeal.appellant_display_name || appeal.appellant_username,
                        })}
                    </span>
                    <span>{formatReportDate(appeal.created_at, language)}</span>
                </span>
            </button>
        </li>
    );
}

/**
 * Review panel for one appeal: report summary, the user's argument, the optional comment
 * for the user, and the accept or reject actions.
 *
 * @param {Object} props - Component props.
 * @param {Object} props.appeal - Appeal being reviewed.
 * @param {string} props.language - Active UI language code.
 * @param {(key: string, values?: Object|null) => string} props.translate - Translation function.
 * @param {(status: string, reviewComment: string) => void} props.onDecide - Submits the decision.
 * @param {boolean} props.isSubmitting - Whether a decision is being stored.
 * @returns {JSX.Element} Appeal review panel.
 */
function AppealReviewPanel({ appeal, language, translate, onDecide, isSubmitting }) {
    const [reviewComment, setReviewComment] = useState("");
    const { report } = appeal;

    return (
        <div className="mod-appeal-review">
            <p className="mod-appeal-meta">
                {translate("moderation.appeals.typeLabel", {
                    type: translate(`settings.receivedReports.appeal.types.${appeal.appeal_type}`),
                })}
            </p>
            <p className="mod-appeal-meta">
                {translate("moderation.appeals.reportReason", {
                    reason: translate(`report.reasons.${report.reason}`),
                })}
            </p>
            {report.removal_scheduled_at && (
                <p className="mod-appeal-meta">
                    {translate("moderation.appeals.removalScheduled", {
                        date: formatReportDate(report.removal_scheduled_at, language),
                    })}
                </p>
            )}
            <div className="mod-appeal-block">
                <h4>{translate("moderation.detail.reportDescriptionLabel")}</h4>
                <p>{report.description}</p>
            </div>
            <div className="mod-appeal-block">
                <h4>{translate("moderation.detail.previewTitle")}</h4>
                <p>{report.reported_content_preview || translate("moderation.detail.noPreview")}</p>
            </div>
            <div className="mod-appeal-block">
                <h4>{translate("moderation.appeals.appealMessageLabel")}</h4>
                <p>{appeal.message}</p>
            </div>
            <label className="mod-appeal-label">
                {translate("moderation.appeals.reviewCommentLabel")}
                <textarea
                    className="mod-appeal-textarea"
                    rows={3}
                    placeholder={translate("moderation.appeals.reviewCommentPlaceholder")}
                    value={reviewComment}
                    disabled={isSubmitting}
                    onChange={(event) => setReviewComment(event.target.value)}
                />
            </label>
            <div className="mod-appeal-actions">
                <button
                    type="button"
                    className="mod-appeal-button"
                    disabled={isSubmitting}
                    onClick={() => onDecide(REPORT_APPEAL_STATUSES.REJECTED, reviewComment)}
                >
                    {translate("moderation.appeals.reject")}
                </button>
                <button
                    type="button"
                    className="mod-appeal-button mod-appeal-button--primary"
                    disabled={isSubmitting}
                    onClick={() => onDecide(REPORT_APPEAL_STATUSES.ACCEPTED, reviewComment)}
                >
                    {isSubmitting
                        ? translate("moderation.appeals.saving")
                        : translate("moderation.appeals.accept")}
                </button>
            </div>
        </div>
    );
}

/**
 * Moderation panel tab that lists pending appeals and lets a moderator accept or reject them.
 *
 * @param {Object} props - Component props.
 * @param {string} props.language - Active UI language code.
 * @param {(key: string, values?: Object|null) => string} props.translate - Translation function.
 * @returns {JSX.Element} The appeals review view.
 */
function ModerationAppeals({ language, translate }) {
    const appealsState = useModerationAppeals({ enabled: true });
    const [selectedAppealId, setSelectedAppealId] = useState(null);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [feedbackMessage, setFeedbackMessage] = useState("");
    const selectedAppeal = appealsState.appeals.find((appeal) => appeal.id_appeal === selectedAppealId)
        ?? null;

    async function handleDecide(status, reviewComment) {
        setIsSubmitting(true);
        setFeedbackMessage("");
        try {
            await reviewReportAppeal(selectedAppealId, { status, reviewComment });
            setSelectedAppealId(null);
            setFeedbackMessage(translate("moderation.appeals.reviewed"));
            appealsState.reload();
        } catch (error) {
            setFeedbackMessage(translate("moderation.appeals.actionError"));
            console.error("ModerationAppeals.reviewAppeal", error);
        } finally {
            setIsSubmitting(false);
        }
    }

    return (
        <div className="mod-split">
            <div className="mod-card">
                <h2 className="mod-card-title">
                    {translate("moderation.appeals.title", { count: appealsState.appeals.length })}
                </h2>
                {renderQueue(appealsState, language, translate, setSelectedAppealId)}
            </div>
            <div className="mod-card">
                {feedbackMessage && <p role="status" className="mod-appeal-feedback">{feedbackMessage}</p>}
                {selectedAppeal ? (
                    <AppealReviewPanel
                        key={selectedAppeal.id_appeal}
                        appeal={selectedAppeal}
                        language={language}
                        translate={translate}
                        onDecide={handleDecide}
                        isSubmitting={isSubmitting}
                    />
                ) : (
                    <p className="mod-appeal-meta">{translate("moderation.appeals.emptyDetail")}</p>
                )}
            </div>
        </div>
    );
}

/**
 * Renders the queue body: loading, error, empty, or the list of pending appeals.
 *
 * @param {ReturnType<typeof useModerationAppeals>} appealsState - Queue state.
 * @param {string} language - Active UI language code.
 * @param {(key: string, values?: Object|null) => string} translate - Translation function.
 * @param {(appealId: string) => void} setSelectedAppealId - Selects an appeal.
 * @returns {JSX.Element} Queue body.
 */
function renderQueue(appealsState, language, translate, setSelectedAppealId) {
    if (appealsState.isLoading && appealsState.appeals.length === 0) {
        return <p role="status" className="mod-appeal-meta">{translate("moderation.appeals.loading")}</p>;
    }
    if (appealsState.hasError) {
        return (
            <div role="alert" className="mod-appeal-meta">
                <p>{translate("moderation.appeals.errorTitle")}</p>
                <p>{appealsState.errorMessage || translate("moderation.appeals.errorMessage")}</p>
                <button type="button" className="mod-appeal-button" onClick={appealsState.reload}>
                    {translate("moderation.appeals.retry")}
                </button>
            </div>
        );
    }
    if (appealsState.appeals.length === 0) {
        return (
            <div className="mod-appeal-meta">
                <p>{translate("moderation.appeals.emptyTitle")}</p>
                <p>{translate("moderation.appeals.emptyMessage")}</p>
            </div>
        );
    }
    return (
        <ul className="mod-appeal-list">
            {appealsState.appeals.map((appeal) => (
                <AppealQueueItem
                    key={appeal.id_appeal}
                    appeal={appeal}
                    language={language}
                    translate={translate}
                    onSelect={() => setSelectedAppealId(appeal.id_appeal)}
                />
            ))}
        </ul>
    );
}

export default ModerationAppeals;
