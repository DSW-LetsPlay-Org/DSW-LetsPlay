const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { createApp } = require("../src/app");
const { hashSessionToken } = require("../src/auth/sessionToken");

const ACTIVE_USER_ID = "11111111-1111-4111-8111-111111111111";
const GAME_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const VALID_ORIGIN = "http://localhost:5173";
const EVIL_ORIGIN = "https://evil.example.com";

async function withTestServer(overrides, callback) {
    const app = createApp({
        videogameRepository: {
            async findPublicVideogames() {
                return [];
            },
            async findPublicVideogameFilters() {
                return { genres: [], platforms: [] };
            }
        },
        authRepository: {
            async findActiveSessionUser(tokenHash) {
                if (tokenHash === hashSessionToken("active-token")) {
                    return { id_user: ACTIVE_USER_ID, username: "player1", account_status: "ACTIVE" };
                }
                if (tokenHash === hashSessionToken("suspended-token")) {
                    return { id_user: ACTIVE_USER_ID, username: "banned1", account_status: "DELETED" };
                }
                return null;
            }
        },
        communitiesRepository: {
            async listCommunities() {
                return [];
            }
        },
        notificationsRepository: {
            async listNotifications() {
                return { notifications: [], unreadCount: 0 };
            }
        },
        reportRepository: {
            async listReports() {
                return [];
            }
        },
        ...overrides
    });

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

describe("access controls and illicit use prevention", () => {
    it("emits defensive HTTP security headers and removes X-Powered-By", async () => {
        await withTestServer({}, async (baseUrl) => {
            const res = await fetch(`${baseUrl}/api/health`);
            assert.equal(res.status, 200);
            assert.equal(res.headers.get("x-powered-by"), null);
            assert.equal(res.headers.get("x-content-type-options"), "nosniff");
            assert.equal(res.headers.get("x-frame-options"), "DENY");
            assert.equal(res.headers.get("referrer-policy"), "no-referrer");
            assert.match(res.headers.get("permissions-policy") || "", /camera=\(\)/);
        });
    });

    it("returns 400 INVALID_JSON instead of 500 on malformed JSON payloads", async () => {
        await withTestServer({}, async (baseUrl) => {
            const res = await fetch(`${baseUrl}/api/communities`, {
                method: "POST",
                headers: {
                    Cookie: "letsplay_session=active-token",
                    Origin: VALID_ORIGIN,
                    "Content-Type": "application/json"
                },
                body: "{broken-json"
            });
            assert.equal(res.status, 400);
            const body = await res.json();
            assert.equal(body.code, "INVALID_JSON");
        });
    });

    it("enforces RF-07 / RNF-SEG-002 authentication and rejects inactive accounts with 403", async () => {
        await withTestServer({}, async (baseUrl) => {
            const unauthNotif = await fetch(`${baseUrl}/api/notifications`);
            assert.equal(unauthNotif.status, 401);

            const unauthComm = await fetch(`${baseUrl}/api/communities`);
            assert.equal(unauthComm.status, 401);

            const inactiveRes = await fetch(`${baseUrl}/api/notifications`, {
                headers: { Cookie: "letsplay_session=suspended-token" }
            });
            assert.equal(inactiveRes.status, 403);
            const inactiveBody = await inactiveRes.json();
            assert.equal(inactiveBody.code, "ACCOUNT_INACTIVE");
        });
    });

    it("enforces RF-70 read-only official videogame catalog and RNF-SEG-003 moderator RBAC", async () => {
        await withTestServer({}, async (baseUrl) => {
            const createGame = await fetch(`${baseUrl}/api/videogames`, {
                method: "POST",
                headers: {
                    Cookie: "letsplay_session=active-token",
                    Origin: VALID_ORIGIN,
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({ name: "Injected Game" })
            });
            assert.equal(createGame.status, 403);
            assert.equal((await createGame.json()).code, "CATALOG_READ_ONLY");

            const editGame = await fetch(`${baseUrl}/api/videogames/${GAME_ID}`, {
                method: "PUT",
                headers: {
                    Cookie: "letsplay_session=active-token",
                    Origin: VALID_ORIGIN,
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({ name: "Tampered" })
            });
            assert.equal(editGame.status, 403);

            const modRes = await fetch(`${baseUrl}/api/reports`, {
                headers: { Cookie: "letsplay_session=active-token" }
            });
            assert.equal(modRes.status, 403);
        });
    });

    it("blocks cross-origin state-changing requests (CSRF) and abusive write bursts (429)", async () => {
        await withTestServer({ maxWriteRequestsPerMinute: 3 }, async (baseUrl) => {
            const csrfRes = await fetch(`${baseUrl}/api/communities`, {
                method: "POST",
                headers: {
                    Cookie: "letsplay_session=active-token",
                    Origin: EVIL_ORIGIN,
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({ name: "CSRF" })
            });
            assert.equal(csrfRes.status, 403);

            for (let i = 0; i < 2; i += 1) {
                const res = await fetch(`${baseUrl}/api/videogames`, {
                    method: "POST",
                    headers: { Origin: VALID_ORIGIN, "Content-Type": "application/json" },
                    body: "{}"
                });
                assert.equal(res.status, 403);
            }

            const throttled = await fetch(`${baseUrl}/api/videogames`, {
                method: "POST",
                headers: { Origin: VALID_ORIGIN, "Content-Type": "application/json" },
                body: "{}"
            });
            assert.equal(throttled.status, 429);
            assert.equal((await throttled.json()).code, "RATE_LIMIT_EXCEEDED");
        });
    });
});
