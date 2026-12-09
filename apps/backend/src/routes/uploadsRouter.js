const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const express = require("express");
const { createRequireSession } = require("../auth/authMiddleware");

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const DEFAULT_MAX_FILE_BYTES = 5 * 1024 * 1024;
const DEFAULT_MAX_STORAGE_BYTES = 250 * 1024 * 1024;
const DEFAULT_MAX_UPLOADS_PER_MINUTE = 15;
const MAX_POST_IMAGES = 3;
const RATE_LIMIT_WINDOW_MS = 60 * 1000;
const ALLOWED_MIME_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif"];
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const POST_IMAGES_FOLDER = "posts";

/**
 * Parses a positive integer configuration value or falls back to a default.
 *
 * @param {unknown} rawValue - Raw numeric or string value.
 * @param {number} fallback - Default positive integer.
 * @returns {number} Validated positive integer.
 */
function parsePositiveInt(rawValue, fallback) {
    if (typeof rawValue === "number" && Number.isFinite(rawValue) && rawValue > 0) {
        return Math.floor(rawValue);
    }
    if (typeof rawValue === "string" && rawValue.trim() !== "") {
        const parsed = Number.parseInt(rawValue, 10);
        if (Number.isFinite(parsed) && parsed > 0) {
            return parsed;
        }
    }
    return fallback;
}

/**
 * Resolves infrastructure media limits from options or environment variables.
 *
 * @param {object} [options] - Optional overrides.
 * @returns {{
 *   maxFileBytes: number,
 *   maxStorageBytes: number,
 *   maxUploadsPerMinute: number,
 *   maxPostImages: number,
 *   allowedMimeTypes: Array<string>
 * }} Effective limits.
 */
function resolveMediaLimits(options = {}) {
    return {
        maxFileBytes: parsePositiveInt(
            options.maxFileBytes ?? process.env.MEDIA_MAX_FILE_BYTES,
            DEFAULT_MAX_FILE_BYTES
        ),
        maxStorageBytes: parsePositiveInt(
            options.maxStorageBytes ?? process.env.MEDIA_MAX_STORAGE_BYTES,
            DEFAULT_MAX_STORAGE_BYTES
        ),
        maxUploadsPerMinute: parsePositiveInt(
            options.maxUploadsPerMinute ?? process.env.MEDIA_MAX_UPLOADS_PER_MINUTE,
            DEFAULT_MAX_UPLOADS_PER_MINUTE
        ),
        maxPostImages: MAX_POST_IMAGES,
        allowedMimeTypes: [...ALLOWED_MIME_TYPES]
    };
}

/**
 * Recursively computes the total disk space used in bytes by a directory.
 *
 * @param {string} dirPath - Root directory path.
 * @returns {number} Total bytes stored on disk.
 */
function calculateDirectorySize(dirPath) {
    if (!fs.existsSync(dirPath)) {
        return 0;
    }

    let totalBytes = 0;
    const entries = fs.readdirSync(dirPath, { withFileTypes: true });
    for (const entry of entries) {
        const fullPath = path.join(dirPath, entry.name);
        if (entry.isDirectory()) {
            totalBytes += calculateDirectorySize(fullPath);
        } else if (entry.isFile()) {
            totalBytes += fs.statSync(fullPath).size;
        }
    }
    return totalBytes;
}

/**
 * Creates a sliding-window per-client upload rate limiter.
 *
 * @param {number} maxPerMinute - Maximum uploads allowed per 60s window.
 * @returns {(key: string) => boolean} Returns true when request is within quota.
 */
function createUploadRateLimiter(maxPerMinute) {
    const timestampsByClient = new Map();

    return function consumeSlot(clientKey) {
        const now = Date.now();
        const cutoff = now - RATE_LIMIT_WINDOW_MS;
        const recent = (timestampsByClient.get(clientKey) || []).filter((ts) => ts > cutoff);
        if (recent.length >= maxPerMinute) {
            timestampsByClient.set(clientKey, recent);
            return false;
        }
        recent.push(now);
        timestampsByClient.set(clientKey, recent);
        return true;
    };
}

/**
 * Formats the current UTC instant as a compact, filesystem-safe timestamp.
 *
 * @returns {string} Timestamp shaped as 20261130T153000123Z.
 */
function formatUtcStamp() {
    return new Date().toISOString().replace(/[-:.]/g, "");
}

/**
 * Builds the file name of a post image: post uuid, UTC instant and random suffix.
 *
 * @param {string} postId - Post UUID.
 * @param {string} extension - Detected file extension.
 * @returns {string} Unique file name for the image.
 */
function buildPostImageFileName(postId, extension) {
    const randomSuffix = crypto.randomUUID().slice(0, 8);
    return `${postId}-${formatUtcStamp()}-${randomSuffix}.${extension}`;
}


/**
 * Detects the image format by inspecting magic bytes rather than trusting headers.
 *
 * @param {Buffer} buffer - Raw file bytes.
 * @returns {{ ext: string, mime: string } | null} Detected image metadata or null if unsupported.
 */
function detectImageType(buffer) {
    if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
        return null;
    }

    if (
        buffer.length >= PNG_SIGNATURE.length
        && PNG_SIGNATURE.every((byte, index) => buffer[index] === byte)
    ) {
        return { ext: "png", mime: "image/png" };
    }

    if (
        buffer.length >= 3
        && buffer[0] === 0xff
        && buffer[1] === 0xd8
        && buffer[2] === 0xff
    ) {
        return { ext: "jpg", mime: "image/jpeg" };
    }

    if (buffer.length >= 6) {
        const gifHeader = buffer.subarray(0, 6).toString("ascii");
        if (gifHeader === "GIF87a" || gifHeader === "GIF89a") {
            return { ext: "gif", mime: "image/gif" };
        }
    }

    if (
        buffer.length >= 12
        && buffer.subarray(0, 4).toString("ascii") === "RIFF"
        && buffer.subarray(8, 12).toString("ascii") === "WEBP"
    ) {
        return { ext: "webp", mime: "image/webp" };
    }

    return null;
}

/**
 * Validates, enforces infrastructure limits on, and persists one uploaded image.
 *
 * @param {{
 *   req: import("express").Request,
 *   res: import("express").Response,
 *   uploadDir: string,
 *   limits: ReturnType<typeof resolveMediaLimits>,
 *   consumeRateLimit: (key: string) => boolean,
 *   buildTarget: (ext: string) => { directory: string, filename: string, publicUrl: string }
 * }} params - Upload handler parameters.
 */
function saveValidatedImage({ req, res, uploadDir, limits, consumeRateLimit, buildTarget }) {
    if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
        res.status(400).json({ error: "Image file is required" });
        return;
    }

    if (req.body.length > limits.maxFileBytes) {
        res.status(413).json({
            error: "File exceeds maximum allowed size",
            code: "FILE_TOO_LARGE",
            maxFileBytes: limits.maxFileBytes
        });
        return;
    }

    const clientKey = req.currentUser?.id_user || req.ip || "anonymous";
    if (!consumeRateLimit(clientKey)) {
        res.status(429).json({
            error: "Upload rate limit exceeded. Please wait a moment.",
            code: "UPLOAD_RATE_LIMITED"
        });
        return;
    }

    const detected = detectImageType(req.body);
    if (!detected) {
        res.status(400).json({
            error: "Unsupported or invalid image file. Allowed: PNG, JPEG, WEBP, GIF"
        });
        return;
    }

    const usedStorageBytes = calculateDirectorySize(uploadDir);
    if (usedStorageBytes + req.body.length > limits.maxStorageBytes) {
        res.status(507).json({
            error: "Media storage capacity limit reached",
            code: "STORAGE_QUOTA_EXCEEDED"
        });
        return;
    }

    const target = buildTarget(detected.ext);
    fs.mkdirSync(target.directory, { recursive: true });
    fs.writeFileSync(path.join(target.directory, target.filename), req.body);

    res.status(201).json({ imageUrl: target.publicUrl });
}

/**
 * Creates the Express router for secure, infrastructure-bounded image upload endpoints.
 *
 * @param {{
 *   uploadDir: string,
 *   authRepository?: object,
 *   maxFileBytes?: number,
 *   maxStorageBytes?: number,
 *   maxUploadsPerMinute?: number
 * }} options - Router configuration.
 * @returns {import("express").Router} Configured Express router.
 */
function createUploadsRouter({
    uploadDir,
    authRepository,
    maxFileBytes,
    maxStorageBytes,
    maxUploadsPerMinute
}) {
    const router = express.Router();
    const limits = resolveMediaLimits({
        maxFileBytes,
        maxStorageBytes,
        maxUploadsPerMinute
    });
    const consumeRateLimit = createUploadRateLimiter(limits.maxUploadsPerMinute);
    const rawBodyParser = express.raw({ type: "*/*", limit: limits.maxFileBytes });
    const requireSession = authRepository
        ? createRequireSession(authRepository)
        : (_req, _res, next) => next();

    router.get("/limits", (_req, res) => {
        const usedStorageBytes = calculateDirectorySize(uploadDir);
        const availableStorageBytes = Math.max(0, limits.maxStorageBytes - usedStorageBytes);
        res.status(200).json({
            ...limits,
            usedStorageBytes,
            availableStorageBytes
        });
    });

    router.post(
        "/posts/:postId/image",
        requireSession,
        rawBodyParser,
        (req, res) => {
            const { postId } = req.params;
            if (!UUID_REGEX.test(postId)) {
                res.status(400).json({ error: "Invalid post id" });
                return;
            }

            saveValidatedImage({
                req,
                res,
                uploadDir,
                limits,
                consumeRateLimit,
                buildTarget: (ext) => {
                    const filename = buildPostImageFileName(postId, ext);
                    return {
                        directory: path.join(uploadDir, POST_IMAGES_FOLDER),
                        filename,
                        publicUrl: `/uploads/${POST_IMAGES_FOLDER}/${filename}`
                    };
                }
            });
        }
    );

    router.post(
        "/image",
        requireSession,
        rawBodyParser,
        (req, res) => {
            saveValidatedImage({
                req,
                res,
                uploadDir,
                limits,
                consumeRateLimit,
                buildTarget: (ext) => {
                    const filename = `${crypto.randomUUID()}.${ext}`;
                    return {
                        directory: uploadDir,
                        filename,
                        publicUrl: `/uploads/${filename}`
                    };
                }
            });
        }
    );

    return router;
}

module.exports = {
    detectImageType,
    buildPostImageFileName,
    calculateDirectorySize,
    resolveMediaLimits,
    createUploadsRouter
};
