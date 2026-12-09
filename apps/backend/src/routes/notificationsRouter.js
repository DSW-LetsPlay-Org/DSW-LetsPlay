const express = require("express");
const { createRequireSession } = require("../auth/authMiddleware");

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const DEFAULT_LIMIT = 30;
const MAX_LIMIT = 50;

/**
 * Creates the Express router for social notifications (RF-115, RF-116, CU-37, CU-38).
 *
 * @param {{ findActiveSessionUser: Function }} authRepository - Session auth repository.
 * @param {object} notificationsRepository - Notifications repository.
 * @returns {import("express").Router} Configured Express router.
 */
function createNotificationsRouter(authRepository, notificationsRepository) {
    const router = express.Router();
    const requireSession = createRequireSession(authRepository);

    router.use(requireSession);

    router.get("/", async (req, res, next) => {
        try {
            const rawLimit = Number.parseInt(String(req.query.limit ?? DEFAULT_LIMIT), 10);
            const rawOffset = Number.parseInt(String(req.query.offset ?? 0), 10);
            const limit = Number.isFinite(rawLimit) && rawLimit > 0
                ? Math.min(rawLimit, MAX_LIMIT)
                : DEFAULT_LIMIT;
            const offset = Number.isFinite(rawOffset) && rawOffset >= 0 ? rawOffset : 0;

            const result = await notificationsRepository.listNotifications(
                req.currentUser.id_user,
                { limit, offset }
            );
            res.status(200).json(result);
        } catch (error) {
            next(error);
        }
    });

    router.patch("/read-all", async (req, res, next) => {
        try {
            const result = await notificationsRepository.markAllAsRead(req.currentUser.id_user);
            res.status(200).json(result);
        } catch (error) {
            next(error);
        }
    });

    router.patch("/:notificationId/read", async (req, res, next) => {
        try {
            const { notificationId } = req.params;
            if (!UUID_REGEX.test(notificationId)) {
                res.status(400).json({ error: "Invalid notification id" });
                return;
            }

            const notification = await notificationsRepository.markAsRead(
                notificationId,
                req.currentUser.id_user
            );
            if (!notification) {
                res.status(404).json({ error: "Notification not found" });
                return;
            }
            res.status(200).json({ notification });
        } catch (error) {
            next(error);
        }
    });

    return router;
}

module.exports = {
    createNotificationsRouter
};
