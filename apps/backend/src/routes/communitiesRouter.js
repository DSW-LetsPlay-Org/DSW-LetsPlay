const express = require("express");
const { createRequireSession } = require("../auth/authMiddleware");
const { analyzeContent } = require("../moderation/contentModerator");
const { rejectBlockedContent } = require("../moderation/moderationGuard");

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 50;
const MAX_NAME_LENGTH = 150;
const MAX_DESCRIPTION_LENGTH = 2000;
const MAX_RULES_LENGTH = 2000;
const MAX_IMAGE_URL_LENGTH = 500;
const MIN_COMMUNITY_VIDEOGAMES = 1;
const MAX_COMMUNITY_VIDEOGAMES = 5;
const VALID_COMMUNITY_TYPES = new Set(["PUBLIC", "PRIVATE"]);

/**
 * Validates and normalizes the create/update community payload (RF-41..45, RF-84, RF-85).
 *
 * @param {object} body - Raw request body.
 * @returns {{ value: object }|{ error: string }} Validation result.
 */
function parseCommunityPayload(body) {
    const { name, description, type, rules, imageUrl, videogameIds } = body || {};

    const trimmedName = typeof name === "string" ? name.trim() : "";
    if (trimmedName.length === 0 || trimmedName.length > MAX_NAME_LENGTH) {
        return {
            error: "Community name must be between 1 and 150 characters",
            errorKey: "communityNameRequired"
        };
    }

    const trimmedDescription = typeof description === "string" ? description.trim() : "";
    if (trimmedDescription.length === 0 || trimmedDescription.length > MAX_DESCRIPTION_LENGTH) {
        return {
            error: "Community description must be between 1 and 2000 characters",
            errorKey: "communityDescriptionRequired"
        };
    }

    if (typeof type !== "string" || !VALID_COMMUNITY_TYPES.has(type)) {
        return { error: "Community type must be PUBLIC or PRIVATE" };
    }

    let normalizedRules = null;
    if (rules !== undefined && rules !== null) {
        if (typeof rules !== "string") {
            return { error: "Invalid community rules" };
        }
        const trimmedRules = rules.trim();
        if (trimmedRules.length > MAX_RULES_LENGTH) {
            return { error: "Community rules must be 2000 characters or fewer" };
        }
        normalizedRules = trimmedRules === "" ? null : trimmedRules;
    }

    let normalizedImageUrl = null;
    if (imageUrl !== undefined && imageUrl !== null) {
        if (typeof imageUrl !== "string") {
            return { error: "Invalid community image URL" };
        }
        const trimmedUrl = imageUrl.trim();
        if (trimmedUrl.length > MAX_IMAGE_URL_LENGTH) {
            return { error: "Community image URL must be 500 characters or fewer" };
        }
        normalizedImageUrl = trimmedUrl === "" ? null : trimmedUrl;
    }

    if (!Array.isArray(videogameIds)) {
        return {
            error: "Between 1 and 5 valid videogames are required",
            errorKey: "communityGamesRange"
        };
    }
    const uniqueGameIds = Array.from(
        new Set(videogameIds.filter((id) => typeof id === "string" && UUID_REGEX.test(id)))
    );
    if (
        uniqueGameIds.length !== videogameIds.length
        || uniqueGameIds.length < MIN_COMMUNITY_VIDEOGAMES
        || uniqueGameIds.length > MAX_COMMUNITY_VIDEOGAMES
    ) {
        return {
            error: "Between 1 and 5 valid videogames are required",
            errorKey: "communityGamesRange"
        };
    }

    return {
        value: {
            name: trimmedName,
            description: trimmedDescription,
            type,
            rules: normalizedRules,
            imageUrl: normalizedImageUrl,
            videogameIds: uniqueGameIds
        }
    };
}

/**
 * Parses pagination query parameters safely.
 *
 * @param {object} query - Express request query.
 * @returns {{ limit: number, offset: number }|null} Bounded pagination or null when invalid.
 */
function parsePagination(query) {
    const parseIntParam = (value, fallback) => {
        if (value === undefined) {
            return fallback;
        }
        if (typeof value !== "string" || !/^\d+$/.test(value)) {
            return null;
        }
        return Number(value);
    };
    const limit = parseIntParam(query.limit, DEFAULT_LIMIT);
    const offset = parseIntParam(query.offset, 0);
    if (limit === null || offset === null || limit < 1 || !Number.isSafeInteger(offset)) {
        return null;
    }
    return { limit: Math.min(limit, MAX_LIMIT), offset };
}

/**
 * Creates the Express router for communities and community posts.
 *
 * @param {{ findActiveSessionUser: Function }} authRepository - Session auth repository.
 * @param {object} communitiesRepository - Communities repository.
 * @returns {import("express").Router} Configured Express router.
 */
function createCommunitiesRouter(authRepository, communitiesRepository) {
    const router = express.Router();
    const requireSession = createRequireSession(authRepository);

    router.use(requireSession);

    router.get("/", async (req, res, next) => {
        try {
            const communities = await communitiesRepository.listCommunities(req.currentUser.id_user);
            res.status(200).json({ communities });
        } catch (error) {
            next(error);
        }
    });

    router.get("/:communityId", async (req, res, next) => {
        try {
            const { communityId } = req.params;
            if (!UUID_REGEX.test(communityId)) {
                res.status(400).json({ error: "Invalid community id" });
                return;
            }
            const result = await communitiesRepository.findCommunityById(
                communityId,
                req.currentUser.id_user
            );
            if (!result) {
                res.status(404).json({ error: "Community not found" });
                return;
            }
            res.status(200).json(result);
        } catch (error) {
            next(error);
        }
    });

    router.get("/:communityId/posts", async (req, res, next) => {
        try {
            const { communityId } = req.params;
            if (!UUID_REGEX.test(communityId)) {
                res.status(400).json({ error: "Invalid community id" });
                return;
            }
            const pagination = parsePagination(req.query);
            if (!pagination) {
                res.status(400).json({ error: "Invalid pagination" });
                return;
            }
            const result = await communitiesRepository.listCommunityPosts(
                communityId,
                req.currentUser.id_user,
                pagination
            );
            if (!result) {
                res.status(404).json({ error: "Community not found" });
                return;
            }
            res.status(200).json(result);
        } catch (error) {
            next(error);
        }
    });

    router.post("/:communityId/join", async (req, res, next) => {
        try {
            const { communityId } = req.params;
            if (!UUID_REGEX.test(communityId)) {
                res.status(400).json({ error: "Invalid community id" });
                return;
            }
            const result = await communitiesRepository.joinPublicCommunity(
                communityId,
                req.currentUser.id_user
            );
            if (!result) {
                res.status(404).json({ error: "Community not found" });
                return;
            }
            if ("error" in result && result.error === "PRIVATE_COMMUNITY") {
                res.status(403).json({ error: "Private communities require approval to join" });
                return;
            }
            res.status(200).json(result);
        } catch (error) {
            next(error);
        }
    });

    router.post("/", async (req, res, next) => {
        try {
            const parsed = parseCommunityPayload(req.body);
            if (parsed.error) {
                res.status(400).json({ error: parsed.error, errorKey: parsed.errorKey });
                return;
            }

            const combinedText = [
                parsed.value.name,
                parsed.value.description,
                parsed.value.rules || ""
            ].join("\n");
            const analysis = analyzeContent(combinedText);
            if (rejectBlockedContent(res, analysis)) {
                return;
            }

            const result = await communitiesRepository.createCommunity(
                req.currentUser.id_user,
                parsed.value
            );
            if ("error" in result && result.error === "INVALID_VIDEOGAMES") {
                res.status(400).json({
                    error: "Selected videogames must exist and be active",
                    errorKey: "communityInvalidGames"
                });
                return;
            }
            res.status(201).json(result);
        } catch (error) {
            next(error);
        }
    });

    router.put("/:communityId", async (req, res, next) => {
        try {
            const { communityId } = req.params;
            if (!UUID_REGEX.test(communityId)) {
                res.status(400).json({ error: "Invalid community id" });
                return;
            }
            const parsed = parseCommunityPayload(req.body);
            if (parsed.error) {
                res.status(400).json({ error: parsed.error, errorKey: parsed.errorKey });
                return;
            }

            const combinedText = [
                parsed.value.name,
                parsed.value.description,
                parsed.value.rules || ""
            ].join("\n");
            const analysis = analyzeContent(combinedText);
            if (rejectBlockedContent(res, analysis)) {
                return;
            }

            const result = await communitiesRepository.updateCommunity(
                communityId,
                req.currentUser.id_user,
                parsed.value
            );
            if (!result) {
                res.status(404).json({ error: "Community not found" });
                return;
            }
            if ("error" in result) {
                if (result.error === "FORBIDDEN") {
                    res.status(403).json({ error: "Only community administrators can edit this community" });
                    return;
                }
                if (result.error === "INVALID_VIDEOGAMES") {
                    res.status(400).json({ error: "Selected videogames must exist and be active" });
                    return;
                }
            }
            res.status(200).json(result);
        } catch (error) {
            next(error);
        }
    });

    router.delete("/:communityId", async (req, res, next) => {
        try {
            const { communityId } = req.params;
            if (!UUID_REGEX.test(communityId)) {
                res.status(400).json({ error: "Invalid community id" });
                return;
            }

            const result = await communitiesRepository.deleteCommunity(
                communityId,
                req.currentUser.id_user
            );
            if (!result) {
                res.status(404).json({ error: "Community not found" });
                return;
            }
            if ("error" in result && result.error === "FORBIDDEN") {
                res.status(403).json({ error: "Only community administrators can delete this community" });
                return;
            }
            res.status(200).json(result);
        } catch (error) {
            next(error);
        }
    });

    router.post("/:communityId/requests", async (req, res, next) => {
        try {
            const { communityId } = req.params;
            if (!UUID_REGEX.test(communityId)) {
                res.status(400).json({ error: "Invalid community id" });
                return;
            }

            const message = typeof req.body?.message === "string" ? req.body.message : null;
            const result = await communitiesRepository.requestJoinPrivateCommunity(
                communityId,
                req.currentUser.id_user,
                message
            );
            if (!result) {
                res.status(404).json({ error: "Community not found" });
                return;
            }
            if ("error" in result) {
                if (result.error === "PUBLIC_COMMUNITY") {
                    res.status(400).json({ error: "Public communities allow direct join" });
                    return;
                }
                if (result.error === "ALREADY_MEMBER") {
                    res.status(409).json({ error: "Already a member of this community" });
                    return;
                }
                if (result.error === "ALREADY_REQUESTED") {
                    res.status(409).json({ error: "Join request already pending" });
                    return;
                }
            }
            res.status(201).json(result);
        } catch (error) {
            next(error);
        }
    });

    router.delete("/:communityId/requests", async (req, res, next) => {
        try {
            const { communityId } = req.params;
            if (!UUID_REGEX.test(communityId)) {
                res.status(400).json({ error: "Invalid community id" });
                return;
            }

            const result = await communitiesRepository.cancelJoinRequest(
                communityId,
                req.currentUser.id_user
            );
            if (!result) {
                res.status(404).json({ error: "Pending join request not found" });
                return;
            }
            res.status(200).json(result);
        } catch (error) {
            next(error);
        }
    });

    router.get("/:communityId/requests", async (req, res, next) => {
        try {
            const { communityId } = req.params;
            if (!UUID_REGEX.test(communityId)) {
                res.status(400).json({ error: "Invalid community id" });
                return;
            }

            const result = await communitiesRepository.listJoinRequests(
                communityId,
                req.currentUser.id_user
            );
            if (!result) {
                res.status(404).json({ error: "Community not found" });
                return;
            }
            if ("error" in result && result.error === "FORBIDDEN") {
                res.status(403).json({ error: "Only community administrators can view join requests" });
                return;
            }
            res.status(200).json(result);
        } catch (error) {
            next(error);
        }
    });

    router.patch("/:communityId/requests/:requestId", async (req, res, next) => {
        try {
            const { communityId, requestId } = req.params;
            if (!UUID_REGEX.test(communityId) || !UUID_REGEX.test(requestId)) {
                res.status(400).json({ error: "Invalid identifier" });
                return;
            }

            const action = req.body?.action;
            if (action !== "accept" && action !== "reject") {
                res.status(400).json({ error: "action must be accept or reject" });
                return;
            }

            const adminComment = typeof req.body?.admin_comment === "string"
                ? req.body.admin_comment
                : null;
            const result = await communitiesRepository.resolveJoinRequest(
                communityId,
                requestId,
                req.currentUser.id_user,
                action,
                adminComment
            );
            if (!result) {
                res.status(404).json({ error: "Join request not found" });
                return;
            }
            if ("error" in result) {
                if (result.error === "FORBIDDEN") {
                    res.status(403).json({ error: "Only community administrators can resolve join requests" });
                    return;
                }
                if (result.error === "ALREADY_RESOLVED") {
                    res.status(409).json({ error: "Join request has already been resolved" });
                    return;
                }
            }
            res.status(200).json(result);
        } catch (error) {
            next(error);
        }
    });

    return router;
}

module.exports = {
    createCommunitiesRouter
};
