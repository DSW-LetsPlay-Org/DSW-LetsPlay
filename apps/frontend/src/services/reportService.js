import { apiFetch } from "./apiConfig.js";

export const REPORT_CONTENT_TYPES = {
    POST: "POST",
    COMMENT: "COMMENT",
    USER: "USER",
};

const VALID_REPORT_CONTENT_TYPES = Object.values(REPORT_CONTENT_TYPES);

export const REPORT_STATUSES = {
    PENDING: "PENDING",
    IN_REVIEW: "IN_REVIEW",
    ATTENDED: "ATTENDED",
    CLOSED: "CLOSED",
};

const VALID_REPORT_STATUSES = Object.values(REPORT_STATUSES);

export const REPORT_REASONS = [
    "TOXICITY",
    "INAPPROPRIATE",
    "SPAM",
    "SPOILER",
    "PIRACY",
    "OTHER",
];

export const PRIORITY_CONTENT_TYPES = {
    POST: "POST",
    USER: "USER",
};

const VALID_PRIORITY_CONTENT_TYPES = Object.values(PRIORITY_CONTENT_TYPES);

export const REPORT_APPEAL_TYPES = {
    UNJUST: "UNJUST",
    MISTAKE: "MISTAKE",
};

export const REPORT_APPEAL_STATUSES = {
    PENDING: "PENDING",
    ACCEPTED: "ACCEPTED",
    REJECTED: "REJECTED",
};

export const MAX_APPEAL_MESSAGE_LENGTH = 1000;

const VALID_APPEAL_TYPES = Object.values(REPORT_APPEAL_TYPES);
const VALID_APPEAL_REVIEW_STATUSES = [REPORT_APPEAL_STATUSES.ACCEPTED, REPORT_APPEAL_STATUSES.REJECTED];

/**
 * Checks whether a value is a positive integer that can be sent as a query parameter.
 *
 * @param {unknown} value - Candidate value.
 * @returns {boolean} True when the value is a positive integer.
 */
function isPositiveInteger(value) {
    return Number.isInteger(value) && value > 0;
}

/**
 * Formats an ISO timestamp into a localized short date and time string.
 *
 * @param {string|null} isoDate - Date string coming from the API.
 * @param {string} language - Active UI language code.
 * @returns {string} Formatted date, or an empty string when the date is unavailable.
 */
export function formatReportDate(isoDate, language) {
    if (!isoDate) {
        return "";
    }
    const parsed = new Date(isoDate);
    if (Number.isNaN(parsed.getTime())) {
        return "";
    }
    const locale = language === "en" ? "en-US" : "es-MX";
    return parsed.toLocaleString(locale, {
        dateStyle: "medium",
        timeStyle: "short",
    });
}

/**
 * Normalizes and validates a non-empty identifier before sending to the API.
 *
 * @param {string|number} value - Identifier to normalize.
 * @param {string} errorMessage - Error message if the identifier is empty.
 * @returns {string} Trimmed non-empty identifier.
 */
function normalizeRequiredId(value, errorMessage) {
    const normalized = typeof value === "string"
        ? value.trim()
        : String(value ?? "").trim();
    if (normalized === "") {
        throw new Error(errorMessage);
    }
    return normalized;
}

/**
 * Builds an Error instance from a failed HTTP response, preserving status code.
 *
 * @param {Response} response - Fetch response object.
 * @param {string} fallbackMessage - Fallback message when server returns no details.
 * @returns {Promise<Error>} Error with `.status` attached.
 */
async function buildApiError(response, fallbackMessage) {
    const errorPayload = await response.json().catch(() => null);
    const serverMessage = errorPayload?.error || errorPayload?.message;
    const error = new Error(serverMessage || `${fallbackMessage} (${response.status})`);
    error.status = response.status;
    return error;
}

/**
 * Submits a moderation report for a post, comment, or user to the backend API.
 *
 * @param {Object} payload - Report submission payload.
 * @param {"POST"|"COMMENT"|"USER"} payload.contentType - Kind of content being reported.
 * @param {string|number} payload.reportedContentId - Identifier of the reported post, comment, or user.
 * @param {string} payload.reason - Selected report_reason enum value.
 * @param {string} payload.description - Additional explanation provided by the user.
 * @param {Object} [options] - Optional fetch configuration.
 * @param {AbortSignal} [options.signal] - Signal to cancel the request.
 * @returns {Promise<Object>} Created report record or API response payload.
 */
export async function createReport(payload = {}, options = {}) {
    const contentType = payload.contentType;
    if (!VALID_REPORT_CONTENT_TYPES.includes(contentType)) {
        throw new Error("Invalid report content type");
    }

    const reportedContentId = normalizeRequiredId(
        payload.reportedContentId,
        "Reported content id is required"
    );
    const reason = payload.reason;
    if (!REPORT_REASONS.includes(reason)) {
        throw new Error("Invalid report reason");
    }

    const description = typeof payload.description === "string" ? payload.description.trim() : "";
    if (description === "") {
        throw new Error("Report description is required");
    }

    const response = await apiFetch("/api/reports", {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
        },
        body: JSON.stringify({
            contentType,
            reportedContentId,
            reason,
            description,
        }),
        signal: options.signal,
    });

    if (!response.ok) {
        throw await buildApiError(response, "Failed to submit report");
    }

    const data = await response.json().catch(() => ({}));
    return data.report ?? data;
}

/**
 * Fetches moderation reports from the backend API, optionally filtered by a single status.
 *
 * @param {Object} [filters] - Optional query filters.
 * @param {string} [filters.status] - Single report status to filter by.
 * @param {Object} [options] - Optional fetch configuration.
 * @param {AbortSignal} [options.signal] - Signal to cancel the request.
 * @returns {Promise<Array<Object>>} List of report records.
 */
export async function fetchReports(filters = {}, options = {}) {
    const searchParams = new URLSearchParams();
    if (typeof filters.status === "string" && filters.status.trim() !== "") {
        searchParams.set("status", filters.status.trim());
    }

    const queryString = searchParams.toString();
    const url = queryString ? `/api/reports?${queryString}` : "/api/reports";

    const response = await apiFetch(url, {
        signal: options.signal,
    });

    if (!response.ok) {
        throw await buildApiError(response, "Failed to load reports");
    }

    const data = await response.json().catch(() => ({}));
    return Array.isArray(data) ? data : (data.reports ?? []);
}

/**
 * Fetches the most reported accounts or posts among unresolved reports.
 *
 * @param {Object} filters - Priority ranking filters.
 * @param {"POST"|"USER"} filters.contentType - Ranking target: reported posts or accounts.
 * @param {number} [filters.minReporters] - Minimum number of distinct reporters.
 * @param {number} [filters.limit] - Maximum number of ranked items.
 * @param {Object} [options] - Optional fetch configuration.
 * @param {AbortSignal} [options.signal] - Signal to cancel the request.
 * @returns {Promise<Array<Object>>} Ranked priority items with their report ids.
 */
export async function fetchPriorityReports(filters = {}, options = {}) {
    const contentType = filters.contentType;
    if (!VALID_PRIORITY_CONTENT_TYPES.includes(contentType)) {
        throw new Error("Invalid priority content type");
    }

    const searchParams = new URLSearchParams();
    searchParams.set("contentType", contentType);
    if (isPositiveInteger(filters.minReporters)) {
        searchParams.set("minReporters", String(filters.minReporters));
    }
    if (isPositiveInteger(filters.limit)) {
        searchParams.set("limit", String(filters.limit));
    }

    const response = await apiFetch(`/api/reports/priority?${searchParams.toString()}`, {
        signal: options.signal,
    });

    if (!response.ok) {
        throw await buildApiError(response, "Failed to load priority reports");
    }

    const data = await response.json().catch(() => ({}));
    return Array.isArray(data.items) ? data.items : [];
}

/**
 * Updates the moderation status and optional review notes of a report.
 *
 * @param {string|number} reportId - Identifier of the report to update.
 * @param {Object} payload - Status update payload.
 * @param {"PENDING"|"IN_REVIEW"|"ATTENDED"|"CLOSED"} payload.status - Target report status.
 * @param {string} [payload.reviewComment] - Optional internal review notes.
 * @param {Object} [options] - Optional fetch configuration.
 * @param {AbortSignal} [options.signal] - Signal to cancel the request.
 * @returns {Promise<Object>} Updated report record.
 */
export async function updateReportStatus(reportId, payload = {}, options = {}) {
    const normalizedReportId = normalizeRequiredId(reportId, "Report id is required");
    const status = payload.status;
    if (!VALID_REPORT_STATUSES.includes(status)) {
        throw new Error("Invalid report status");
    }

    const reviewComment = typeof payload.reviewComment === "string"
        ? payload.reviewComment.trim()
        : "";

    const response = await apiFetch(`/api/reports/${encodeURIComponent(normalizedReportId)}`, {
        method: "PATCH",
        headers: {
            "Content-Type": "application/json",
        },
        body: JSON.stringify({
            status,
            reviewComment,
        }),
        signal: options.signal,
    });

    if (!response.ok) {
        throw await buildApiError(response, "Failed to update report status");
    }

    const data = await response.json().catch(() => ({}));
    return data.report ?? data;
}

/**
 * Removes the reported post or comment and marks the report as attended.
 *
 * @param {string|number} reportId - Identifier of the report whose content will be removed.
 * @param {Object} [payload] - Optional review metadata.
 * @param {string} [payload.reviewComment] - Optional internal review notes.
 * @param {Object} [options] - Optional fetch configuration.
 * @param {AbortSignal} [options.signal] - Signal to cancel the request.
 * @returns {Promise<Object>} Updated report or removal confirmation payload.
 */
export async function removeReportedContent(reportId, payload = {}, options = {}) {
    const normalizedReportId = normalizeRequiredId(reportId, "Report id is required");
    const reviewComment = typeof payload.reviewComment === "string"
        ? payload.reviewComment.trim()
        : "";

    const response = await apiFetch(
        `/api/reports/${encodeURIComponent(normalizedReportId)}/remove-content`,
        {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
            },
            body: JSON.stringify({
                reviewComment,
            }),
            signal: options.signal,
        }
    );

    if (!response.ok) {
        throw await buildApiError(response, "Failed to remove reported content");
    }

    const data = await response.json().catch(() => ({}));
    return data.report ?? data;
}

export async function restoreReportedContent(reportId, payload = {}, options = {}) {
    const normalizedReportId = normalizeRequiredId(reportId, "Report id is required");
    const reviewComment = typeof payload.reviewComment === "string"
        ? payload.reviewComment.trim()
        : "";

    const response = await apiFetch(
        `/api/reports/${encodeURIComponent(normalizedReportId)}/restore-content`,
        {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
            },
            body: JSON.stringify({
                reviewComment,
            }),
            signal: options.signal,
        }
    );

    if (!response.ok) {
        throw await buildApiError(response, "Failed to restore reported content");
    }

    const data = await response.json().catch(() => ({}));
    return data.report ?? data;
}

/**
 * Fetches moderation action summary counts for the dashboard.
 *
 * @param {Object} [options] - Optional fetch configuration.
 * @param {AbortSignal} [options.signal] - Signal to cancel the request.
 * @returns {Promise<Object>} Summary counts.
 */
export async function fetchModerationSummary(options = {}) {
    const response = await apiFetch("/api/reports/summary", {
        signal: options.signal,
    });
    if (!response.ok) {
        throw await buildApiError(response, "Failed to load moderation summary");
    }
    const data = await response.json().catch(() => ({}));
    return data.summary ?? {};
}

/**
 * Fetches the reports received by the signed-in account and their appeal state.
 *
 * @param {Object} [options] - Optional fetch configuration.
 * @param {AbortSignal} [options.signal] - Signal to cancel the request.
 * @returns {Promise<Array<Object>>} Reports received by the account.
 * @throws {Error} When the request fails; `status` carries the HTTP code.
 */
export async function fetchReceivedReports(options = {}) {
    const response = await apiFetch("/api/reports/received", {
        signal: options.signal,
    });

    if (!response.ok) {
        throw await buildApiError(response, "Failed to load received reports");
    }

    const data = await response.json().catch(() => ({}));
    return Array.isArray(data.reports) ? data.reports : [];
}

/**
 * Submits the single appeal allowed for a received report.
 *
 * @param {string|number} reportId - Identifier of the appealed report.
 * @param {Object} payload - Appeal payload.
 * @param {"UNJUST"|"MISTAKE"} payload.appealType - Reason for the appeal.
 * @param {string} payload.message - Explanation of the appeal.
 * @param {Object} [options] - Optional fetch configuration.
 * @param {AbortSignal} [options.signal] - Signal to cancel the request.
 * @returns {Promise<Object>} Created appeal record.
 * @throws {Error} When the input is invalid or the request fails; `status` carries the HTTP code.
 */
export async function createReportAppeal(reportId, payload = {}, options = {}) {
    const normalizedReportId = normalizeRequiredId(reportId, "Report id is required");
    if (!VALID_APPEAL_TYPES.includes(payload.appealType)) {
        throw new Error("Invalid appeal type");
    }
    const message = typeof payload.message === "string" ? payload.message.trim() : "";
    if (message === "") {
        throw new Error("Appeal message is required");
    }
    if (message.length > MAX_APPEAL_MESSAGE_LENGTH) {
        throw new Error("Appeal message is too long");
    }

    const response = await apiFetch(
        `/api/reports/received/${encodeURIComponent(normalizedReportId)}/appeals`,
        {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
            },
            body: JSON.stringify({
                appealType: payload.appealType,
                message,
            }),
            signal: options.signal,
        }
    );

    if (!response.ok) {
        throw await buildApiError(response, "Failed to submit appeal");
    }

    const data = await response.json().catch(() => ({}));
    return data.appeal ?? data;
}

/**
 * Fetches the appeals waiting for moderation review.
 *
 * @param {Object} [options] - Optional fetch configuration.
 * @param {AbortSignal} [options.signal] - Signal to cancel the request.
 * @returns {Promise<Array<Object>>} Pending appeals, oldest first.
 * @throws {Error} When the request fails; `status` carries the HTTP code.
 */
export async function fetchPendingAppeals(options = {}) {
    const response = await apiFetch(`/api/reports/appeals?status=${REPORT_APPEAL_STATUSES.PENDING}`, {
        signal: options.signal,
    });

    if (!response.ok) {
        throw await buildApiError(response, "Failed to load appeals");
    }

    const data = await response.json().catch(() => ({}));
    return Array.isArray(data.appeals) ? data.appeals : [];
}

/**
 * Accepts or rejects a pending appeal.
 *
 * @param {string|number} appealId - Identifier of the appeal to review.
 * @param {Object} payload - Review payload.
 * @param {"ACCEPTED"|"REJECTED"} payload.status - Decision on the appeal.
 * @param {string} [payload.reviewComment] - Optional comment shown to the appellant.
 * @param {Object} [options] - Optional fetch configuration.
 * @param {AbortSignal} [options.signal] - Signal to cancel the request.
 * @returns {Promise<Object>} Reviewed appeal record.
 * @throws {Error} When the input is invalid or the request fails; `status` carries the HTTP code.
 */
export async function reviewReportAppeal(appealId, payload = {}, options = {}) {
    const normalizedAppealId = normalizeRequiredId(appealId, "Appeal id is required");
    if (!VALID_APPEAL_REVIEW_STATUSES.includes(payload.status)) {
        throw new Error("Invalid appeal status");
    }
    const reviewComment = typeof payload.reviewComment === "string"
        ? payload.reviewComment.trim()
        : "";

    const response = await apiFetch(`/api/reports/appeals/${encodeURIComponent(normalizedAppealId)}`, {
        method: "PATCH",
        headers: {
            "Content-Type": "application/json",
        },
        body: JSON.stringify({
            status: payload.status,
            reviewComment,
        }),
        signal: options.signal,
    });

    if (!response.ok) {
        throw await buildApiError(response, "Failed to review appeal");
    }

    const data = await response.json().catch(() => ({}));
    return data.appeal ?? data;
}

/**
 * Lists users for moderation role management and temporary sanctions.
 *
 * @param {string} [query] - Optional search filter.
 * @param {Object} [options] - Optional fetch configuration.
 * @returns {Promise<Array<Object>>} User summaries.
 */
export async function fetchModerationUsers(query = "", options = {}) {
    const params = new URLSearchParams();
    if (query.trim()) {
        params.set("q", query.trim());
    }
    const qs = params.toString();
    const path = qs ? `/api/reports/users/manage?${qs}` : "/api/reports/users/manage";
    const response = await apiFetch(path, { signal: options.signal });
    if (!response.ok) {
        throw await buildApiError(response, "Failed to load moderation users");
    }
    const data = await response.json().catch(() => ({}));
    return Array.isArray(data.users) ? data.users : [];
}

/**
 * Updates a user's platform role (USER, MODERATOR, ADMIN) directly from the moderation panel.
 *
 * @param {string} userId - Target user UUID.
 * @param {"USER"|"MODERATOR"|"ADMIN"} role - New role.
 * @returns {Promise<Object>} Updated user summary.
 */
export async function updateModerationUserRole(userId, role) {
    const normalizedId = normalizeRequiredId(userId, "User id is required");
    const response = await apiFetch(`/api/reports/users/${encodeURIComponent(normalizedId)}/role`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role }),
    });
    if (!response.ok) {
        throw await buildApiError(response, "Failed to update user role");
    }
    const data = await response.json().catch(() => ({}));
    return data.user ?? data;
}

/**
 * Applies a temporary suspension (1..365 days) to a user account.
 *
 * @param {string} userId - Target user UUID.
 * @param {{ durationDays: number, reportId?: string, reviewComment?: string }} payload - Sanction payload.
 * @returns {Promise<Object>} Updated user summary.
 */
export async function suspendModerationUser(userId, payload) {
    const normalizedId = normalizeRequiredId(userId, "User id is required");
    const response = await apiFetch(`/api/reports/users/${encodeURIComponent(normalizedId)}/suspend`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
    });
    if (!response.ok) {
        throw await buildApiError(response, "Failed to suspend user");
    }
    const data = await response.json().catch(() => ({}));
    return data.user ?? data;
}

/**
 * Lifts an active temporary suspension from a user account.
 *
 * @param {string} userId - Target user UUID.
 * @returns {Promise<Object>} Updated user summary.
 */
export async function unsuspendModerationUser(userId) {
    const normalizedId = normalizeRequiredId(userId, "User id is required");
    const response = await apiFetch(`/api/reports/users/${encodeURIComponent(normalizedId)}/unsuspend`, {
        method: "POST",
    });
    if (!response.ok) {
        throw await buildApiError(response, "Failed to unsuspend user");
    }
    const data = await response.json().catch(() => ({}));
    return data.user ?? data;
}
