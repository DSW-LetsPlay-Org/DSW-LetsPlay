const path = require("node:path");
const { createPrismaClient } = require("./db/prisma");
const { createVideogameRepository } = require("./repositories/videogameRepository");
const { createCommentRepository } = require("./repositories/commentRepository");
const { createReportRepository } = require("./repositories/reportRepository");
const { createLfgRepository } = require("./repositories/lfgRepository");
const { createAuthRepository } = require("./repositories/authRepository");
const { createGamerPreferencesRepository } = require("./repositories/gamerPreferencesRepository");
const { createFollowsRepository } = require("./repositories/followsRepository");
const { createBlocksRepository } = require("./repositories/blocksRepository");
const { createMessagesRepository } = require("./repositories/messagesRepository");
const { createPostRepository } = require("./repositories/postRepository");
const { createFeedRepository } = require("./repositories/feedRepository");
const { createProfileRepository } = require("./repositories/profileRepository");
const { createSearchRepository } = require("./repositories/searchRepository");
const { createUserReviewsRepository } = require("./repositories/userReviewsRepository");
const { createRecommendationsRepository } = require("./repositories/recommendationsRepository");
const { createCommunitiesRepository } = require("./repositories/communitiesRepository");
const { createNotificationsRepository } = require("./repositories/notificationsRepository");
const { createMessageHub } = require("./realtime/messageHub");
const { createErrorLogger } = require("./logging/errorLogger");
const { cleanupOrphanUploads } = require("./storage/orphanUploadCleaner");
const { createApp, resolveAllowedOrigins } = require("./app");

/**
 * Starts the HTTP server using environment configuration.
 *
 * @returns {import("http").Server} Running HTTP server instance.
 */
function startServer() {
    const port = Number(process.env.PORT) || 3001;
    const prisma = createPrismaClient();
    const videogameRepository = createVideogameRepository(prisma);
    const commentRepository = createCommentRepository(prisma);
    const reportRepository = createReportRepository(prisma);
    const lfgRepository = createLfgRepository(prisma);
    const authRepository = createAuthRepository(prisma);
    const gamerPreferencesRepository = createGamerPreferencesRepository(prisma);
    const followsRepository = createFollowsRepository(prisma);
    const blocksRepository = createBlocksRepository(prisma);
    const messagesRepository = createMessagesRepository(prisma);
    const postRepository = createPostRepository(prisma);
    const feedRepository = createFeedRepository(prisma);
    const profileRepository = createProfileRepository(prisma);
    const searchRepository = createSearchRepository(prisma);
    const userReviewsRepository = createUserReviewsRepository(prisma);
    const recommendationsRepository = createRecommendationsRepository(prisma);
    const communitiesRepository = createCommunitiesRepository(prisma);
    const notificationsRepository = createNotificationsRepository(prisma);
    const errorLogger = createErrorLogger({ logDir: process.env.LOG_DIR });
    const messageHub = createMessageHub({
        authRepository,
        allowedOrigin: resolveAllowedOrigins()
    });
    const app = createApp({
        videogameRepository,
        commentRepository,
        reportRepository,
        lfgRepository,
        authRepository,
        gamerPreferencesRepository,
        followsRepository,
        blocksRepository,
        messagesRepository,
        postRepository,
        feedRepository,
        profileRepository,
        searchRepository,
        userReviewsRepository,
        recommendationsRepository,
        communitiesRepository,
        notificationsRepository,
        errorLogger,
        messageHub
    });

    process.on("unhandledRejection", (reason) => {
        errorLogger.logProcessFatal("unhandledRejection", reason);
    });
    process.on("uncaughtException", (error) => {
        errorLogger.logProcessFatal("uncaughtException", error);
    });

    const server = app.listen(port, () => {
        console.log(`Backend server listening on port ${port}`);
    });
    server.on("upgrade", messageHub.handleUpgrade);

    const uploadsDir = path.resolve(__dirname, "..", "uploads");
    const ORPHAN_CLEANUP_INTERVAL_MS = 6 * 60 * 60 * 1000;
    const cleanupTimer = setInterval(() => {
        cleanupOrphanUploads(prisma, uploadsDir).catch((error) => {
            errorLogger.logProcessFatal("orphanUploadCleanup", error);
        });
    }, ORPHAN_CLEANUP_INTERVAL_MS);
    cleanupTimer.unref();

    return server;
}

if (require.main === module) {
    startServer();
}

module.exports = {
    startServer
};
