const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { createApp } = require("../src/app");

const USER_ID = "11111111-1111-4111-8111-111111111111";
const ADMIN_ID = "22222222-2222-4222-8222-222222222222";
const GAME_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const REQUEST_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const SESSION_COOKIE = "letsplay_session=valid-token";
const DEFAULT_ORIGIN = "http://localhost:5173";

describe("LFG post author session binding and videogame requests (CU-14, CU-15)", () => {
    it("creates LFG post using req.currentUser.id_user instead of falling back to demo user", async () => {
        let capturedUserId = null;
        const app = createApp({
            videogameRepository: { async findPublicVideogames() { return []; } },
            authRepository: {
                async findActiveSessionUser(tokenHash) {
                    return tokenHash ? { id_user: USER_ID, username: "gabosaurio", role: "USER" } : null;
                }
            },
            lfgRepository: {
                async createLfgPost(payload) {
                    capturedUserId = payload.userId;
                    return { id_lfg: "cccccccc-cccc-4ccc-8ccc-cccccccccccc", id_user: payload.userId };
                }
            }
        });

        const server = await new Promise((resolve) => {
            const instance = app.listen(0, "127.0.0.1", () => resolve(instance));
        });
        try {
            const baseUrl = `http://127.0.0.1:${server.address().port}`;
            const res = await fetch(`${baseUrl}/api/lfg/posts`, {
                method: "POST",
                headers: {
                    Cookie: SESSION_COOKIE,
                    Origin: DEFAULT_ORIGIN,
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({
                    videogameId: GAME_ID,
                    platform: "PC",
                    spotsAvailable: 3,
                    scheduledTime: "22:00",
                    description: "No noobs, queremos rankear platino para arriba"
                })
            });
            assert.equal(res.status, 201);
            assert.equal(capturedUserId, USER_ID);
        } finally {
            await new Promise((resolve, reject) => {
                server.close((error) => (error ? reject(error) : resolve()));
            });
        }
    });

    it("supports submitting, listing, and reviewing videogame requests", async () => {
        const app = createApp({
            videogameRepository: {
                async findPublicVideogames() { return []; },
                async createVideogameRequest({ requesterId, name }) {
                    return {
                        request: {
                            id_request: REQUEST_ID,
                            id_requester: requesterId,
                            name,
                            status: "PENDING"
                        }
                    };
                },
                async listVideogameRequests() {
                    return [{ id_request: REQUEST_ID, name: "Silksong", status: "PENDING" }];
                },
                async reviewVideogameRequest({ requestId, action }) {
                    return {
                        request: { id_request: requestId, status: action === "accept" ? "ACCEPTED" : "REJECTED" },
                        videogame: action === "accept" ? { id_videogame: GAME_ID, name: "Silksong" } : undefined
                    };
                }
            },
            authRepository: {
                async findActiveSessionUser(tokenHash) {
                    return tokenHash ? { id_user: ADMIN_ID, username: "admin1", role: "ADMIN" } : null;
                }
            }
        });

        const server = await new Promise((resolve) => {
            const instance = app.listen(0, "127.0.0.1", () => resolve(instance));
        });
        try {
            const baseUrl = `http://127.0.0.1:${server.address().port}`;
            const createRes = await fetch(`${baseUrl}/api/videogames/requests`, {
                method: "POST",
                headers: {
                    Cookie: SESSION_COOKIE,
                    Origin: DEFAULT_ORIGIN,
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({
                    name: "Hollow Knight: Silksong",
                    description: "Sequel to Hollow Knight with Hornet."
                })
            });
            assert.equal(createRes.status, 201);

            const listRes = await fetch(`${baseUrl}/api/videogames/requests`, {
                headers: { Cookie: SESSION_COOKIE }
            });
            assert.equal(listRes.status, 200);
            const listBody = await listRes.json();
            assert.equal(listBody.requests.length, 1);

            const reviewRes = await fetch(`${baseUrl}/api/videogames/requests/${REQUEST_ID}`, {
                method: "PATCH",
                headers: {
                    Cookie: SESSION_COOKIE,
                    Origin: DEFAULT_ORIGIN,
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({ action: "accept" })
            });
            assert.equal(reviewRes.status, 200);
            const reviewBody = await reviewRes.json();
            assert.equal(reviewBody.request.status, "ACCEPTED");
        } finally {
            await new Promise((resolve, reject) => {
                server.close((error) => (error ? reject(error) : resolve()));
            });
        }
    });
});
