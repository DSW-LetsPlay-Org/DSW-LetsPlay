const path = require("node:path");
const express = require("express");
const swaggerUi = require("swagger-ui-express");
const { createOpenApiSpec } = require("./docs/openapi");
const { createVideogamesRouter } = require("./routes/videogamesRouter");
const { createCommentsRouter } = require("./routes/commentsRouter");
const { createReportsRouter } = require("./routes/reportsRouter");
const { createLfgRouter } = require("./routes/lfgRouter");
const { createUploadsRouter } = require("./routes/uploadsRouter");
const { createAuthRouter } = require("./routes/authRouter");
const { createGamerPreferencesRouter } = require("./routes/gamerPreferencesRouter");
const { createFollowsRouter } = require("./routes/followsRouter");
const { createBlocksRouter } = require("./routes/blocksRouter");
const { createPrivacyRouter } = require("./routes/privacyRouter");
const { createMessagesRouter } = require("./routes/messagesRouter");
const { createPostsRouter } = require("./routes/postsRouter");
const { createFeedRouter } = require("./routes/feedRouter");
const { createProfileRouter } = require("./routes/profileRouter");
const { createSearchRouter } = require("./routes/searchRouter");
const { createUserReviewsRouter } = require("./routes/userReviewsRouter");
const { createRecommendationsRouter } = require("./routes/recommendationsRouter");
const { createCommunitiesRouter } = require("./routes/communitiesRouter");
const { createNotificationsRouter } = require("./routes/notificationsRouter");
const {
    createRequireModerator,
    createOriginGuard,
    parseAllowedOrigins,
    applySecurityHeaders,
    createApiAbuseGuard
} = require("./auth/authMiddleware");
const { normalizeSameSite } = require("./auth/sessionCookie");

const DEFAULT_ALLOWED_ORIGIN = "http://localhost:5173";
const ALLOWED_CORS_METHODS = "GET, POST, PUT, PATCH, DELETE, OPTIONS";
const ALLOWED_CORS_HEADERS = "Content-Type";
const OPENAPI_SPEC_PATH = "/api/openapi.json";
const SWAGGER_DOCS_PATH = "/api/docs";
const SWAGGER_UI_OPTIONS = {
    customSiteTitle: "Let's Play API Docs",
    customCss: "",
    swaggerOptions: {
        url: OPENAPI_SPEC_PATH
    }
};

/**
 * Resolves the list of frontend origins allowed to access the API and WebSocket hub.
 * Wildcard entries are filtered out because credentialed CORS requires explicit origins.
 *
 * @returns {Array<string>} Configured origins or the local development origin.
 */
function resolveAllowedOrigins() {
    const configuredOrigins = parseAllowedOrigins(process.env.CORS_ORIGIN)
        .filter((origin) => origin !== "*");
    return configuredOrigins.length > 0 ? configuredOrigins : [DEFAULT_ALLOWED_ORIGIN];
}

/**
 * Resolves the primary frontend origin allowed to make state-changing and socket requests.
 *
 * @returns {string} Primary configured origin or the local development origin.
 */
function resolveAllowedOrigin() {
    return resolveAllowedOrigins()[0];
}

/**
 * Resolves session cookie security options from environment variables.
 * SameSite=None forces Secure because browsers reject non-Secure SameSite=None cookies.
 *
 * @returns {{ secureCookies: boolean, cookieSameSite: "Lax"|"Strict"|"None" }} Cookie options.
 */
function resolveCookieOptions() {
    const cookieSameSite = normalizeSameSite(process.env.COOKIE_SAME_SITE);
    const secureCookies = process.env.NODE_ENV === "production" || cookieSameSite === "None";
    return { secureCookies, cookieSameSite };
}

/**
 * Selects the Access-Control-Allow-Origin value for a request.
 *
 * @param {string|undefined} requestOrigin - Value of the incoming Origin header.
 * @param {Set<string>} allowedOriginSet - Allowed explicit origins.
 * @param {string} primaryOrigin - Default origin used when no Origin header is sent.
 * @returns {string|null} Exact origin to echo, or null when the origin is disallowed.
 */
function resolveResponseOrigin(requestOrigin, allowedOriginSet, primaryOrigin) {
    if (requestOrigin === undefined) {
        return primaryOrigin;
    }
    return allowedOriginSet.has(requestOrigin) ? requestOrigin : null;
}

/**
 * Creates CORS middleware supporting multiple explicit origins with credentials.
 *
 * @param {Array<string>} allowedOrigins - Non-empty list of allowed explicit origins.
 * @returns {import("express").RequestHandler} Express middleware.
 */
function createCorsMiddleware(allowedOrigins) {
    const allowedOriginSet = new Set(allowedOrigins);
    const primaryOrigin = allowedOrigins[0];

    return function corsMiddleware(req, res, next) {
        const responseOrigin = resolveResponseOrigin(
            req.headers.origin,
            allowedOriginSet,
            primaryOrigin
        );
        res.setHeader("Vary", "Origin");
        if (responseOrigin !== null && responseOrigin !== "*") {
            res.setHeader("Access-Control-Allow-Origin", responseOrigin);
            res.setHeader("Access-Control-Allow-Credentials", "true");
            res.setHeader("Access-Control-Allow-Methods", ALLOWED_CORS_METHODS);
            res.setHeader("Access-Control-Allow-Headers", ALLOWED_CORS_HEADERS);
        }

        if (req.method === "OPTIONS") {
            res.status(204).end();
            return;
        }

        next();
    };
}

/**
 * Resolves app dependencies while remaining retrocompatible with callers
 * that pass videogameRepository directly.
 *
 * @param {object} dependencies - Either a repositories object or videogameRepository.
 * @returns {object} Resolved repositories and optional middleware overrides.
 */
function resolveRepositories(dependencies) {
    if (dependencies && typeof dependencies === "object" && "videogameRepository" in dependencies) {
        return {
            videogameRepository: dependencies.videogameRepository,
            commentRepository: dependencies.commentRepository,
            reportRepository: dependencies.reportRepository,
            lfgRepository: dependencies.lfgRepository,
            authRepository: dependencies.authRepository,
            gamerPreferencesRepository: dependencies.gamerPreferencesRepository,
            followsRepository: dependencies.followsRepository,
            blocksRepository: dependencies.blocksRepository,
            messagesRepository: dependencies.messagesRepository,
            postRepository: dependencies.postRepository,
            feedRepository: dependencies.feedRepository,
            profileRepository: dependencies.profileRepository,
            searchRepository: dependencies.searchRepository,
            userReviewsRepository: dependencies.userReviewsRepository,
            recommendationsRepository: dependencies.recommendationsRepository,
            communitiesRepository: dependencies.communitiesRepository,
            notificationsRepository: dependencies.notificationsRepository,
            messageHub: dependencies.messageHub,
            requireModerator: dependencies.requireModerator,
            uploadDir: dependencies.uploadDir,
            maxWriteRequestsPerMinute: dependencies.maxWriteRequestsPerMinute,
            errorLogger: dependencies.errorLogger
        };
    }

    return {
        videogameRepository: dependencies,
        commentRepository: undefined,
        reportRepository: undefined,
        lfgRepository: undefined,
        authRepository: undefined,
        gamerPreferencesRepository: undefined,
        followsRepository: undefined,
        blocksRepository: undefined,
        messagesRepository: undefined,
        postRepository: undefined,
        feedRepository: undefined,
        profileRepository: undefined,
        searchRepository: undefined,
        userReviewsRepository: undefined,
        recommendationsRepository: undefined,
        communitiesRepository: undefined,
        messageHub: undefined,
        requireModerator: undefined,
        uploadDir: undefined
    };
}

/**
 * Creates the Express application with CORS, health check, videogame routes,
 * comment routes, report routes, LFG routes, upload routes, and error handler.
 *
 * @param {object} dependencies - Repositories object or videogameRepository.
 * @returns {import("express").Express} Configured Express app.
 */
function createApp(dependencies) {
    const {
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
        messageHub,
        requireModerator,
        uploadDir,
        maxWriteRequestsPerMinute,
        errorLogger
    } = resolveRepositories(dependencies);
    const configuredUploadDir = typeof process.env.UPLOAD_DIR === "string"
        ? process.env.UPLOAD_DIR.trim()
        : "";
    const defaultUploadDir = path.join(__dirname, "../uploads");
    const resolvedUploadDir = uploadDir || configuredUploadDir || defaultUploadDir;
    const app = express();
    const allowedOrigins = resolveAllowedOrigins();
    const { secureCookies, cookieSameSite } = resolveCookieOptions();

    app.disable("x-powered-by");
    app.set("trust proxy", 1);
    app.use(applySecurityHeaders);
    app.use(express.json({ limit: "1mb" }));
    app.use(createCorsMiddleware(allowedOrigins));
    const configuredWriteLimit = Number.parseInt(
        String(maxWriteRequestsPerMinute ?? process.env.API_WRITE_RATE_LIMIT ?? ""),
        10
    );
    app.use(
        "/api",
        createApiAbuseGuard(
            Number.isFinite(configuredWriteLimit) && configuredWriteLimit > 0
                ? { maxWriteRequestsPerMinute: configuredWriteLimit }
                : undefined
        )
    );

    app.get("/api/health", (_req, res) => {
        res.status(200).json({ ok: true });
    });

    const openApiSpec = createOpenApiSpec();
    app.get(OPENAPI_SPEC_PATH, (_req, res) => {
        res.status(200).json(openApiSpec);
    });
    app.get(SWAGGER_DOCS_PATH, (req, res, next) => {
        const requestPath = req.originalUrl.split("?")[0];
        if (requestPath === SWAGGER_DOCS_PATH) {
            const queryIndex = req.originalUrl.indexOf("?");
            const querySuffix = queryIndex >= 0 ? req.originalUrl.slice(queryIndex) : "";
            res.redirect(301, `${SWAGGER_DOCS_PATH}/${querySuffix}`);
            return;
        }
        next();
    });
    app.use(
        SWAGGER_DOCS_PATH,
        swaggerUi.serve,
        swaggerUi.setup(null, SWAGGER_UI_OPTIONS)
    );

    app.use(
        "/api/videogames",
        createVideogamesRouter(videogameRepository, authRepository, reportRepository)
    );

    if (commentRepository) {
        const commentsRouter = createCommentsRouter(
            commentRepository,
            authRepository,
            reportRepository,
            notificationsRepository
        );
        if (authRepository) {
            app.use("/api/posts", createOriginGuard(allowedOrigins), commentsRouter);
        } else {
            app.use("/api/posts", commentsRouter);
        }
    }

    if (authRepository) {
        const originGuard = createOriginGuard(allowedOrigins);
        app.use(
            "/api/auth",
            originGuard,
            createAuthRouter(authRepository, { secureCookies, cookieSameSite, reportRepository })
        );
        app.use(
            "/api/me/gamer-preferences",
            originGuard,
            createGamerPreferencesRouter(authRepository, gamerPreferencesRepository)
        );
        if (userReviewsRepository) {
            app.use(
                "/api/users",
                originGuard,
                createUserReviewsRouter(authRepository, userReviewsRepository)
            );
        }
        if (followsRepository) {
            const followsRouter = createFollowsRouter(
                authRepository,
                followsRepository,
                notificationsRepository
            );
            app.use("/api/users", originGuard, followsRouter);
            app.use(
                "/api/me/privacy",
                originGuard,
                createPrivacyRouter(authRepository, followsRepository)
            );
        }
        if (blocksRepository) {
            app.use(
                "/api",
                originGuard,
                createBlocksRouter(authRepository, blocksRepository)
            );
        }
        if (messagesRepository) {
            app.use(
                "/api/messages",
                originGuard,
                createMessagesRouter(authRepository, messagesRepository, messageHub)
            );
        }
        if (postRepository) {
            app.use(
                "/api/posts",
                originGuard,
                createPostsRouter(
                    postRepository,
                    authRepository,
                    reportRepository,
                    notificationsRepository
                )
            );
        }
        if (feedRepository) {
            app.use("/api/feed", createFeedRouter(feedRepository, authRepository));
        }
        if (profileRepository) {
            app.use(
                "/api/me/profile",
                originGuard,
                createProfileRouter(authRepository, profileRepository, reportRepository)
            );
        }
        if (searchRepository) {
            app.use("/api/search", createSearchRouter(searchRepository, authRepository));
        }
        if (recommendationsRepository) {
            app.use(
                "/api/recommendations",
                createRecommendationsRouter(authRepository, recommendationsRepository)
            );
        }
        if (communitiesRepository) {
            app.use(
                "/api/communities",
                originGuard,
                createCommunitiesRouter(authRepository, communitiesRepository)
            );
        }
        if (notificationsRepository) {
            app.use(
                "/api/notifications",
                originGuard,
                createNotificationsRouter(authRepository, notificationsRepository)
            );
        }
    }

    if (reportRepository) {
        const resolvedRequireModerator = requireModerator || createRequireModerator(authRepository);
        const reportsRouter = createReportsRouter(
            reportRepository,
            resolvedRequireModerator,
            authRepository
        );
        if (authRepository) {
            app.use("/api/reports", createOriginGuard(allowedOrigins), reportsRouter);
        } else {
            app.use("/api/reports", reportsRouter);
        }
    }

    if (lfgRepository) {
        const lfgRouter = createLfgRouter(lfgRepository, authRepository, reportRepository);
        if (authRepository) {
            app.use("/api/lfg", createOriginGuard(allowedOrigins), lfgRouter);
        } else {
            app.use("/api/lfg", lfgRouter);
        }
    }

    const uploadsRouter = createUploadsRouter({ uploadDir: resolvedUploadDir, authRepository });
    if (authRepository) {
        app.use("/api/uploads", createOriginGuard(allowedOrigins), uploadsRouter);
    } else {
        app.use("/api/uploads", uploadsRouter);
    }
    app.use("/uploads", express.static(resolvedUploadDir, {
        setHeaders: (res) => {
            res.setHeader("X-Content-Type-Options", "nosniff");
            res.setHeader("Content-Security-Policy", "default-src 'none'");
        }
    }));

    app.use((err, req, res, _next) => {
        if (err && (err.type === "entity.parse.failed" || (err instanceof SyntaxError && err.status === 400))) {
            res.status(400).json({
                error: "Invalid JSON payload",
                code: "INVALID_JSON"
            });
            return;
        }
        if (err && (err.type === "entity.too.large" || err.status === 413)) {
            res.status(413).json({
                error: "File exceeds maximum allowed size",
                code: "FILE_TOO_LARGE"
            });
            return;
        }
        if (errorLogger?.logError) {
            errorLogger.logError(err, {
                status: 500,
                method: req.method,
                path: req.originalUrl,
                userId: req.currentUser?.id_user ?? null
            });
        } else {
            console.error(err);
        }
        res.status(500).json({ error: "Internal server error" });
    });

    return app;
}

module.exports = {
    createApp,
    resolveAllowedOrigin,
    resolveAllowedOrigins,
    resolveCookieOptions
};
