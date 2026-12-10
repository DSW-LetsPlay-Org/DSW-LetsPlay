const fs = require("node:fs/promises");
const path = require("node:path");

const DEFAULT_ORPHAN_MAX_AGE_MS = 24 * 60 * 60 * 1000;
const UPLOADS_PREFIX = "/uploads/";

/**
 * Extracts the stored basename when a URL points to local /uploads/ storage.
 *
 * @param {string|null|undefined} url - Image URL stored in PostgreSQL.
 * @returns {string|null} Local upload filename, or null for external/empty URLs.
 */
function extractLocalUploadFilename(url) {
    if (typeof url !== "string" || !url.startsWith(UPLOADS_PREFIX)) {
        return null;
    }
    const filename = path.basename(url.slice(UPLOADS_PREFIX.length));
    return filename && filename !== "." && filename !== ".." ? filename : null;
}

/**
 * Removes unreferenced local upload files older than `maxAgeMs` from disk (DEF-03).
 *
 * @param {import("@prisma/client").PrismaClient} prisma - Prisma client instance.
 * @param {string} uploadsDir - Absolute path to the uploads directory.
 * @param {{ maxAgeMs?: number, nowMs?: number }} [options] - Cleanup thresholds.
 * @returns {Promise<{ scanned: number, deleted: number }>} Cleanup counts.
 */
async function cleanupOrphanUploads(prisma, uploadsDir, options = {}) {
    const maxAgeMs = options.maxAgeMs ?? DEFAULT_ORPHAN_MAX_AGE_MS;
    const nowMs = options.nowMs ?? Date.now();

    let entries;
    try {
        entries = await fs.readdir(uploadsDir, { withFileTypes: true });
    } catch (error) {
        if (error && error.code === "ENOENT") {
            return { scanned: 0, deleted: 0 };
        }
        throw error;
    }

    const [users, posts, postImages, communities] = await Promise.all([
        prisma.user.findMany({
            where: { profile_photo_url: { not: null } },
            select: { profile_photo_url: true }
        }),
        prisma.post.findMany({
            where: { image_url: { not: null } },
            select: { image_url: true }
        }),
        prisma.postImages.findMany({
            select: { image_url: true }
        }),
        prisma.communities.findMany({
            where: { image_url: { not: null } },
            select: { image_url: true }
        })
    ]);

    const referenced = new Set();
    for (const row of users) {
        const name = extractLocalUploadFilename(row.profile_photo_url);
        if (name) {
            referenced.add(name);
        }
    }
    for (const row of posts) {
        const name = extractLocalUploadFilename(row.image_url);
        if (name) {
            referenced.add(name);
        }
    }
    for (const row of postImages) {
        const name = extractLocalUploadFilename(row.image_url);
        if (name) {
            referenced.add(name);
        }
    }
    for (const row of communities) {
        const name = extractLocalUploadFilename(row.image_url);
        if (name) {
            referenced.add(name);
        }
    }

    let scanned = 0;
    let deleted = 0;
    for (const entry of entries) {
        if (!entry.isFile()) {
            continue;
        }
        scanned += 1;
        if (referenced.has(entry.name)) {
            continue;
        }
        const filePath = path.join(uploadsDir, entry.name);
        const stat = await fs.stat(filePath);
        if (nowMs - stat.mtimeMs >= maxAgeMs) {
            await fs.unlink(filePath);
            deleted += 1;
        }
    }

    return { scanned, deleted };
}

module.exports = {
    DEFAULT_ORPHAN_MAX_AGE_MS,
    extractLocalUploadFilename,
    cleanupOrphanUploads
};
