const {
    MODERATION_ACTIONS,
    INAPPROPRIATE_CONTENT_ERROR_KEY,
    INAPPROPRIATE_CONTENT_MESSAGE,
    normalizeText
} = require("./contentModerator");

const BLOCKED_CONTENT_STATUS = 400;
const SPAM_FLOOD_STATUS = 429;
const SPAM_DETECTED_ERROR_KEY = "spamDetected";
const SPAM_DETECTED_MESSAGE =
    "Spam or repeated submissions detected. Please wait before posting again.";
const DEFAULT_MAX_DUPLICATES = 2;
const DEFAULT_MAX_SUBMISSIONS = 8;
const DEFAULT_SPAM_WINDOW_MS = 60 * 1000;

/**
 * Rejects the request when the moderation analysis blocks the content.
 * The matched term is never disclosed, so the client only learns that the content was rejected.
 *
 * @param {import("express").Response} res - Express response.
 * @param {{ action: string }} analysis - Result returned by analyzeContent.
 * @returns {boolean} True when the rejection response was already written.
 * @example
 * if (rejectBlockedContent(res, analyzeContent(text))) {
 *     return;
 * }
 */
function rejectBlockedContent(res, analysis) {
    if (analysis.action !== MODERATION_ACTIONS.BLOCK) {
        return false;
    }

    res.status(BLOCKED_CONTENT_STATUS).json({
        error: INAPPROPRIATE_CONTENT_MESSAGE,
        errorKey: INAPPROPRIATE_CONTENT_ERROR_KEY
    });
    return true;
}

/**
 * Creates a sliding-window spam and duplicate-flooding guard per user and surface.
 *
 * @param {{
 *   maxDuplicates?: number,
 *   maxSubmissions?: number,
 *   windowMs?: number
 * }} [options] - Threshold options.
 * @returns {{ checkAndRecord: (userId: string|null, scope: string, rawText: string) => {
 *   blocked: boolean,
 *   reason?: "duplicate_spam"|"flood_spam"
 * } }} Spam guard instance.
 */
function createSpamFloodGuard({
    maxDuplicates = DEFAULT_MAX_DUPLICATES,
    maxSubmissions = DEFAULT_MAX_SUBMISSIONS,
    windowMs = DEFAULT_SPAM_WINDOW_MS
} = {}) {
    const historyByKey = new Map();

    return {
        checkAndRecord(userId, scope, rawText) {
            if (!userId || typeof rawText !== "string" || rawText.trim() === "") {
                return { blocked: false };
            }

            const now = Date.now();
            const cutoff = now - windowMs;
            const key = `${scope}:${userId}`;
            const recent = (historyByKey.get(key) || []).filter((entry) => entry.ts > cutoff);
            const normalized = normalizeText(rawText);

            if (recent.length >= maxSubmissions) {
                historyByKey.set(key, recent);
                return { blocked: true, reason: "flood_spam" };
            }

            const duplicateCount = normalized
                ? recent.filter((entry) => entry.normalized === normalized).length
                : 0;
            if (duplicateCount >= maxDuplicates) {
                historyByKey.set(key, recent);
                return { blocked: true, reason: "duplicate_spam" };
            }

            recent.push({ ts: now, normalized });
            historyByKey.set(key, recent);
            return { blocked: false };
        }
    };
}

/**
 * Rejects repeated or flooding submissions with 429 and a stable errorKey.
 *
 * @param {import("express").Response} res - Express response.
 * @param {ReturnType<typeof createSpamFloodGuard>} spamGuard - Guard instance.
 * @param {string|null|undefined} userId - Acting user UUID.
 * @param {string} scope - Surface scope (e.g. "posts", "comments", "messages").
 * @param {string} rawText - Submitted text.
 * @returns {boolean} True when a 429 response was written.
 */
function rejectSpamFlood(res, spamGuard, userId, scope, rawText) {
    const result = spamGuard.checkAndRecord(userId, scope, rawText);
    if (!result.blocked) {
        return false;
    }

    res.status(SPAM_FLOOD_STATUS).json({
        error: SPAM_DETECTED_MESSAGE,
        errorKey: SPAM_DETECTED_ERROR_KEY
    });
    return true;
}

module.exports = {
    SPAM_DETECTED_ERROR_KEY,
    SPAM_DETECTED_MESSAGE,
    rejectBlockedContent,
    createSpamFloodGuard,
    rejectSpamFlood
};
