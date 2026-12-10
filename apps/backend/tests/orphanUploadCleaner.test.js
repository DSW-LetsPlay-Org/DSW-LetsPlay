const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { cleanupOrphanUploads } = require("../src/storage/orphanUploadCleaner");

describe("orphanUploadCleaner", () => {
    it("deletes old unreferenced files while keeping referenced and recent uploads", async () => {
        const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "letsplay-uploads-"));
        try {
            const referencedFile = path.join(tempDir, "keep-avatar.png");
            const recentOrphanFile = path.join(tempDir, "recent-orphan.png");
            const oldOrphanFile = path.join(tempDir, "old-orphan.png");

            await Promise.all([
                fs.writeFile(referencedFile, "avatar"),
                fs.writeFile(recentOrphanFile, "recent"),
                fs.writeFile(oldOrphanFile, "old")
            ]);

            const nowMs = Date.now();
            const twoDaysAgo = new Date(nowMs - 48 * 60 * 60 * 1000);
            await fs.utimes(referencedFile, twoDaysAgo, twoDaysAgo);
            await fs.utimes(oldOrphanFile, twoDaysAgo, twoDaysAgo);

            const mockPrisma = {
                user: { findMany: async () => [{ profile_photo_url: "/uploads/keep-avatar.png" }] },
                post: { findMany: async () => [] },
                postImages: { findMany: async () => [] },
                communities: { findMany: async () => [] }
            };

            const result = await cleanupOrphanUploads(mockPrisma, tempDir, {
                maxAgeMs: 24 * 60 * 60 * 1000,
                nowMs
            });

            assert.equal(result.scanned, 3);
            assert.equal(result.deleted, 1);

            const remaining = await fs.readdir(tempDir);
            assert.deepEqual(remaining.sort(), ["keep-avatar.png", "recent-orphan.png"]);
        } finally {
            await fs.rm(tempDir, { recursive: true, force: true });
        }
    });
});
