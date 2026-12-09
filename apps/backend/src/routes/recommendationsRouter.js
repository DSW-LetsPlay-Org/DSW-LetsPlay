const express = require("express");
const { createRequireSession } = require("../auth/authMiddleware");

/**
 * Creates the Express router for deterministic user and videogame recommendations.
 *
 * @param {{ findActiveSessionUser: Function }} authRepository - Session auth repository.
 * @param {{ getRecommendations: Function }} recommendationsRepository - Recommendations repository.
 * @returns {import("express").Router} Configured Express router.
 */
function createRecommendationsRouter(authRepository, recommendationsRepository) {
    const router = express.Router();
    const requireSession = createRequireSession(authRepository);

    router.get("/", requireSession, async (req, res, next) => {
        try {
            const recommendations = await recommendationsRepository.getRecommendations(
                req.currentUser.id_user
            );
            res.status(200).json(recommendations);
        } catch (error) {
            next(error);
        }
    });

    return router;
}

module.exports = {
    createRecommendationsRouter
};
