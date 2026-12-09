import { formatReportDate, REPORT_STATUSES } from "../../services/reportService.js";

/**
 * Renders the appeal already sent for a report, including the moderator's response when available.
 *
 * @param {Object} props - Component props.
 * @param {Object} props.appeal - Appeal record attached to the report.
 * @param {string} props.language - Active UI language code.
 * @param {(key: string, values?: Object|null) => string} props.translate - Translation function.
 * @returns {JSX.Element} Appeal status block.
 */
function AppealSummary({ appeal, language, translate }) {
    return (
        <div className="received-report-block">
            <p>
                {translate("settings.receivedReports.appealSentLabel", {
                    date: formatReportDate(appeal.created_at, language),
                })}
            </p>
            <p>
                {translate("settings.receivedReports.appealStatusLabel", {
                    status: translate(`settings.receivedReports.appealStatus.${appeal.status}`),
                })}
            </p>
            {appeal.review_comment && (
                <p>
                    {translate("settings.receivedReports.appealReviewLabel", {
                        comment: appeal.review_comment,
                    })}
                </p>
            )}
        </div>
    );
}

/**
 * Detail view of one received report: reason, description, reported content, the moderator's
 * comment, the scheduled removal, and the appeal action.
 *
 * @param {Object} props - Component props.
 * @param {Object} props.report - Received report as returned by the API.
 * @param {string} props.language - Active UI language code.
 * @param {(key: string, values?: Object|null) => string} props.translate - Translation function.
 * @param {() => void} props.onBack - Returns to the list.
 * @param {() => void} props.onAppeal - Opens the appeal form.
 * @returns {JSX.Element} The report detail.
 */
function ReceivedReportDetail({ report, language, translate, onBack, onAppeal }) {
    const isRemovalScheduled = Boolean(report.removal_scheduled_at) && !report.appeal;
    const canAppeal = !report.appeal && report.status !== REPORT_STATUSES.CLOSED;

    return (
        <div className="received-report-detail">
            <button type="button" className="received-reports-link" onClick={onBack}>
                {translate("settings.receivedReports.back")}
            </button>
            <h4 className="received-report-heading">
                {translate(`report.reasons.${report.reason}`)}
            </h4>
            <p className="received-report-meta">
                <span>{translate(`moderation.statuses.${report.status}`)}</span>
                <span>
                    {translate("settings.receivedReports.reportedOn", {
                        date: formatReportDate(report.created_at, language),
                    })}
                </span>
                {report.is_auto_moderated && (
                    <span>{translate("moderation.autoDetectedBadge")}</span>
                )}
            </p>

            <div className="received-report-block">
                <h5>{translate("settings.receivedReports.descriptionLabel")}</h5>
                <p>{report.description}</p>
            </div>

            <div className="received-report-block">
                <h5>{translate("settings.receivedReports.contentLabel")}</h5>
                <p>
                    {translate("settings.receivedReports.contentTypeLabel", {
                        type: translate(`moderation.contentTypes.${report.content_type}`),
                    })}
                </p>
                <p>{report.reported_content_preview || translate("moderation.detail.noPreview")}</p>
            </div>

            <div className="received-report-block">
                <h5>{translate("settings.receivedReports.moderatorCommentLabel")}</h5>
                <p>{report.review_comment || translate("settings.receivedReports.noModeratorComment")}</p>
            </div>

            {isRemovalScheduled && (
                <p className="received-report-warning" role="status">
                    {translate("settings.receivedReports.removalScheduled", {
                        date: formatReportDate(report.removal_scheduled_at, language),
                    })}
                </p>
            )}

            {report.appeal && (
                <AppealSummary appeal={report.appeal} language={language} translate={translate} />
            )}

            {canAppeal && (
                <button type="button" className="received-reports-button" onClick={onAppeal}>
                    {translate("settings.receivedReports.appealButton")}
                </button>
            )}
            {report.status === REPORT_STATUSES.CLOSED && !report.appeal && (
                <p>{translate("settings.receivedReports.closedReport")}</p>
            )}
        </div>
    );
}

export default ReceivedReportDetail;
