const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");
const { WebSocket } = require("ws");
const {
    createApp,
    resolveAllowedOrigin,
    resolveAllowedOrigins,
    resolveCookieOptions
} = require("../src/app");
const {
    normalizeSameSite,
    buildSessionCookie,
    buildExpiredSessionCookie
} = require("../src/auth/sessionCookie");
const { parseAllowedOrigins, createOriginGuard } = require("../src/auth/authMiddleware");
const { hashPassword } = require("../src/auth/passwordHasher");
const { hashSessionToken } = require("../src/auth/sessionToken");
const { createMessageHub, MESSAGE_SOCKET_PATH } = require("../src/realtime/messageHub");

const PRIMARY_ORIGIN = "https://letsplay.vercel.app";
const SECONDARY_ORIGIN = "https://preview-letsplay.vercel.app";
const UNKNOWN_ORIGIN = "https://evil.example.com";
const VALID_PASSWORD = "correct-horse-battery";
const VALID_TOKEN = "prod-config-session-token";
const PNG_BYTES = Buffer.from([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52
]);

async function withEnv(overrides, callback) {
    const previous = {};
    for (const key of Object.keys(overrides)) {
        previous[key] = process.env[key];
        if (overrides[key] === undefined) {
            delete process.env[key];
        } else {
            process.env[key] = overrides[key];
        }
    }

    try {
        return await callback();
    } finally {
        for (const key of Object.keys(overrides)) {
            if (previous[key] === undefined) {
                delete process.env[key];
            } else {
                process.env[key] = previous[key];
            }
        }
    }
}

function createMemoryAuthRepository(accounts = []) {
    const storedAccounts = [...accounts];
    const sessions = new Map();

    return {
        async findAccountByLogin(identifier) {
            const normalized = identifier.toLowerCase();
            return storedAccounts.find((account) =>
                account.username.toLowerCase() === normalized || account.email === normalized
            ) || null;
        },
        async findConflictingAccount(username, email) {
            return storedAccounts.find((account) =>
                account.username.toLowerCase() === username.toLowerCase() || account.email === email
            ) || null;
        },
        async createAccountWithSession(account, session) {
            const row = {
                id_user: "55555555-5555-4555-8555-555555555555",
                username: account.username,
                email: account.email,
                birth_date: account.birthDate,
                gender: account.gender,
                password_hash: account.passwordHash,
                account_status: "ACTIVE"
            };
            storedAccounts.push(row);
            sessions.set(session.tokenHash, { userId: row.id_user, expiresAt: session.expiresAt });
            return row;
        },
        async createSession(userId, session) {
            sessions.set(session.tokenHash, { userId, expiresAt: session.expiresAt });
        },
        async findActiveSessionUser(tokenHash) {
            const session = sessions.get(tokenHash);
            if (!session || session.expiresAt <= new Date()) {
                return null;
            }
            return storedAccounts.find((account) => account.id_user === session.userId) || null;
        },
        async deleteSession(tokenHash) {
            sessions.delete(tokenHash);
        }
    };
}

async function withServer(app, callback) {
    const server = await new Promise((resolve) => {
        const instance = app.listen(0, "127.0.0.1", () => resolve(instance));
    });
    const baseUrl = `http://127.0.0.1:${server.address().port}`;

    try {
        await callback(baseUrl);
    } finally {
        await new Promise((resolve, reject) => {
            server.close((err) => (err ? reject(err) : resolve()));
        });
    }
}

async function withHubServer(allowedOrigin, callback) {
    const validHash = hashSessionToken(VALID_TOKEN);
    const authRepository = {
        async findActiveSessionUser(tokenHash) {
            return tokenHash === validHash
                ? { id_user: "11111111-1111-4111-8111-111111111111" }
                : null;
        }
    };
    const hub = createMessageHub({ authRepository, allowedOrigin });
    const server = http.createServer((_req, res) => {
        res.statusCode = 404;
        res.end();
    });
    server.on("upgrade", hub.handleUpgrade);
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const url = `ws://127.0.0.1:${server.address().port}${MESSAGE_SOCKET_PATH}`;

    try {
        await callback(url);
    } finally {
        await new Promise((resolve) => {
            server.closeAllConnections();
            server.close(resolve);
        });
    }
}

function waitForOpen(socket) {
    return new Promise((resolve, reject) => {
        socket.once("open", resolve);
        socket.once("error", reject);
    });
}

function waitForRejection(socket) {
    return new Promise((resolve) => {
        socket.once("unexpected-response", (_request, response) => resolve(response.statusCode));
    });
}

describe("sessionCookie SameSite and Secure helpers", () => {
    it("should default to SameSite=Lax without Secure when called with original args", () => {
        const cookie = buildSessionCookie("tok123", 60000, false);
        const expired = buildExpiredSessionCookie(false);

        assert.equal(cookie, "letsplay_session=tok123; Max-Age=60; Path=/; HttpOnly; SameSite=Lax");
        assert.equal(expired, "letsplay_session=; Max-Age=0; Path=/; HttpOnly; SameSite=Lax");
    });

    it("should include Secure when secure is true with default SameSite=Lax", () => {
        const cookie = buildSessionCookie("tok123", 60000, true);
        assert.match(cookie, /SameSite=Lax; Secure$/);
    });

    it("should force Secure when SameSite is None even if secure is false", () => {
        const cookie = buildSessionCookie("tok123", 60000, false, "none");
        const expired = buildExpiredSessionCookie(false, "NONE");

        assert.match(cookie, /SameSite=None; Secure$/);
        assert.match(expired, /Max-Age=0; Path=\/; HttpOnly; SameSite=None; Secure$/);
    });

    it(
        "should normalize SameSite case-insensitively and default invalid inputs to Lax",
        () => {
        assert.equal(normalizeSameSite("lax"), "Lax");
        assert.equal(normalizeSameSite("STRICT"), "Strict");
        assert.equal(normalizeSameSite("  NoNe  "), "None");
        assert.equal(normalizeSameSite("unknown"), "Lax");
        assert.equal(normalizeSameSite("constructor"), "Lax");
        assert.equal(normalizeSameSite("__proto__"), "Lax");
        assert.equal(normalizeSameSite(undefined), "Lax");
    });
});

describe("parseAllowedOrigins and originGuard", () => {
    it("should trim spaces, strip trailing slashes and deduplicate when given a CSV string", () => {
        const origins = parseAllowedOrigins(
            ` ${PRIMARY_ORIGIN}/ , , ${SECONDARY_ORIGIN}///, ${PRIMARY_ORIGIN} `
        );
        assert.deepEqual(origins, [PRIMARY_ORIGIN, SECONDARY_ORIGIN]);
    });

    it("should accept arrays and Sets when parsing allowed origins", () => {
        assert.deepEqual(
            parseAllowedOrigins([`${PRIMARY_ORIGIN}/`, SECONDARY_ORIGIN]),
            [PRIMARY_ORIGIN, SECONDARY_ORIGIN]
        );
        assert.deepEqual(
            parseAllowedOrigins(new Set([`${PRIMARY_ORIGIN}/`, SECONDARY_ORIGIN])),
            [PRIMARY_ORIGIN, SECONDARY_ORIGIN]
        );
    });

    it(
        "should allow configured origins and reject unknown ones when guarding POST requests",
        () => {
        const guard = createOriginGuard(`${PRIMARY_ORIGIN}, ${SECONDARY_ORIGIN}`);
        let nextCalls = 0;
        let statusCode = null;
        let jsonBody = null;
        const res = {
            status(code) {
                statusCode = code;
                return this;
            },
            json(body) {
                jsonBody = body;
            }
        };

        guard({ method: "POST", headers: { origin: SECONDARY_ORIGIN } }, res, () => {
            nextCalls += 1;
        });
        assert.equal(nextCalls, 1);

        guard({ method: "POST", headers: { origin: UNKNOWN_ORIGIN } }, res, () => {
            nextCalls += 1;
        });
        assert.equal(nextCalls, 1);
        assert.equal(statusCode, 403);
        assert.deepEqual(jsonBody, { error: "Origin not allowed" });
    });
});

describe("app production CORS, trust proxy and originGuard", () => {
    it("should enable trust proxy when creating the Express app", () => {
        const app = createApp({
            videogameRepository: { async findPublicVideogames() { return []; } }
        });
        assert.equal(app.get("trust proxy"), 1);
    });

    it(
        "should reflect allowed origins with credentials and Vary when CORS_ORIGIN has several",
        async () => {
        await withEnv(
            { CORS_ORIGIN: `${PRIMARY_ORIGIN}/, ${SECONDARY_ORIGIN}` },
            async () => {
                assert.deepEqual(resolveAllowedOrigins(), [PRIMARY_ORIGIN, SECONDARY_ORIGIN]);
                assert.equal(resolveAllowedOrigin(), PRIMARY_ORIGIN);

                const app = createApp({
                    videogameRepository: { async findPublicVideogames() { return []; } }
                });
                await withServer(app, async (baseUrl) => {
                    const firstRes = await fetch(`${baseUrl}/api/health`, {
                        headers: { Origin: PRIMARY_ORIGIN }
                    });
                    assert.equal(firstRes.status, 200);
                    assert.equal(
                        firstRes.headers.get("access-control-allow-origin"),
                        PRIMARY_ORIGIN
                    );
                    assert.equal(firstRes.headers.get("access-control-allow-credentials"), "true");
                    assert.equal(firstRes.headers.get("vary"), "Origin");

                    const secondRes = await fetch(`${baseUrl}/api/health`, {
                        method: "OPTIONS",
                        headers: { Origin: SECONDARY_ORIGIN }
                    });
                    assert.equal(secondRes.status, 204);
                    assert.equal(
                        secondRes.headers.get("access-control-allow-origin"),
                        SECONDARY_ORIGIN
                    );
                    assert.equal(secondRes.headers.get("access-control-allow-credentials"), "true");
                    assert.equal(secondRes.headers.get("vary"), "Origin");
                });
            }
        );
    });

    it(
        "should omit CORS headers and keep Vary Origin when Origin is not in CORS_ORIGIN",
        async () => {
        await withEnv(
            { CORS_ORIGIN: `${PRIMARY_ORIGIN}, ${SECONDARY_ORIGIN}` },
            async () => {
                const app = createApp({
                    videogameRepository: { async findPublicVideogames() { return []; } }
                });
                await withServer(app, async (baseUrl) => {
                    const response = await fetch(`${baseUrl}/api/health`, {
                        headers: { Origin: UNKNOWN_ORIGIN }
                    });
                    assert.equal(response.status, 200);
                    assert.equal(response.headers.get("vary"), "Origin");
                    assert.equal(response.headers.get("access-control-allow-origin"), null);
                    assert.equal(response.headers.get("access-control-allow-credentials"), null);
                });
            }
        );
    });

    it(
        "should never emit wildcard Access-Control-Allow-Origin when CORS_ORIGIN is asterisk",
        async () => {
        await withEnv({ CORS_ORIGIN: "*" }, async () => {
            assert.deepEqual(resolveAllowedOrigins(), ["http://localhost:5173"]);
            const app = createApp({
                videogameRepository: { async findPublicVideogames() { return []; } }
            });
            await withServer(app, async (baseUrl) => {
                const response = await fetch(`${baseUrl}/api/health`, {
                    headers: { Origin: UNKNOWN_ORIGIN }
                });
                assert.equal(response.headers.get("access-control-allow-origin"), null);
                assert.equal(response.headers.get("access-control-allow-credentials"), null);
            });
        });
    });

    it(
        "should allow configured origins and reject unknown ones with 403 in app originGuard",
        async () => {
        await withEnv(
            { CORS_ORIGIN: `${PRIMARY_ORIGIN}, ${SECONDARY_ORIGIN}` },
            async () => {
                const app = createApp({
                    videogameRepository: { async findPublicVideogames() { return []; } },
                    authRepository: createMemoryAuthRepository()
                });
                await withServer(app, async (baseUrl) => {
                    const allowed = await fetch(`${baseUrl}/api/auth/logout`, {
                        method: "POST",
                        headers: { Origin: SECONDARY_ORIGIN }
                    });
                    assert.equal(allowed.status, 204);

                    const blocked = await fetch(`${baseUrl}/api/auth/logout`, {
                        method: "POST",
                        headers: { Origin: UNKNOWN_ORIGIN }
                    });
                    assert.equal(blocked.status, 403);
                });
            }
        );
    });
});

describe("app COOKIE_SAME_SITE configuration", () => {
    it(
        "should emit SameSite=None and Secure on auth endpoints when COOKIE_SAME_SITE is none",
        async () => {
        const account = {
            id_user: "33333333-3333-4333-8333-333333333333",
            username: "prod_player",
            email: "prod@example.com",
            birth_date: "2000-01-01",
            gender: "MALE",
            password_hash: await hashPassword(VALID_PASSWORD),
            account_status: "ACTIVE"
        };

        await withEnv(
            { NODE_ENV: "development", COOKIE_SAME_SITE: "none" },
            async () => {
                assert.deepEqual(resolveCookieOptions(), {
                    secureCookies: true,
                    cookieSameSite: "None"
                });

                const app = createApp({
                    videogameRepository: { async findPublicVideogames() { return []; } },
                    authRepository: createMemoryAuthRepository([account])
                });
                await withServer(app, async (baseUrl) => {
                    const registerRes = await fetch(`${baseUrl}/api/auth/register`, {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                            username: "cross_user",
                            email: "cross@example.com",
                            birthDate: "1999-05-20",
                            gender: "FEMALE",
                            password: VALID_PASSWORD
                        })
                    });
                    assert.equal(registerRes.status, 201);
                    assert.match(registerRes.headers.get("set-cookie"), /SameSite=None; Secure$/);

                    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                            identifier: "prod_player",
                            password: VALID_PASSWORD
                        })
                    });
                    assert.equal(loginRes.status, 200);
                    assert.match(loginRes.headers.get("set-cookie"), /SameSite=None; Secure$/);

                    const logoutRes = await fetch(`${baseUrl}/api/auth/logout`, {
                        method: "POST"
                    });
                    assert.equal(logoutRes.status, 204);
                    assert.match(
                        logoutRes.headers.get("set-cookie"),
                        /Max-Age=0; Path=\/; HttpOnly; SameSite=None; Secure$/
                    );
                });
            }
        );
    });

    it("should keep SameSite=Lax by default when COOKIE_SAME_SITE is unset", async () => {
        await withEnv({ NODE_ENV: "development", COOKIE_SAME_SITE: undefined }, async () => {
            assert.deepEqual(resolveCookieOptions(), {
                secureCookies: false,
                cookieSameSite: "Lax"
            });

            const app = createApp({
                videogameRepository: { async findPublicVideogames() { return []; } },
                authRepository: createMemoryAuthRepository()
            });
            await withServer(app, async (baseUrl) => {
                const logoutRes = await fetch(`${baseUrl}/api/auth/logout`, { method: "POST" });
                assert.equal(logoutRes.status, 204);
                assert.match(logoutRes.headers.get("set-cookie"), /SameSite=Lax$/);
            });
        });
    });

    it(
        "should emit SameSite=Lax with Secure when NODE_ENV is production and SameSite unset",
        async () => {
        await withEnv({ NODE_ENV: "production", COOKIE_SAME_SITE: undefined }, async () => {
            assert.deepEqual(resolveCookieOptions(), {
                secureCookies: true,
                cookieSameSite: "Lax"
            });
        });
    });
});

describe("messageHub multi-origin upgrades", () => {
    it(
        "should accept CSV origins and reject unknown origins with 403 when upgrading socket",
        async () => {
        await withHubServer(`${PRIMARY_ORIGIN}, ${SECONDARY_ORIGIN}`, async (url) => {
            const cookie = `letsplay_session=${VALID_TOKEN}`;

            const allowedSocket = new WebSocket(url, {
                headers: { Cookie: cookie, Origin: SECONDARY_ORIGIN }
            });
            await waitForOpen(allowedSocket);
            allowedSocket.close();

            const blockedSocket = new WebSocket(url, {
                headers: { Cookie: cookie, Origin: UNKNOWN_ORIGIN }
            });
            assert.equal(await waitForRejection(blockedSocket), 403);
        });
    });

    it(
        "should accept array origins and reject missing Origin with 403 when upgrading socket",
        async () => {
        await withHubServer([PRIMARY_ORIGIN, SECONDARY_ORIGIN], async (url) => {
            const cookie = `letsplay_session=${VALID_TOKEN}`;

            const allowedSocket = new WebSocket(url, {
                headers: { Cookie: cookie, Origin: PRIMARY_ORIGIN }
            });
            await waitForOpen(allowedSocket);
            allowedSocket.close();

            const missingOriginSocket = new WebSocket(url, {
                headers: { Cookie: cookie }
            });
            assert.equal(await waitForRejection(missingOriginSocket), 403);
        });
    });
});

describe("app UPLOAD_DIR environment configuration", () => {
    it(
        "should store and serve uploaded images from process.env.UPLOAD_DIR when configured",
        async () => {
        const tempUploadDir = fs.mkdtempSync(path.join(os.tmpdir(), "letsplay-uploads-"));

        try {
            await withEnv({ UPLOAD_DIR: tempUploadDir }, async () => {
                const app = createApp({
                    videogameRepository: { async findPublicVideogames() { return []; } }
                });
                await withServer(app, async (baseUrl) => {
                    const uploadRes = await fetch(`${baseUrl}/api/uploads/image`, {
                        method: "POST",
                        headers: { "Content-Type": "image/png" },
                        body: PNG_BYTES
                    });
                    const body = await uploadRes.json();

                    assert.equal(uploadRes.status, 201);
                    assert.match(body.imageUrl, /^\/uploads\/.+\.png$/);

                    const filename = path.basename(body.imageUrl);
                    assert.equal(fs.existsSync(path.join(tempUploadDir, filename)), true);

                    const staticRes = await fetch(`${baseUrl}${body.imageUrl}`);
                    assert.equal(staticRes.status, 200);
                    assert.equal(staticRes.headers.get("x-content-type-options"), "nosniff");
                    const served = Buffer.from(await staticRes.arrayBuffer());
                    assert.deepEqual(served, PNG_BYTES);
                });
            });
        } finally {
            fs.rmSync(tempUploadDir, { recursive: true, force: true });
        }
    });
});
