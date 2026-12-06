const express = require("express");
const { createRequireSession } = require("../auth/authMiddleware");
const {
    MODERATION_ACTIONS,
    INAPPROPRIATE_CONTENT_ERROR_KEY,
    INAPPROPRIATE_CONTENT_MESSAGE,
    analyzeContent,
    createAutoReportHelper
} = require("../moderation/contentModerator");

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_VISIBLE_NAME_LENGTH = 100;
const MAX_BIO_LENGTH = 500;
const MAX_AVATAR_URL_LENGTH = 500;
const MIN_VIDEOGAME_SELECTIONS = 1;
const MAX_VIDEOGAME_SELECTIONS = 5;

/**
 * Validates that an optional avatar URL is either a safe local upload path
 * or an http/https URL within the database column limit.
 *
 * @param {string} avatarUrl - Trimmed avatar URL.
 * @returns {boolean} True when empty or valid.
 */
function isValidAvatarUrl(avatarUrl) {
    if (avatarUrl === "") {
        return true;
    }
    if (avatarUrl.length > MAX_AVATAR_URL_LENGTH) {
        return false;
    }
    if (avatarUrl.startsWith("/uploads/") && !avatarUrl.includes("..")) {
        return true;
    }
    try {
        const parsed = new URL(avatarUrl);
        return parsed.protocol === "http:" || parsed.protocol === "https:";
    } catch {
        return false;
    }
}

/**
 * Parses and validates the profile update request body.
 *
 * @param {unknown} body - Raw request body.
 * @returns {{ visibleName: string, bio: string, avatarUrl: string, selectedVideogames: string[] } | { error: string }}
 * Validated profile data or an error descriptor.
 */
function parseProfilePayload(body) {
    if (!body || typeof body !== "object") {
        return { error: "Invalid profile payload" };
    }

    const visibleName = typeof body.visibleName === "string" ? body.visibleName.trim() : "";
    if (visibleName === "" || visibleName.length > MAX_VISIBLE_NAME_LENGTH) {
        return { error: "Visible name must be between 1 and 100 characters" };
    }

    if (body.bio !== undefined && typeof body.bio !== "string") {
        return { error: "Bio must be a string" };
    }
    const bio = typeof body.bio === "string" ? body.bio.trim() : "";
    if (bio.length > MAX_BIO_LENGTH) {
        return { error: "Bio cannot exceed 500 characters" };
    }

    if (body.avatarUrl !== undefined && typeof body.avatarUrl !== "string") {
        return { error: "Avatar URL must be a string" };
    }
    const avatarUrl = typeof body.avatarUrl === "string" ? body.avatarUrl.trim() : "";
    if (!isValidAvatarUrl(avatarUrl)) {
        return { error: "Invalid avatar URL" };
    }

    if (!Array.isArray(body.selectedVideogames)) {
        return { error: "selectedVideogames must be an array" };
    }

    const uniqueIds = [];
    for (const rawId of body.selectedVideogames) {
        if (typeof rawId !== "string" || !UUID_REGEX.test(rawId)) {
            return { error: "Each selected videogame must be a valid UUID" };
        }
        const normalized = rawId.toLowerCase();
        if (!uniqueIds.includes(normalized)) {
            uniqueIds.push(normalized);
        }
    }

    if (
        uniqueIds.length < MIN_VIDEOGAME_SELECTIONS
        || uniqueIds.length > MAX_VIDEOGAME_SELECTIONS
    ) {
        return { error: "You must select between 1 and 5 videogames" };
    }

    return {
        visibleName,
        bio,
        avatarUrl,
        selectedVideogames: uniqueIds
    };
}

/**
 * Creates the Express router for the signed-in account's profile (/api/me/profile).
 *
 * @param {{ findActiveSessionUser: Function }} authRepository - Auth repository instance.
 * @param {{ findProfileByUserId: Function, updateProfile: Function }} profileRepository - Profile repository instance.
 * @param {{ createReport?: Function }} [reportRepository] - Optional report repository.
 * @returns {import("express").Router} Configured Express router.
 */
function createProfileRouter(authRepository, profileRepository, reportRepository) {
    const router = express.Router();
    const autoReport = createAutoReportHelper(reportRepository);
    const requireSession = createRequireSession(authRepository);

    router.get("/", requireSession, async (req, res, next) => {
        try {
            const profile = await profileRepository.findProfileByUserId(req.currentUser.id_user);
            if (profile === null) {
                res.status(404).json({ error: "Account not found" });
                return;
            }
            res.status(200).json({ profile });
        } catch (error) {
            next(error);
        }
    });

    router.put("/", requireSession, async (req, res, next) => {
        try {
            const parsed = parseProfilePayload(req.body);
            if ("error" in parsed) {
                res.status(400).json({ error: parsed.error });
                return;
            }

            const analysis = analyzeContent([
                { field: "visibleName", text: parsed.visibleName },
                { field: "bio", text: parsed.bio }
            ]);
            if (analysis.action === MODERATION_ACTIONS.BLOCK) {
                res.status(400).json({
                    error: INAPPROPRIATE_CONTENT_MESSAGE,
                    errorKey: INAPPROPRIATE_CONTENT_ERROR_KEY
                });
                return;
            }

            const result = await profileRepository.updateProfile(req.currentUser.id_user, parsed);
            if (result === null) {
                res.status(404).json({ error: "Account not found" });
                return;
            }
            if ("error" in result && result.error === "INVALID_VIDEOGAMES") {
                res.status(400).json({ error: "Selected videogames must belong to the active catalog" });
                return;
            }

            if (analysis.action === MODERATION_ACTIONS.FLAG) {
                await autoReport.recordFlaggedContent({
                    reporterId: req.currentUser.id_user,
                    contentType: "USER",
                    reportedContentId: req.currentUser.id_user,
                    analysis,
                    contextLabel: "Profile update"
                });
            }

            res.status(200).json({ profile: result });
        } catch (error) {
            next(error);
        }
    });

    return router;
}

module.exports = {
    createProfileRouter,
    parseProfilePayload,
    isValidAvatarUrl
};
