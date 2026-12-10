const express = require("express");
const { createRequireSession } = require("../auth/authMiddleware");
const {
    MODERATION_ACTIONS,
    INAPPROPRIATE_CONTENT_ERROR_KEY,
    INAPPROPRIATE_CONTENT_MESSAGE,
    analyzeContent,
    createAutoReportHelper
} = require("../moderation/contentModerator");

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const VALID_PLAY_STYLES = new Set(["CASUAL", "COMPETITIVE", "COOPERATIVE", "INDIFFERENT"]);
const MIN_SPOTS = 1;
const MAX_SPOTS = 16;
const MIN_DESCRIPTION_LENGTH = 10;
const MAX_DESCRIPTION_LENGTH = 500;
const MAX_PLATFORM_LENGTH = 50;
const TIME_SCHEDULE_REGEX = /^(?:[01]\d|2[0-3]):[0-5]\d(?:\s*-\s*(?:[01]\d|2[0-3]):[0-5]\d)?$/;

/**
 * Creates the Express router for LFG matchmaking and posts endpoints.
 *
 * @param {{
 *   findCompatiblePlayers: Function,
 *   findOpenLfgPosts: Function,
 *   createLfgPost: Function
 * }} lfgRepository - LFG repository instance.
 * @param {object} [authRepository] - Optional auth repository for session checks.
 * @param {{ createReport?: Function }} [reportRepository] - Optional report repository.
 * @returns {import("express").Router} Configured Express router.
 */
function createLfgRouter(lfgRepository, authRepository, reportRepository) {
    const router = express.Router();
    const autoReport = createAutoReportHelper(reportRepository);
    const requireSession = authRepository ? createRequireSession(authRepository) : null;

    const findPlayers = async (req, res, next) => {
      try {
        const { userId, gameId, platform, availability, style, onlyAvailable } = req.query;

        if (userId !== undefined && userId !== "" && (typeof userId !== "string" || !UUID_REGEX.test(userId))) {
            res.status(400).json({ error: "Invalid user id" });
            return;
        }

        if (gameId !== undefined && gameId !== "" && (typeof gameId !== "string" || !UUID_REGEX.test(gameId))) {
            res.status(400).json({ error: "Invalid game id" });
            return;
        }

        let normalizedStyle;
        if (style !== undefined && style !== "") {
            if (typeof style !== "string" || !VALID_PLAY_STYLES.has(style.trim().toUpperCase())) {
                res.status(400).json({ error: "Invalid play style" });
                return;
            }
            normalizedStyle = style.trim().toUpperCase();
        }

        const result = await lfgRepository.findCompatiblePlayers({
            userId: req.currentUser?.id_user || userId || undefined,
            gameId: gameId || undefined,
            platform: typeof platform === "string" && platform.trim() ? platform.trim() : undefined,
            availability: typeof availability === "string" && availability.trim() ? availability.trim() : undefined,
            style: normalizedStyle,
            onlyAvailable: onlyAvailable === "true" || onlyAvailable === true
        });

        res.status(200).json(result);
      } catch (error) {
        next(error);
      }
    };

    if (requireSession) {
        router.get("/players", requireSession, findPlayers);
    } else {
        router.get("/players", findPlayers);
    }

    const findPosts = async (req, res, next) => {
      try {
        const { gameId, platform } = req.query;

        if (gameId !== undefined && gameId !== "" && (typeof gameId !== "string" || !UUID_REGEX.test(gameId))) {
            res.status(400).json({ error: "Invalid game id" });
            return;
        }

        const posts = await lfgRepository.findOpenLfgPosts({
            ...(req.currentUser ? { viewerId: req.currentUser.id_user } : {}),
            gameId: gameId || undefined,
            platform: typeof platform === "string" && platform.trim() ? platform.trim() : undefined
        });

        res.status(200).json({ posts });
      } catch (error) {
        next(error);
      }
    };

    if (requireSession) {
        router.get("/posts", requireSession, findPosts);
    } else {
        router.get("/posts", findPosts);
    }

    const createPost = async (req, res, next) => {
      try {
        const {
            userId,
            videogameId,
            platform,
            spotsAvailable,
            scheduledTime,
            description,
            acceptsBeginners
        } = req.body || {};

        if (userId !== undefined && userId !== null && (typeof userId !== "string" || !UUID_REGEX.test(userId))) {
            res.status(400).json({ error: "Invalid user id" });
            return;
        }

        if (typeof videogameId !== "string" || !UUID_REGEX.test(videogameId)) {
            res.status(400).json({ error: "Invalid videogame id" });
            return;
        }

        if (typeof platform !== "string" || platform.trim().length === 0) {
            res.status(400).json({ error: "Platform is required" });
            return;
        }

        const trimmedPlatform = platform.trim();
        if (trimmedPlatform.length > MAX_PLATFORM_LENGTH) {
            res.status(400).json({ error: "Platform must be 50 characters or fewer" });
            return;
        }

        const parsedSpots = Number(spotsAvailable);
        if (!Number.isInteger(parsedSpots) || parsedSpots < MIN_SPOTS || parsedSpots > MAX_SPOTS) {
            res.status(400).json({ error: "Spots available must be an integer between 1 and 16" });
            return;
        }

        if (typeof scheduledTime !== "string" || scheduledTime.trim().length === 0) {
            res.status(400).json({ error: "Scheduled time is required" });
            return;
        }

        const normalizedScheduledTime = scheduledTime.trim().replace(/\s*-\s*/, "-");
        if (!TIME_SCHEDULE_REGEX.test(normalizedScheduledTime)) {
            res.status(400).json({ error: "scheduledTime must be a valid time or time range (HH:MM or HH:MM-HH:MM)" });
            return;
        }

        if (typeof description !== "string") {
            res.status(400).json({ error: "Description is required" });
            return;
        }

        const trimmedDescription = description.trim();
        if (trimmedDescription.length < MIN_DESCRIPTION_LENGTH || trimmedDescription.length > MAX_DESCRIPTION_LENGTH) {
            res.status(400).json({ error: "Description must be between 10 and 500 characters" });
            return;
        }

        const analysis = analyzeContent(trimmedDescription);
        if (analysis.action === MODERATION_ACTIONS.BLOCK) {
            res.status(400).json({
                error: INAPPROPRIATE_CONTENT_MESSAGE,
                errorKey: INAPPROPRIATE_CONTENT_ERROR_KEY
            });
            return;
        }

        const post = await lfgRepository.createLfgPost({
            userId: req.currentUser?.id_user || userId || undefined,
            videogameId,
            platform: trimmedPlatform,
            spotsAvailable: parsedSpots,
            scheduledTime: normalizedScheduledTime,
            description: trimmedDescription,
            acceptsBeginners: acceptsBeginners === undefined ? true : Boolean(acceptsBeginners)
        });

        if (!post) {
            res.status(404).json({ error: "Videogame not found" });
            return;
        }

        if (analysis.action === MODERATION_ACTIONS.FLAG) {
            await autoReport.recordFlaggedContent({
                reporterId: post.id_user || req.currentUser?.id_user || userId || undefined,
                contentType: "POST",
                reportedContentId: post.id_lfg,
                analysis,
                contextLabel: "LFG post"
            });
        }

        res.status(201).json({ post });
      } catch (error) {
        next(error);
      }
    };

    if (requireSession) {
        router.post("/posts", requireSession, createPost);
    } else {
        router.post("/posts", createPost);
    }

    return router;
}

module.exports = {
    TIME_SCHEDULE_REGEX,
    createLfgRouter
};
