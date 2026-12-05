const express = require("express");
const { createRequireSession } = require("../auth/authMiddleware");

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const AUTO_MOD_PREFIX_REGEX = /^(?:\[AUTO-MOD\]\s*)+/i;
const VALID_CONTENT_TYPES = ["POST", "COMMENT", "USER", "COMMUNITY"];
const VALID_REASONS = ["TOXICITY", "INAPPROPRIATE", "SPAM", "SPOILER", "PIRACY", "OTHER"];
const VALID_REPORT_STATUSES = ["PENDING", "IN_REVIEW", "ATTENDED", "CLOSED"];
const VALID_REVIEW_STATUSES = ["IN_REVIEW", "ATTENDED", "CLOSED"];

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

/**
 * Creates the Express router for content report and moderation endpoints.
 *
 * @param {{
 *   createReport: Function,
 *   findReports: Function,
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
            const { status } = req.query;
            let resolvedStatus;

            if (status !== undefined && status !== "") {
                if (typeof status !== "string" || !VALID_REPORT_STATUSES.includes(status)) {
                    res.status(400).json({ error: "Invalid report status" });
                    return;
                }
                resolvedStatus = status;
            }

            const reports = await reportRepository.findReports({ status: resolvedStatus });
            res.status(200).json({ reports });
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

            res.status(200).json({ report, contentRemoved: true });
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
    createReportsRouter
};
