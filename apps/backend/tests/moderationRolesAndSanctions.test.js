const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { canModerate } = require("../src/auth/moderationPolicy");
const { createApp } = require("../src/app");

const ADMIN_ID = "11111111-1111-4111-8111-111111111111";
const TARGET_ID = "22222222-2222-4222-8222-222222222222";
const SESSION_COOKIE = "letsplay_session=valid-admin-token";
const DEFAULT_ORIGIN = "http://localhost:5173";

describe("persisted moderation roles & temporary sanctions", () => {
    it("authorizes MODERATOR and ADMIN roles in canModerate without MODERATOR_USERNAMES", () => {
        const previous = process.env.MODERATOR_USERNAMES;
        delete process.env.MODERATOR_USERNAMES;
        try {
            assert.equal(canModerate({ username: "player1", role: "USER" }), false);
            assert.equal(canModerate({ username: "mod1", role: "MODERATOR" }), true);
            assert.equal(canModerate({ username: "admin1", role: "ADMIN" }), true);
        } finally {
            if (previous !== undefined) {
                process.env.MODERATOR_USERNAMES = previous;
            }
        }
    });

    it("supports listing users, updating role, suspending temporarily, and unsuspending", async () => {
        const reportRepository = {
            async listModerationUsers() {
                return [
                    {
                        id_user: TARGET_ID,
                        username: "player2",
                        display_name: "Player Two",
                        role: "USER",
                        account_status: "ACTIVE",
                        suspended_until: null
                    }
                ];
            },
            async updateUserRole({ targetUserId, nextRole }) {
                return {
                    user: {
                        id_user: targetUserId,
                        username: "player2",
                        role: nextRole,
                        account_status: "ACTIVE"
                    }
                };
            },
            async suspendUser({ targetUserId, durationDays }) {
                return {
                    user: {
                        id_user: targetUserId,
                        username: "player2",
                        account_status: "SUSPENDED",
                        suspended_until: new Date(Date.now() + durationDays * 86400000).toISOString()
                    }
                };
            },
            async unsuspendUser({ targetUserId }) {
                return {
                    user: {
                        id_user: targetUserId,
                        username: "player2",
                        account_status: "ACTIVE",
                        suspended_until: null
                    }
                };
            }
        };

        const app = createApp({
            videogameRepository: { async findPublicVideogames() { return []; } },
            authRepository: {
                async findActiveSessionUser(tokenHash) {
                    return tokenHash ? { id_user: ADMIN_ID, username: "admin1", role: "ADMIN" } : null;
                }
            },
            reportRepository
        });

        const server = await new Promise((resolve) => {
            const instance = app.listen(0, "127.0.0.1", () => resolve(instance));
        });

        try {
            const baseUrl = `http://127.0.0.1:${server.address().port}`;
            const listRes = await fetch(`${baseUrl}/api/reports/users/manage`, {
                headers: { Cookie: SESSION_COOKIE }
            });
            assert.equal(listRes.status, 200);
            const listBody = await listRes.json();
            assert.equal(listBody.users.length, 1);

            const roleRes = await fetch(`${baseUrl}/api/reports/users/${TARGET_ID}/role`, {
                method: "PATCH",
                headers: {
                    Cookie: SESSION_COOKIE,
                    Origin: DEFAULT_ORIGIN,
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({ role: "MODERATOR" })
            });
            assert.equal(roleRes.status, 200);
            const roleBody = await roleRes.json();
            assert.equal(roleBody.user.role, "MODERATOR");

            const suspendRes = await fetch(`${baseUrl}/api/reports/users/${TARGET_ID}/suspend`, {
                method: "POST",
                headers: {
                    Cookie: SESSION_COOKIE,
                    Origin: DEFAULT_ORIGIN,
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({ durationDays: 7 })
            });
            assert.equal(suspendRes.status, 200);
            const suspendBody = await suspendRes.json();
            assert.equal(suspendBody.user.account_status, "SUSPENDED");

            const unsuspendRes = await fetch(`${baseUrl}/api/reports/users/${TARGET_ID}/unsuspend`, {
                method: "POST",
                headers: {
                    Cookie: SESSION_COOKIE,
                    Origin: DEFAULT_ORIGIN
                }
            });
            assert.equal(unsuspendRes.status, 200);
            const unsuspendBody = await unsuspendRes.json();
            assert.equal(unsuspendBody.user.account_status, "ACTIVE");
        } finally {
            await new Promise((resolve, reject) => {
                server.close((error) => (error ? reject(error) : resolve()));
            });
        }
    });
});
