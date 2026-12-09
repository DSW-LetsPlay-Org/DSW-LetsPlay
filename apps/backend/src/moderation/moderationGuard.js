const {
    MODERATION_ACTIONS,
    INAPPROPRIATE_CONTENT_ERROR_KEY,
    INAPPROPRIATE_CONTENT_MESSAGE
} = require("./contentModerator");

const BLOCKED_CONTENT_STATUS = 400;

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

module.exports = {
    rejectBlockedContent
};
