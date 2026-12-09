const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { createErrorLogger } = require("../src/logging/errorLogger");
const { createApp } = require("../src/app");

describe("createErrorLogger", () => {
    it("writes structured NDJSON entries and rotates error.log when exceeding maxLogFileBytes", () => {
        const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "letsplay-logs-"));
        try {
            const logger = createErrorLogger({
                logDir: tempDir,
                maxLogFileBytes: 180,
                silentConsole: true
            });

            logger.logError(new Error("First failure"), {
                status: 500,
                method: "POST",
                path: "/api/posts"
            });
            logger.logError(new Error("Second failure that triggers rotation"), {
                status: 500,
                method: "GET",
                path: "/api/feed"
            });

            assert.equal(fs.existsSync(logger.logFilePath), true);
            assert.equal(fs.existsSync(`${logger.logFilePath}.1`), true);

            const latestLine = fs.readFileSync(logger.logFilePath, "utf8").trim().split("\n").pop();
            const parsed = JSON.parse(latestLine);
            assert.equal(parsed.level, "error");
            assert.equal(parsed.message, "Second failure that triggers rotation");
            assert.equal(parsed.status, 500);
            assert.equal(parsed.method, "GET");
            assert.equal(parsed.path, "/api/feed");
        } finally {
            fs.rmSync(tempDir, { recursive: true, force: true });
        }
    });

    it("logs unexpected 500 errors from Express routes without leaking stack traces", async () => {
        const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "letsplay-app-logs-"));
        const logger = createErrorLogger({ logDir: tempDir, silentConsole: true });
        const app = createApp({
            videogameRepository: {
                async findPublicVideogames() {
                    throw new Error("Simulated DB outage");
                }
            },
            errorLogger: logger
        });

        const server = await new Promise((resolve) => {
            const instance = app.listen(0, "127.0.0.1", () => resolve(instance));
        });
        const baseUrl = `http://127.0.0.1:${server.address().port}`;

        try {
            const res = await fetch(`${baseUrl}/api/videogames`);
            assert.equal(res.status, 500);
            const body = await res.json();
            assert.deepEqual(body, { error: "Internal server error" });

            const logContent = fs.readFileSync(logger.logFilePath, "utf8").trim();
            const parsed = JSON.parse(logContent);
            assert.equal(parsed.message, "Simulated DB outage");
            assert.equal(parsed.path, "/api/videogames");
        } finally {
            await new Promise((resolve, reject) => {
                server.close((err) => (err ? reject(err) : resolve()));
            });
            fs.rmSync(tempDir, { recursive: true, force: true });
        }
    });
});
