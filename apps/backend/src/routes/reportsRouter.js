const express = require("express");
const { createRequireSession } = require("../auth/authMiddleware");

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const AUTO_MOD_PREFIX_REGEX = /^(?:\[AUTO-MOD\]\s*)+/i;
const VALID_CONTENT_TYPES = ["POST", "COMMENT", "USER", "COMMUNITY"];
const VALID_REASONS = ["TOXICITY", "INAPPROPRIATE", "SPAM", "SPOILER", "PIRACY", "OTHER"];
const VALID_REPORT_STATUSES = ["PENDING", "IN_REVIEW", "ATTENDED", "CLOSED"];
const VALID_REVIEW_STATUSES = ["IN_REVIEW", "ATTENDED", "CLOSED"];
const VALID_PRIORITY_CONTENT_TYPES = ["POST", "USER"];
const INTEGER_REGEX = /^\d+$/;
const MIN_PRIORITY_VALUE = 1;
const DEFAULT_MIN_REPORTERS = 2;
const MAX_MIN_REPORTERS = 50;
const DEFAULT_PRIORITY_LIMIT = 10;
const MAX_PRIORITY_LIMIT = 50;
const VALID_APPEAL_TYPES = ["UNJUST", "MISTAKE"];
const VALID_APPEAL_STATUSES = ["PENDING", "ACCEPTED", "REJECTED"];
const VALID_APPEAL_REVIEW_STATUSES = ["ACCEPTED", "REJECTED"];
const MAX_APPEAL_MESSAGE_LENGTH = 1000;

function sanitizeReportDescription(description) {
    if (typeof description !== "string") {
        return "";
    }
    return description.trim().replace(AUTO_MOD_PREFIX_REGEX, "").trim();
}

function isValidOptionalUuid(value) {
    return value === undefined
        || value === null
        || (typeof value === "string" && UUID_REGEX.test(value));
}

function validateCreateReportBody({ contentType, reportedContentId, reason, description }) {
    if (!VALID_CONTENT_TYPES.includes(contentType)) {
        return "Invalid content type";
    }
    if (typeof reportedContentId !== "string" || !UUID_REGEX.test(reportedContentId)) {
        return "Invalid reported content id";
    }
    if (!VALID_REASONS.includes(reason)) {
        return "Invalid report reason";
    }
    if (typeof description !== "string" || description.trim().length === 0) {
        return "Report description is required";
    }
    return null;
}

function validateReviewMetadata({ reviewComment, reviewerId }) {
    if (
        reviewComment !== undefined
        && reviewComment !== null
        && typeof reviewComment !== "string"
    ) {
        return "Invalid review comment";
    }
    if (!isValidOptionalUuid(reviewerId)) {
        return "Invalid reviewer id";
    }
    return null;
}

function validateAppealBody({ appealType, message }) {
    if (!VALID_APPEAL_TYPES.includes(appealType)) {
        return "Invalid appeal type";
    }
    if (typeof message !== "string" || message.trim().length === 0) {
        return "Appeal message is required";
    }
    if (message.trim().length > MAX_APPEAL_MESSAGE_LENGTH) {
        return "Appeal message is too long";
    }
    return null;
}

const APPEAL_ERROR_RESPONSES = {
    APPEAL_NOT_FOUND: { status: 404, error: "Report not found" },
    REPORT_CLOSED: { status: 409, error: "Closed reports cannot be appealed" },
    APPEAL_EXISTS: { status: 409, error: "Report already appealed" }
};

/**
 * Registers the endpoints that let an account read and appeal the reports it received.
 *
 * @param {import("express").Router} router - Router to extend.
 * @param {object} reportRepository - Report repository instance.
 * @param {import("express").RequestHandler} requireSession - Middleware that requires a session.
 * @returns {void}
 */
function registerReceivedReportRoutes(router, reportRepository, requireSession) {
    router.get("/received", requireSession, async (req, res, next) => {
        try {
            const reports = await reportRepository.findReceivedReports(req.currentUser.id_user);
            res.status(200).json({ reports });
        } catch (error) {
            next(error);
        }
    });

    router.get("/received/:id", requireSession, async (req, res, next) => {
        try {
            const { id } = req.params;
            if (typeof id !== "string" || !UUID_REGEX.test(id)) {
                res.status(400).json({ error: "Invalid report id" });
                return;
            }

            const report = await reportRepository.findReceivedReport(req.currentUser.id_user, id);
            if (!report) {
                res.status(404).json({ error: "Report not found" });
                return;
            }
            res.status(200).json({ report });
        } catch (error) {
            next(error);
        }
    });

    router.post("/received/:id/appeals", requireSession, async (req, res, next) => {
        try {
            const { id } = req.params;
            if (typeof id !== "string" || !UUID_REGEX.test(id)) {
                res.status(400).json({ error: "Invalid report id" });
                return;
            }

            const { appealType, message } = req.body || {};
            const bodyError = validateAppealBody({ appealType, message });
            if (bodyError) {
                res.status(400).json({ error: bodyError });
                return;
            }

            const result = await reportRepository.createReportAppeal({
                userId: req.currentUser.id_user,
                reportId: id,
                appealType,
                message: message.trim()
            });
            if (result.error) {
                const { status, error } = APPEAL_ERROR_RESPONSES[result.error];
                res.status(status).json({ error });
                return;
            }
            res.status(201).json({ appeal: result.appeal });
        } catch (error) {
            next(error);
        }
    });
}

/**
 * Registers the moderation endpoints that list and review appeals.
 *
 * @param {import("express").Router} router - Router to extend.
 * @param {object} reportRepository - Report repository instance.
 * @param {import("express").RequestHandler} requireModerator - Middleware that enforces moderation.
 * @returns {void}
 */
function registerAppealModerationRoutes(router, reportRepository, requireModerator) {
    router.get("/appeals", requireModerator, async (req, res, next) => {
        try {
            const { status } = req.query;
            if (status !== undefined && (typeof status !== "string" || !VALID_APPEAL_STATUSES.includes(status))) {
                res.status(400).json({ error: "Invalid appeal status" });
                return;
            }

            const appeals = await reportRepository.findModerationAppeals({
                status: status || undefined
            });
            res.status(200).json({ appeals });
        } catch (error) {
            next(error);
        }
    });

    router.patch("/appeals/:id", requireModerator, async (req, res, next) => {
        try {
            const { id } = req.params;
            if (typeof id !== "string" || !UUID_REGEX.test(id)) {
                res.status(400).json({ error: "Invalid appeal id" });
                return;
            }

            const { status, reviewComment } = req.body || {};
            if (!VALID_APPEAL_REVIEW_STATUSES.includes(status)) {
                res.status(400).json({ error: "Invalid appeal status" });
                return;
            }

            const reviewError = validateReviewMetadata({ reviewComment });
            if (reviewError) {
                res.status(400).json({ error: reviewError });
                return;
            }

            const appeal = await reportRepository.reviewReportAppeal({
                appealId: id,
                status,
                reviewComment: typeof reviewComment === "string" ? reviewComment.trim() : undefined,
                reviewerId: req.currentUser?.id_user
            });
            if (!appeal) {
                res.status(404).json({ error: "Appeal not found or already reviewed" });
                return;
            }
            res.status(200).json({ appeal });
        } catch (error) {
            next(error);
        }
    });
}

/**
 * Parses an optional positive integer query parameter within the allowed range.
 *
 * @param {unknown} value - Raw query parameter value.
 * @param {{ fallback: number, max: number }} options - Default value and upper bound.
 * @returns {number|null} Parsed value, the fallback when absent, or null when invalid.
 */
function parsePriorityInteger(value, { fallback, max }) {
    if (value === undefined || value === "") {
        return fallback;
    }
    if (typeof value !== "string" || !INTEGER_REGEX.test(value)) {
        return null;
    }
    const parsed = Number(value);
    if (parsed < MIN_PRIORITY_VALUE || parsed > max) {
        return null;
    }
    return parsed;
}

/**
 * Creates the Express router for content report and moderation endpoints.
 *
 * @param {{
 *   createReport: Function,
 *   findReports: Function,
 *   findPriorityReports: Function,
 *   updateReportStatus: Function,
 *   removeReportedContentAndAttend: Function
 * }} reportRepository - Report repository instance.
 * @param {import("express").RequestHandler} requireModerator - Middleware that enforces moderation.
 * @param {{ findActiveSessionUser: Function }} [authRepository] - Optional auth repository.
 * @returns {import("express").Router} Configured Express router.
 */
function createReportsRouter(reportRepository, requireModerator, authRepository) {
    const router = express.Router();
    const requireSession = authRepository
        ? createRequireSession(authRepository)
        : (_req, _res, next) => next();

    router.get("/", requireModerator, async (req, res, next) => {
        try {
            const { status, contentType } = req.query;
            let resolvedStatus;
            let resolvedContentType;

            if (status !== undefined && status !== "") {
                if (typeof status !== "string" || !VALID_REPORT_STATUSES.includes(status)) {
                    res.status(400).json({ error: "Invalid report status" });
                    return;
                }
                resolvedStatus = status;
            }

            if (contentType !== undefined && contentType !== "") {
                if (typeof contentType !== "string" || !VALID_CONTENT_TYPES.includes(contentType)) {
                    res.status(400).json({ error: "Invalid content type" });
                    return;
                }
                resolvedContentType = contentType;
            }

            const reports = await reportRepository.findReports({
                status: resolvedStatus,
                ...(resolvedContentType ? { contentType: resolvedContentType } : {})
            });
            res.status(200).json({ reports });
        } catch (error) {
            next(error);
        }
    });

    router.get("/summary", requireModerator, async (_req, res, next) => {
        try {
            if (!reportRepository.getModerationSummary) {
                res.status(200).json({
                    summary: {
                        pending: 0,
                        inReview: 0,
                        attended: 0,
                        closed: 0,
                        scheduledRemovals: 0,
                        pendingAppeals: 0
                    }
                });
                return;
            }
            const summary = await reportRepository.getModerationSummary();
            res.status(200).json({ summary });
        } catch (error) {
            next(error);
        }
    });

    router.get("/priority", requireModerator, async (req, res, next) => {
        try {
            const { contentType, minReporters, limit } = req.query;
            if (
                typeof contentType !== "string"
                || !VALID_PRIORITY_CONTENT_TYPES.includes(contentType)
            ) {
                res.status(400).json({ error: "Invalid priority content type" });
                return;
            }

            const resolvedMinReporters = parsePriorityInteger(minReporters, {
                fallback: DEFAULT_MIN_REPORTERS,
                max: MAX_MIN_REPORTERS
            });
            if (resolvedMinReporters === null) {
                res.status(400).json({ error: "Invalid min reporters" });
                return;
            }

            const resolvedLimit = parsePriorityInteger(limit, {
                fallback: DEFAULT_PRIORITY_LIMIT,
                max: MAX_PRIORITY_LIMIT
            });
            if (resolvedLimit === null) {
                res.status(400).json({ error: "Invalid priority limit" });
                return;
            }

            const items = await reportRepository.findPriorityReports({
                contentType,
                minReporters: resolvedMinReporters,
                limit: resolvedLimit
            });
            res.status(200).json({ items });
        } catch (error) {
            next(error);
        }
    });

    router.post("/", requireSession, async (req, res, next) => {
        try {
            const {
                reporterId,
                contentType,
                reportedContentId,
                reason,
                description
            } = req.body || {};

            const sanitizedDescription = sanitizeReportDescription(description);
            const bodyError = validateCreateReportBody({
                contentType,
                reportedContentId,
                reason,
                description: sanitizedDescription
            });
            if (bodyError) {
                res.status(400).json({ error: bodyError });
                return;
            }

            if (!authRepository && !isValidOptionalUuid(reporterId)) {
                res.status(400).json({ error: "Invalid reporter id" });
                return;
            }

            const effectiveReporterId = authRepository
                ? req.currentUser.id_user
                : (reporterId ?? undefined);
            if (
                contentType === "USER"
                && effectiveReporterId
                && effectiveReporterId.toLowerCase() === reportedContentId.toLowerCase()
            ) {
                res.status(400).json({ error: "Cannot report yourself" });
                return;
            }

            const report = await reportRepository.createReport({
                reporterId: effectiveReporterId,
                contentType,
                reportedContentId,
                reason,
                description: sanitizedDescription
            });

            if (!report) {
                res.status(404).json({ error: "Reported content not found" });
                return;
            }

            res.status(201).json({ report });
        } catch (error) {
            next(error);
        }
    });

    router.patch("/:id", requireModerator, async (req, res, next) => {
        try {
            const { id } = req.params;
            if (typeof id !== "string" || !UUID_REGEX.test(id)) {
                res.status(400).json({ error: "Invalid report id" });
                return;
            }

            const { status, reviewComment, reviewerId } = req.body || {};
            if (!VALID_REVIEW_STATUSES.includes(status)) {
                res.status(400).json({ error: "Invalid report status" });
                return;
            }

            const reviewError = validateReviewMetadata({ reviewComment, reviewerId });
            if (reviewError) {
                res.status(400).json({ error: reviewError });
                return;
            }

            const report = await reportRepository.updateReportStatus({
                reportId: id,
                status,
                reviewComment: typeof reviewComment === "string" ? reviewComment.trim() : undefined,
                reviewerId: req.currentUser?.id_user ?? reviewerId ?? undefined
            });

            if (!report) {
                res.status(404).json({ error: "Report not found" });
                return;
            }

            res.status(200).json({ report });
        } catch (error) {
            next(error);
        }
    });

    router.post("/:id/remove-content", requireModerator, async (req, res, next) => {
        try {
            const { id } = req.params;
            if (typeof id !== "string" || !UUID_REGEX.test(id)) {
                res.status(400).json({ error: "Invalid report id" });
                return;
            }

            const { reviewComment, reviewerId } = req.body || {};
            const reviewError = validateReviewMetadata({ reviewComment, reviewerId });
            if (reviewError) {
                res.status(400).json({ error: reviewError });
                return;
            }

            const report = await reportRepository.removeReportedContentAndAttend({
                reportId: id,
                reviewComment: typeof reviewComment === "string" ? reviewComment.trim() : undefined,
                reviewerId: req.currentUser?.id_user ?? reviewerId ?? undefined
            });

            if (!report) {
                res.status(404).json({ error: "Report not found" });
                return;
            }

            res.status(200).json({ report, contentRemoved: !report.removal_scheduled_at });
        } catch (error) {
            next(error);
        }
    });

    router.post("/:id/restore-content", requireModerator, async (req, res, next) => {
        try {
            const { id } = req.params;
            if (typeof id !== "string" || !UUID_REGEX.test(id)) {
                res.status(400).json({ error: "Invalid report id" });
                return;
            }

            const { reviewComment, reviewerId } = req.body || {};
            const reviewError = validateReviewMetadata({ reviewComment, reviewerId });
            if (reviewError) {
                res.status(400).json({ error: reviewError });
                return;
            }

            const report = await reportRepository.restoreReportedContentAndClose({
                reportId: id,
                reviewComment: typeof reviewComment === "string" ? reviewComment.trim() : undefined,
                reviewerId: req.currentUser?.id_user ?? reviewerId ?? undefined
            });

            if (!report) {
                res.status(404).json({ error: "Report not found" });
                return;
            }

            res.status(200).json({ report, contentRestored: true });
        } catch (error) {
            next(error);
        }
    });

    registerReceivedReportRoutes(router, reportRepository, requireSession);
    registerAppealModerationRoutes(router, reportRepository, requireModerator);

    router.get("/users/manage", requireModerator, async (req, res, next) => {
        try {
            const query = typeof req.query.q === "string" ? req.query.q : "";
            const users = await reportRepository.listModerationUsers({ query });
            res.status(200).json({ users });
        } catch (error) {
            next(error);
        }
    });

    router.patch("/users/:userId/role", requireModerator, async (req, res, next) => {
        try {
            const { userId } = req.params;
            if (!UUID_REGEX.test(userId)) {
                res.status(400).json({ error: "Invalid user id" });
                return;
            }

            const nextRole = req.body?.role;
            if (nextRole !== "USER" && nextRole !== "MODERATOR" && nextRole !== "ADMIN") {
                res.status(400).json({ error: "Role must be USER, MODERATOR, or ADMIN" });
                return;
            }

            const result = await reportRepository.updateUserRole({
                targetUserId: userId,
                nextRole,
                actorId: req.currentUser.id_user,
                actorRole: req.currentUser.role
            });
            if (!result) {
                res.status(404).json({ error: "User not found" });
                return;
            }
            if ("error" in result) {
                const status = result.error === "ADMIN_REQUIRED" ? 403 : 400;
                res.status(status).json({ error: result.error });
                return;
            }
            res.status(200).json(result);
        } catch (error) {
            next(error);
        }
    });

    router.post("/users/:userId/suspend", requireModerator, async (req, res, next) => {
        try {
            const { userId } = req.params;
            if (!UUID_REGEX.test(userId)) {
                res.status(400).json({ error: "Invalid user id" });
                return;
            }

            const rawDays = Number(req.body?.durationDays);
            if (!Number.isInteger(rawDays) || rawDays < 1 || rawDays > 365) {
                res.status(400).json({ error: "durationDays must be an integer between 1 and 365" });
                return;
            }

            const reportId = typeof req.body?.reportId === "string" && UUID_REGEX.test(req.body.reportId)
                ? req.body.reportId
                : undefined;
            const reviewComment = typeof req.body?.reviewComment === "string"
                ? req.body.reviewComment
                : undefined;

            const result = await reportRepository.suspendUser({
                targetUserId: userId,
                durationDays: rawDays,
                reportId,
                reviewerId: req.currentUser.id_user,
                reviewComment
            });
            if (!result) {
                res.status(404).json({ error: "User not found" });
                return;
            }
            if ("error" in result) {
                res.status(400).json({ error: result.error });
                return;
            }
            res.status(200).json(result);
        } catch (error) {
            next(error);
        }
    });

    router.post("/users/:userId/unsuspend", requireModerator, async (req, res, next) => {
        try {
            const { userId } = req.params;
            if (!UUID_REGEX.test(userId)) {
                res.status(400).json({ error: "Invalid user id" });
                return;
            }

            const result = await reportRepository.unsuspendUser({ targetUserId: userId });
            if (!result) {
                res.status(404).json({ error: "Suspended user not found" });
                return;
            }
            res.status(200).json(result);
        } catch (error) {
            next(error);
        }
    });

    return router;
}

module.exports = {
    VALID_CONTENT_TYPES,
    VALID_REASONS,
    VALID_REPORT_STATUSES,
    VALID_REVIEW_STATUSES,
    VALID_PRIORITY_CONTENT_TYPES,
    createReportsRouter
};
