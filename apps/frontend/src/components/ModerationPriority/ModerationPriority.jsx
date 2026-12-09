import { useTranslation } from "../../hooks/useTranslation.js";
import { formatReportDate, PRIORITY_CONTENT_TYPES } from "../../services/reportService.js";
import "./ModerationPriority.css";

/**
 * Resolves the visible title of a ranked priority group.
 *
 * @param {Object} group - Normalized priority group.
 * @param {Function} translate - Translation function.
 * @returns {string} Author of the account or preview of the reported post.
 */
function getPriorityGroupTitle(group, translate) {
    const fallbackTitle = translate("moderation.priority.noPreview");
    if (group.contentType === PRIORITY_CONTENT_TYPES.USER) {
        return group.contentAuthor || fallbackTitle;
    }
    return group.contentPreview || fallbackTitle;
}

/**
 * Renders the summary of the selected priority group with a way back to the ranking.
 *
 * @param {Object} props - Component props.
 * @param {Object} props.group - Normalized priority group.
 * @param {string} props.language - Active i18n language code.
 * @param {Function} props.onBack - Callback that returns to the ranking.
 * @returns {JSX.Element} Rendered group summary.
 */
export function PriorityGroupHeader({ group, language, onBack }) {
    const translate = useTranslation(language);

    return (
        <div className="mod-priority-group-header">
            <button type="button" className="mod-btn mod-btn--outline" onClick={onBack}>
                {translate("moderation.priority.backToList")}
            </button>
            <p className="mod-priority-group-title">{getPriorityGroupTitle(group, translate)}</p>
            <p className="mod-priority-item-meta">
                {translate("moderation.priority.groupSummary", {
                    reports: group.reportCount,
                    reporters: group.distinctReporterCount,
                })}
            </p>
        </div>
    );
}

/**
 * Renders a single ranked priority group as a selectable row.
 *
 * @param {Object} props - Component props.
 * @param {Object} props.group - Normalized priority group.
 * @param {string} props.language - Active i18n language code.
 * @param {Function} props.onSelect - Callback invoked with the selected group.
 * @returns {JSX.Element} Rendered priority row.
 */
function PriorityGroupRow({ group, language, onSelect }) {
    const translate = useTranslation(language);

    return (
        <button
            type="button"
            className="mod-priority-item"
            onClick={() => onSelect(group)}
        >
            <div className="mod-priority-item-top">
                <span className="mod-priority-item-title">
                    {getPriorityGroupTitle(group, translate)}
                </span>
                <div className="mod-report-item-pills">
                    {group.autoModCount > 0 && (
                        <span className="mod-auto-badge">
                            {translate("moderation.autoDetectedBadge")}
                        </span>
                    )}
                    <span className="mod-status-pill">
                        {translate("moderation.priority.reportersCount", {
                            count: group.distinctReporterCount,
                        })}
                    </span>
                </div>
            </div>
            <p className="mod-priority-item-meta">
                {translate("moderation.priority.reportsCount", { count: group.reportCount })}
            </p>
            {group.lastReportedAt && (
                <p className="mod-priority-item-meta">
                    {translate("moderation.priority.lastReportedAt", {
                        date: formatReportDate(group.lastReportedAt, language),
                    })}
                </p>
            )}
        </button>
    );
}

/**
 * Renders one ranked block of priority groups with its own empty state.
 *
 * @param {Object} props - Component props.
 * @param {string} props.title - Section heading.
 * @param {string} props.emptyMessage - Message shown when the section has no groups.
 * @param {Array<Object>} props.groups - Normalized priority groups.
 * @param {string} props.language - Active i18n language code.
 * @param {Function} props.onSelectGroup - Callback invoked with the selected group.
 * @returns {JSX.Element} Rendered priority section.
 */
function PrioritySection({ title, emptyMessage, groups, language, onSelectGroup }) {
    return (
        <section className="mod-priority-section">
            <h3 className="mod-priority-section-title">{title}</h3>
            {groups.length === 0 ? (
                <p className="mod-priority-empty">{emptyMessage}</p>
            ) : (
                <div className="mod-inbox-list">
                    {groups.map((group) => (
                        <PriorityGroupRow
                            key={group.id}
                            group={group}
                            language={language}
                            onSelect={onSelectGroup}
                        />
                    ))}
                </div>
            )}
        </section>
    );
}

/**
 * Renders the ranked accounts and posts that concentrate the unresolved reports.
 *
 * @param {Object} props - Component props.
 * @param {Array<Object>} props.accounts - Ranked reported accounts.
 * @param {Array<Object>} props.posts - Ranked reported posts.
 * @param {boolean} props.isLoading - Whether the ranking is being loaded.
 * @param {boolean} props.hasError - Whether the ranking failed to load.
 * @param {string} props.errorMessage - Server error message, when available.
 * @param {Function} props.onRetry - Callback that reloads the ranking.
 * @param {Function} props.onSelectGroup - Callback invoked with the selected group.
 * @param {string} props.language - Active i18n language code.
 * @returns {JSX.Element} Rendered priority ranking.
 */
export default function ModerationPriority({
    accounts,
    posts,
    isLoading,
    hasError,
    errorMessage,
    onRetry,
    onSelectGroup,
    language,
}) {
    const translate = useTranslation(language);

    if (isLoading) {
        return (
            <div className="mod-state-box" role="status" aria-live="polite">
                <p className="mod-state-message">{translate("moderation.priority.loading")}</p>
            </div>
        );
    }

    if (hasError) {
        return (
            <div className="mod-state-box" role="alert">
                <p className="mod-state-title">{translate("moderation.priority.errorTitle")}</p>
                <p className="mod-state-message">
                    {errorMessage || translate("moderation.priority.errorMessage")}
                </p>
                <button type="button" className="mod-btn mod-btn--primary" onClick={onRetry}>
                    {translate("moderation.priority.retry")}
                </button>
            </div>
        );
    }

    return (
        <div className="mod-priority">
            <PrioritySection
                title={translate("moderation.priority.accountsTitle")}
                emptyMessage={translate("moderation.priority.emptyAccounts")}
                groups={accounts}
                language={language}
                onSelectGroup={onSelectGroup}
            />
            <PrioritySection
                title={translate("moderation.priority.postsTitle")}
                emptyMessage={translate("moderation.priority.emptyPosts")}
                groups={posts}
                language={language}
                onSelectGroup={onSelectGroup}
            />
        </div>
    );
}
