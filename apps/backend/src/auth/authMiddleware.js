const { readSessionToken } = require("./sessionCookie");
const { hashSessionToken } = require("./sessionToken");
const { canModerate } = require("./moderationPolicy");

const SAFE_HTTP_METHODS = ["GET", "HEAD", "OPTIONS"];
const DEFAULT_MAX_WRITE_REQUESTS_PER_MINUTE = 120;
const RATE_LIMIT_WINDOW_MS = 60 * 1000;

/**
 * Sets defensive HTTP security headers on all responses (RNF-SEG-005).
 *
 * @param {import("express").Request} _req - Express request.
 * @param {import("express").Response} res - Express response.
 * @param {import("express").NextFunction} next - Next middleware.
 */
function applySecurityHeaders(_req, res, next) {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
    next();
}

/**
 * Creates a sliding-window rate limiter for state-changing API requests
 * to prevent automated flooding and illicit platform abuse (RNF-SEG-005).
 *
 * @param {{ maxWriteRequestsPerMinute?: number, windowMs?: number }} [options] - Rate limit options.
 * @returns {import("express").RequestHandler} Express middleware.
 */
function createApiAbuseGuard({
    maxWriteRequestsPerMinute = DEFAULT_MAX_WRITE_REQUESTS_PER_MINUTE,
    windowMs = RATE_LIMIT_WINDOW_MS
} = {}) {
    const timestampsByClient = new Map();

    return function apiAbuseGuard(req, res, next) {
        if (SAFE_HTTP_METHODS.includes(req.method)) {
            next();
            return;
        }

        const key = req.currentUser?.id_user || req.ip || "anonymous";
        const now = Date.now();
        const cutoff = now - windowMs;
        const recent = (timestampsByClient.get(key) || []).filter((ts) => ts > cutoff);

        if (recent.length >= maxWriteRequestsPerMinute) {
            timestampsByClient.set(key, recent);
            res.status(429).json({
                error: "Too many requests. Please slow down.",
                code: "RATE_LIMIT_EXCEEDED"
            });
            return;
        }

        recent.push(now);
        timestampsByClient.set(key, recent);
        next();
    };
}

/**
 * Creates middleware that resolves the account of the session cookie into
 * req.currentUser and rejects requests without a valid, unexpired session.
 *
 * @param {{ findActiveSessionUser: Function }} authRepository - Auth repository instance.
 * @returns {import("express").RequestHandler} Express middleware.
 */
function createRequireSession(authRepository) {
    return async function requireSession(req, res, next) {
        try {
            const token = readSessionToken(req.headers.cookie);
            const user = token === null
                ? null
                : await authRepository.findActiveSessionUser(hashSessionToken(token));
            if (user === null) {
                res.status(401).json({ error: "Authentication required" });
                return;
            }
            if (user.account_status && user.account_status !== "ACTIVE") {
                res.status(403).json({
                    error: "Account is not active",
                    code: "ACCOUNT_INACTIVE"
                });
                return;
            }
            req.currentUser = user;
            next();
        } catch (error) {
            next(error);
        }
    };
}

/**
 * Creates middleware that requires a session whose account has moderation permission.
 *
 * @param {{ findActiveSessionUser: Function }} authRepository - Auth repository instance.
 * @returns {import("express").RequestHandler} Express middleware.
 */
function createRequireModerator(authRepository) {
    const requireSession = createRequireSession(authRepository);
    return function requireModerator(req, res, next) {
        requireSession(req, res, () => {
            if (!canModerate(req.currentUser)) {
                res.status(403).json({ error: "Moderation permission required" });
                return;
            }
            next();
        });
    };
}

/**
 * Trims whitespace and removes trailing slashes from a single origin entry.
 *
 * @param {string} origin - Raw origin entry.
 * @returns {string} Normalized origin string.
 */
function normalizeOriginEntry(origin) {
    return origin.trim().replace(/\/+$/, "");
}

/**
 * Parses one or more allowed origins from a comma-separated string, array, or Set.
 *
 * @param {string|Array<string>|Set<string>|undefined} rawOrigins - Configured origins.
 * @returns {Array<string>} Unique, non-empty normalized origin strings.
 */
function parseAllowedOrigins(rawOrigins) {
    let entries = [];
    if (typeof rawOrigins === "string") {
        entries = rawOrigins.split(",");
    } else if (Array.isArray(rawOrigins) || rawOrigins instanceof Set) {
        entries = [...rawOrigins]
            .filter((entry) => typeof entry === "string")
            .flatMap((entry) => entry.split(","));
    }
    return [...new Set(entries.map(normalizeOriginEntry).filter(Boolean))];
}

/**
 * Creates middleware that rejects state-changing requests coming from another origin,
 * which blocks cross-site form posts against the session cookie.
 *
 * @param {string|Array<string>|Set<string>} allowedOrigin - Allowed frontend origin(s).
 * @returns {import("express").RequestHandler} Express middleware.
 */
function createOriginGuard(allowedOrigin) {
    const allowedOrigins = new Set(parseAllowedOrigins(allowedOrigin));
    return function originGuard(req, res, next) {
        const origin = req.headers.origin;
        if (
            SAFE_HTTP_METHODS.includes(req.method)
            || origin === undefined
            || allowedOrigins.has(origin)
        ) {
            next();
            return;
        }
        res.status(403).json({ error: "Origin not allowed" });
    };
}

module.exports = {
    parseAllowedOrigins,
    createRequireSession,
    createRequireModerator,
    createOriginGuard,
    applySecurityHeaders,
    createApiAbuseGuard
};
