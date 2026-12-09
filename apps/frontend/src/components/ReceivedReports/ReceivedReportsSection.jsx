import { useEffect, useState } from "react";
import { useReceivedReports } from "../../hooks/useReceivedReports.js";
import { formatReportDate } from "../../services/reportService.js";
import ReceivedReportDetail from "./ReceivedReportDetail.jsx";
import AppealReportModal from "./AppealReportModal.jsx";
import "./ReceivedReports.css";

const UNAUTHORIZED_STATUS = 401;

/**
 * Renders one row of the received reports list with its reason, status and date.
 *
 * @param {Object} props - Component props.
 * @param {Object} props.report - Received report as returned by the API.
 * @param {string} props.language - Active UI language code.
 * @param {(key: string, values?: Object|null) => string} props.translate - Translation function.
 * @param {() => void} props.onSelect - Opens the report detail.
 * @returns {JSX.Element} List item button.
 */
function ReceivedReportItem({ report, language, translate, onSelect }) {
    return (
        <li>
            <button type="button" className="received-report-item" onClick={onSelect}>
                <span className="received-report-item-reason">
                    {translate(`report.reasons.${report.reason}`)}
                </span>
                <span className="received-report-item-meta">
                    <span>{translate(`moderation.statuses.${report.status}`)}</span>
                    <span>{formatReportDate(report.created_at, language)}</span>
                </span>
            </button>
        </li>
    );
}

/**
 * Renders the loading, error, empty, or populated state of the received reports list.
 *
 * @param {Object} props - Component props.
 * @param {ReturnType<typeof useReceivedReports>} props.received - Received reports state.
 * @param {string} props.language - Active UI language code.
 * @param {(key: string, values?: Object|null) => string} props.translate - Translation function.
 * @param {(report: Object) => void} props.onSelect - Opens the detail of a report.
 * @returns {JSX.Element} The list body.
 */
function ReceivedReportsList({ received, language, translate, onSelect }) {
    if (received.isLoading && received.reports.length === 0) {
        return <p role="status">{translate("settings.receivedReports.loading")}</p>;
    }
    if (received.hasError) {
        return (
            <div role="alert" className="received-reports-state">
                <p>{translate("settings.receivedReports.loadError")}</p>
                <button type="button" className="received-reports-button" onClick={received.reload}>
                    {translate("settings.receivedReports.retry")}
                </button>
            </div>
        );
    }
    if (received.reports.length === 0) {
        return <p className="received-reports-state">{translate("settings.receivedReports.empty")}</p>;
    }
    return (
        <ul className="received-reports-list">
            {received.reports.map((report) => (
                <ReceivedReportItem
                    key={report.id_report}
                    report={report}
                    language={language}
                    translate={translate}
                    onSelect={() => onSelect(report)}
                />
            ))}
        </ul>
    );
}

/**
 * Settings card that lists the reports received by the account, opens their details,
 * and lets the account appeal each report that is not closed.
 *
 * @param {Object} props - Component props.
 * @param {string} props.language - Active UI language code.
 * @param {(key: string, values?: Object|null) => string} props.translate - Translation function.
 * @param {() => void} props.onSessionExpired - Called when the server reports an expired session.
 * @returns {JSX.Element} The received reports section.
 */
function ReceivedReportsSection({ language, translate, onSessionExpired }) {
    const received = useReceivedReports();
    const [selectedReportId, setSelectedReportId] = useState(null);
    const [isAppealing, setIsAppealing] = useState(false);
    const selectedReport = received.reports.find((report) => report.id_report === selectedReportId)
        ?? null;

    useEffect(() => {
        if (received.errorStatus === UNAUTHORIZED_STATUS) {
            onSessionExpired();
        }
    }, [received.errorStatus, onSessionExpired]);

    function handleAppealSubmitted() {
        setIsAppealing(false);
        received.reload();
    }

    return (
        <section className="received-reports">
            <h3 className="received-reports-title">{translate("settings.receivedReports.title")}</h3>
            {selectedReport ? (
                <ReceivedReportDetail
                    report={selectedReport}
                    language={language}
                    translate={translate}
                    onBack={() => setSelectedReportId(null)}
                    onAppeal={() => setIsAppealing(true)}
                />
            ) : (
                <>
                    <p className="received-reports-description">
                        {translate("settings.receivedReports.description")}
                    </p>
                    <ReceivedReportsList
                        received={received}
                        language={language}
                        translate={translate}
                        onSelect={(report) => setSelectedReportId(report.id_report)}
                    />
                </>
            )}
            {isAppealing && selectedReport && (
                <AppealReportModal
                    report={selectedReport}
                    translate={translate}
                    onClose={() => setIsAppealing(false)}
                    onSubmitted={handleAppealSubmitted}
                />
            )}
        </section>
    );
}

export default ReceivedReportsSection;
