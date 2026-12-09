const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { createApp } = require("../src/app");
const { hashSessionToken } = require("../src/auth/sessionToken");
const { extractMentionUsernames } = require("../src/repositories/notificationsRepository");

const VIEWER_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_ID = "22222222-2222-4222-8222-222222222222";
const POST_ID = "33333333-3333-4333-8333-333333333333";
const NOTIF_ID = "44444444-4444-4444-8444-444444444444";
const SESSION_COOKIE = "letsplay_session=valid-token";
const DEFAULT_ORIGIN = "http://localhost:5173";

function createMockNotificationsRepository(overrides = {}) {
    const calls = [];
    return {
        calls,
        async listNotifications() {
            return {
                notifications: [
                    {
                        id_notification: NOTIF_ID,
                        type: "NEW_FOLLOWER",
                        id_post: null,
                        id_comment: null,
                        created_at: "2026-12-09T12:00:00.000Z",
                        read_at: null,
                        actor: {
                            id_user: OTHER_ID,
                            username: "player2",
                            display_name: "Player Two",
                            avatar_url: null
                        }
                    }
                ],
                unreadCount: 1
            };
        },
        async markAsRead(notificationId) {
            if (overrides.missing) {
                return null;
            }
            return {
                id_notification: notificationId,
                type: "NEW_FOLLOWER",
                read_at: "2026-12-09T12:05:00.000Z"
            };
        },
        async markAllAsRead() {
            return { updatedCount: 1 };
        },
        async createNotification(payload) {
            calls.push({ kind: "createNotification", payload });
            return { id_notification: NOTIF_ID };
        },
        async notifyMentions(payload) {
            calls.push({ kind: "notifyMentions", payload });
            return 1;
        },
        async findPostOwnerId() {
            return OTHER_ID;
        },
        async togglePostReaction(postId, userId) {
            calls.push({ kind: "togglePostReaction", postId, userId });
            return { reacted: true, reactionCount: 1 };
        }
    };
}

async function withServer(overrides, callback) {
    const app = createApp({
        videogameRepository: { async findPublicVideogames() { return []; } },
        authRepository: {
            async findActiveSessionUser(tokenHash) {
                return tokenHash === hashSessionToken("valid-token")
                    ? { id_user: VIEWER_ID, username: "viewer", account_status: "ACTIVE" }
                    : null;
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

describe("extractMentionUsernames", () => {
    it("extracts unique lowercase @usernames up to 10 tokens", () => {
        assert.deepEqual(
            extractMentionUsernames("Hola @PlayerOne, @playerone y @p2_coop!"),
            ["playerone", "p2_coop"]
        );
        assert.deepEqual(extractMentionUsernames("no mentions here"), []);
        assert.deepEqual(extractMentionUsernames(null), []);
    });
});

describe("notificationsRouter", () => {
    it("requires active session on /api/notifications", async () => {
        const repo = createMockNotificationsRepository();
        await withServer({ notificationsRepository: repo }, async (baseUrl) => {
            const res = await fetch(`${baseUrl}/api/notifications`);
            assert.equal(res.status, 401);
        });
    });

    it("lists notifications, marks one as read (RF-115, RF-116), and marks all as read", async () => {
        const repo = createMockNotificationsRepository();
        await withServer({ notificationsRepository: repo }, async (baseUrl) => {
            const listRes = await fetch(`${baseUrl}/api/notifications`, {
                headers: { Cookie: SESSION_COOKIE }
            });
            assert.equal(listRes.status, 200);
            const listBody = await listRes.json();
            assert.equal(listBody.unreadCount, 1);
            assert.equal(listBody.notifications[0].type, "NEW_FOLLOWER");

            const badIdRes = await fetch(`${baseUrl}/api/notifications/not-a-uuid/read`, {
                method: "PATCH",
                headers: { Cookie: SESSION_COOKIE, Origin: DEFAULT_ORIGIN }
            });
            assert.equal(badIdRes.status, 400);

            const readRes = await fetch(`${baseUrl}/api/notifications/${NOTIF_ID}/read`, {
                method: "PATCH",
                headers: { Cookie: SESSION_COOKIE, Origin: DEFAULT_ORIGIN }
            });
            assert.equal(readRes.status, 200);
            const readBody = await readRes.json();
            assert.ok(readBody.notification.read_at);

            const allRes = await fetch(`${baseUrl}/api/notifications/read-all`, {
                method: "PATCH",
                headers: { Cookie: SESSION_COOKIE, Origin: DEFAULT_ORIGIN }
            });
            assert.equal(allRes.status, 200);
            assert.deepEqual(await allRes.json(), { updatedCount: 1 });
        });
    });
});

describe("notification triggers for followers, comments, reactions, and mentions", () => {
    it("triggers NEW_FOLLOWER, NEW_COMMENT, NEW_REACTION, and MENTION across routers", async () => {
        const repo = createMockNotificationsRepository();
        const followsRepository = {
            async findVisibleUser() {
                return { id_user: OTHER_ID, username: "other" };
            },
            async addFollow() {
                return "following";
            }
        };
        const commentRepository = {
            async createComment({ content }) {
                return { id_comment: "55555555-5555-4555-8555-555555555555", content };
            }
        };
        const postRepository = {
            async createPost({ idPost, content }) {
                return { id_post: idPost, content };
            }
        };

        await withServer(
            {
                notificationsRepository: repo,
                followsRepository,
                commentRepository,
                postRepository
            },
            async (baseUrl) => {
                const followRes = await fetch(`${baseUrl}/api/users/${OTHER_ID}/follow`, {
                    method: "PUT",
                    headers: { Cookie: SESSION_COOKIE, Origin: DEFAULT_ORIGIN }
                });
                assert.equal(followRes.status, 200);

                const commentRes = await fetch(`${baseUrl}/api/posts/${POST_ID}/comments`, {
                    method: "POST",
                    headers: {
                        Cookie: SESSION_COOKIE,
                        Origin: DEFAULT_ORIGIN,
                        "Content-Type": "application/json"
                    },
                    body: JSON.stringify({ content: "Nice clip @friend1!" })
                });
                assert.equal(commentRes.status, 201);

                const reactRes = await fetch(`${baseUrl}/api/posts/${POST_ID}/reactions`, {
                    method: "POST",
                    headers: { Cookie: SESSION_COOKIE, Origin: DEFAULT_ORIGIN }
                });
                assert.equal(reactRes.status, 200);
                assert.deepEqual(await reactRes.json(), { reacted: true, reactionCount: 1 });

                const postRes = await fetch(`${baseUrl}/api/posts`, {
                    method: "POST",
                    headers: {
                        Cookie: SESSION_COOKIE,
                        Origin: DEFAULT_ORIGIN,
                        "Content-Type": "application/json"
                    },
                    body: JSON.stringify({ idPost: POST_ID, content: "GG @teammate!" })
                });
                assert.equal(postRes.status, 201);

                assert.ok(repo.calls.some((c) => c.kind === "createNotification" && c.payload.type === "NEW_FOLLOWER"));
                assert.ok(repo.calls.some((c) => c.kind === "createNotification" && c.payload.type === "NEW_COMMENT"));
                assert.ok(repo.calls.some((c) => c.kind === "togglePostReaction" && c.postId === POST_ID));
                assert.equal(repo.calls.filter((c) => c.kind === "notifyMentions").length, 2);
            }
        );
    });
});
