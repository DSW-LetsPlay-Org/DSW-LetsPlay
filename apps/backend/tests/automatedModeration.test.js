const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { createApp } = require("../src/app");
const {
    AUTO_MOD_PREFIX,
    INAPPROPRIATE_CONTENT_ERROR_KEY,
    INAPPROPRIATE_CONTENT_MESSAGE
} = require("../src/moderation/contentModerator");

const SESSION_USER_ID = "11111111-1111-4111-8111-111111111111";
const AUTHOR_ID = "22222222-2222-4222-8222-222222222222";
const REGISTERED_USER_ID = "33333333-3333-4333-8333-333333333333";
const VIDEOGAME_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const POST_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const COMMENT_ID = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const LFG_ID = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const SESSION_COOKIE = "letsplay_session=valid-session-token";
const DEFAULT_ORIGIN = "http://localhost:5173";

function createMockDependencies(options = {}) {
    const calls = {
        createPost: [],
        createComment: [],
        createLfg: [],
        updateProfile: [],
        findConflict: [],
        createAccount: [],
        createReport: []
    };

    const reportRepository = options.omitReportRepository
        ? undefined
        : {
            async createReport(payload) {
                calls.createReport.push(payload);
                if (options.failReport) {
                    throw new Error("Report database unavailable");
                }
                return { id_report: "rep-auto-1", ...payload };
            }
        };

    const videogameRepository = {
        async createPublicPostForVideogame(payload) {
            calls.createPost.push(payload);
            return {
                id_post: POST_ID,
                id_user: payload.userId || AUTHOR_ID,
                id_videogame: payload.videogameId,
                content: payload.content,
                image_url: payload.imageUrl,
                is_spoiler: payload.isSpoiler
            };
        }
    };

    const commentRepository = {
        async createComment(payload) {
            calls.createComment.push(payload);
            return {
                id_comment: COMMENT_ID,
                id_post: payload.postId,
                id_user: payload.viewerId || payload.userId || AUTHOR_ID,
                content: payload.content,
                is_spoiler: payload.isSpoiler
            };
        }
    };

    const lfgRepository = {
        async createLfgPost(payload) {
            calls.createLfg.push(payload);
            return {
                id_lfg: LFG_ID,
                id_user: payload.userId || AUTHOR_ID,
                id_videogame: payload.videogameId,
                platform: payload.platform,
                spots_available: payload.spotsAvailable,
                scheduled_time: payload.scheduledTime,
                description: payload.description
            };
        }
    };

    const profileRepository = {
        async findProfileByUserId(userId) {
            return { id_user: userId, visibleName: "Gamer", bio: "", selectedVideogames: [] };
        },
        async updateProfile(userId, payload) {
            calls.updateProfile.push({ userId, payload });
            return {
                id_user: userId,
                username: "gamer1",
                ...payload,
                videogames: [{ id_videogame: VIDEOGAME_ID, name: "Elden Ring" }],
                isCompleted: true
            };
        }
    };

    const authRepository = {
        async findActiveSessionUser(tokenHash) {
            return tokenHash ? { id_user: SESSION_USER_ID, username: "gamer1" } : null;
        },
        async findConflictingAccount(username, email) {
            calls.findConflict.push({ username, email });
            return null;
        },
        async createAccountWithSession(accountData) {
            calls.createAccount.push(accountData);
            return {
                id_user: REGISTERED_USER_ID,
                username: accountData.username,
                email: accountData.email,
                birth_date: accountData.birthDate,
                gender: accountData.gender,
                display_name: "",
                profile_photo_url: ""
            };
        }
    };

    return {
        calls,
        dependencies: {
            videogameRepository,
            commentRepository,
            lfgRepository,
            profileRepository,
            authRepository,
            reportRepository
        }
    };
}

async function withServer(options, callback) {
    const { calls, dependencies } = createMockDependencies(options);
    const app = createApp(dependencies);
    const server = await new Promise((resolve) => {
        const instance = app.listen(0, "127.0.0.1", () => resolve(instance));
    });

    try {
        const baseUrl = `http://127.0.0.1:${server.address().port}`;
        await callback(baseUrl, calls);
    } finally {
        await new Promise((resolve, reject) => {
            server.close((error) => (error ? reject(error) : resolve()));
        });
    }
}

async function withMutedConsoleError(callback) {
    const originalError = console.error;
    const errors = [];
    console.error = (...args) => {
        errors.push(args);
    };

    try {
        await callback(errors);
    } finally {
        console.error = originalError;
    }
}

function sendJson(baseUrl, method, path, body, extraHeaders = {}) {
    return fetch(`${baseUrl}${path}`, {
        method,
        headers: {
            "Content-Type": "application/json",
            Origin: DEFAULT_ORIGIN,
            Cookie: SESSION_COOKIE,
            ...extraHeaders
        },
        body: JSON.stringify(body)
    });
}

function buildLfgPayload(description) {
    return {
        userId: AUTHOR_ID,
        videogameId: VIDEOGAME_ID,
        platform: "PC",
        spotsAvailable: 3,
        scheduledTime: "20:00-22:00",
        description
    };
}

function buildProfilePayload(visibleName, bio) {
    return {
        visibleName,
        bio,
        avatarUrl: "/uploads/avatar.png",
        selectedVideogames: [VIDEOGAME_ID]
    };
}

function buildRegistrationPayload(username) {
    return {
        username,
        email: `${username.toLowerCase()}@example.com`,
        birthDate: "2000-05-15",
        gender: "OTHER",
        password: "Password123!"
    };
}

describe("Automated moderation — POST /api/videogames/:id/posts", () => {
    it("should allow post without auto-report when content is clean", async () => {
        await withServer({}, async (baseUrl, calls) => {
            const res = await sendJson(baseUrl, "POST", `/api/videogames/${VIDEOGAME_ID}/posts`, {
                content: "Let's kill the boss in Diablo tonight!",
                userId: AUTHOR_ID
            });

            assert.equal(res.status, 201);
            const body = await res.json();
            assert.deepEqual(Object.keys(body), ["post"]);
            assert.equal(calls.createPost.length, 1);
            assert.equal(calls.createReport.length, 0);
        });
    });

    it("should allow post without auto-report when gaming URL slang or digits repeat", async () => {
        const cleanPosts = [
            "Mira este video, soy un crack https://youtu.be/abc",
            "Best Elden Ring Torrent jumps https://eldenring.wiki.fextralife.com/Torrent",
            "Score: 10000000 --------"
        ];

        await withServer({}, async (baseUrl, calls) => {
            for (const content of cleanPosts) {
                const res = await sendJson(
                    baseUrl,
                    "POST",
                    `/api/videogames/${VIDEOGAME_ID}/posts`,
                    { content, userId: AUTHOR_ID }
                );
                assert.equal(res.status, 201, `Expected 201 for "${content}"`);
            }
            assert.equal(calls.createPost.length, cleanPosts.length);
            assert.equal(calls.createReport.length, 0);
        });
    });

    it("should allow post without auto-report when only imageUrl is provided", async () => {
        await withServer({}, async (baseUrl, calls) => {
            const res = await sendJson(baseUrl, "POST", `/api/videogames/${VIDEOGAME_ID}/posts`, {
                imageUrl: "/uploads/screenshot.png",
                userId: AUTHOR_ID
            });

            assert.equal(res.status, 201);
            assert.equal(calls.createPost.length, 1);
            assert.equal(calls.createReport.length, 0);
        });
    });

    it("should block post with 400 and skip persistence when content is severe", async () => {
        await withServer({}, async (baseUrl, calls) => {
            const res = await sendJson(baseUrl, "POST", `/api/videogames/${VIDEOGAME_ID}/posts`, {
                content: "Eres un p.u.t.o tramposo en esta partida",
                userId: AUTHOR_ID
            });

            assert.equal(res.status, 400);
            const body = await res.json();
            assert.deepEqual(body, {
                error: INAPPROPRIATE_CONTENT_MESSAGE,
                errorKey: INAPPROPRIATE_CONTENT_ERROR_KEY
            });
            assert.equal(calls.createPost.length, 0);
            assert.equal(calls.createReport.length, 0);
        });
    });

    it("should save silently and create AUTO-MOD report when post is flagged", async () => {
        await withServer({}, async (baseUrl, calls) => {
            const res = await sendJson(baseUrl, "POST", `/api/videogames/${VIDEOGAME_ID}/posts`, {
                content: "Claim your free nitro right now!",
                userId: AUTHOR_ID
            });

            assert.equal(res.status, 201);
            const body = await res.json();
            assert.deepEqual(Object.keys(body), ["post"]);
            assert.equal(body.post.id_post, POST_ID);
            assert.equal(calls.createPost.length, 1);
            assert.equal(calls.createReport.length, 1);

            const report = calls.createReport[0];
            assert.equal(report.reporterId, SESSION_USER_ID);
            assert.equal(report.contentType, "POST");
            assert.equal(report.reportedContentId, POST_ID);
            assert.equal(report.reason, "SPAM");
            assert.ok(report.description.startsWith(`${AUTO_MOD_PREFIX} `));
            assert.ok(report.description.includes("Videogame post"));
        });
    });

    it("should still return 201 when auto-report creation fails on videogame post", async () => {
        await withMutedConsoleError(async (errors) => {
            await withServer({ failReport: true }, async (baseUrl, calls) => {
                const res = await sendJson(
                    baseUrl,
                    "POST",
                    `/api/videogames/${VIDEOGAME_ID}/posts`,
                    { content: "Claim your free nitro right now!", userId: AUTHOR_ID }
                );

                assert.equal(res.status, 201);
                const body = await res.json();
                assert.equal(body.post.id_post, POST_ID);
                assert.equal(calls.createPost.length, 1);
                assert.equal(calls.createReport.length, 1);
                assert.equal(errors.length, 1);
            });
        });
    });

    it("should still return 201 when reportRepository is not configured", async () => {
        await withServer({ omitReportRepository: true }, async (baseUrl, calls) => {
            const res = await sendJson(baseUrl, "POST", `/api/videogames/${VIDEOGAME_ID}/posts`, {
                content: "Claim your free nitro right now!",
                userId: AUTHOR_ID
            });

            assert.equal(res.status, 201);
            assert.equal(calls.createPost.length, 1);
        });
    });
});

describe("Automated moderation — POST /api/posts/:postId/comments", () => {
    it("should allow comment without auto-report when content is clean", async () => {
        await withServer({}, async (baseUrl, calls) => {
            const res = await sendJson(
                baseUrl,
                "POST",
                `/api/posts/${POST_ID}/comments`,
                { content: "Great headshot clip, GG!" },
                { Cookie: SESSION_COOKIE }
            );

            assert.equal(res.status, 201);
            const body = await res.json();
            assert.deepEqual(Object.keys(body), ["comment"]);
            assert.equal(calls.createComment.length, 1);
            assert.equal(calls.createReport.length, 0);
        });
    });

    it("should block comment with 400 and skip persistence when content is severe", async () => {
        await withServer({}, async (baseUrl, calls) => {
            const res = await sendJson(
                baseUrl,
                "POST",
                `/api/posts/${POST_ID}/comments`,
                { content: "Just kill yourself already" },
                { Cookie: SESSION_COOKIE }
            );

            assert.equal(res.status, 400);
            const body = await res.json();
            assert.deepEqual(body, {
                error: INAPPROPRIATE_CONTENT_MESSAGE,
                errorKey: INAPPROPRIATE_CONTENT_ERROR_KEY
            });
            assert.equal(calls.createComment.length, 0);
            assert.equal(calls.createReport.length, 0);
        });
    });

    it("should save silently and create AUTO-MOD report when comment is flagged", async () => {
        await withServer({}, async (baseUrl, calls) => {
            const res = await sendJson(
                baseUrl,
                "POST",
                `/api/posts/${POST_ID}/comments`,
                { content: "Eres un idiota jugando support" },
                { Cookie: SESSION_COOKIE }
            );

            assert.equal(res.status, 201);
            const body = await res.json();
            assert.deepEqual(Object.keys(body), ["comment"]);
            assert.equal(body.comment.id_comment, COMMENT_ID);
            assert.equal(calls.createComment.length, 1);
            assert.equal(calls.createReport.length, 1);

            const report = calls.createReport[0];
            assert.equal(report.reporterId, SESSION_USER_ID);
            assert.equal(report.contentType, "COMMENT");
            assert.equal(report.reportedContentId, COMMENT_ID);
            assert.equal(report.reason, "TOXICITY");
            assert.ok(report.description.startsWith(`${AUTO_MOD_PREFIX} `));
            assert.ok(report.description.includes("Post comment"));
        });
    });

    it("should still return 201 when auto-report creation fails on comment", async () => {
        await withMutedConsoleError(async (errors) => {
            await withServer({ failReport: true }, async (baseUrl, calls) => {
                const res = await sendJson(
                    baseUrl,
                    "POST",
                    `/api/posts/${POST_ID}/comments`,
                    { content: "Stop playing you noob" },
                    { Cookie: SESSION_COOKIE }
                );

                assert.equal(res.status, 201);
                const body = await res.json();
                assert.equal(body.comment.id_comment, COMMENT_ID);
                assert.equal(calls.createComment.length, 1);
                assert.equal(calls.createReport.length, 1);
                assert.equal(errors.length, 1);
            });
        });
    });
});

describe("Automated moderation — POST /api/lfg/posts", () => {
    it("should allow LFG post without auto-report when description is clean", async () => {
        await withServer({}, async (baseUrl, calls) => {
            const res = await sendJson(
                baseUrl,
                "POST",
                "/api/lfg/posts",
                buildLfgPayload("Looking for a chill cooperative shooter squad tonight.")
            );

            assert.equal(res.status, 201);
            const body = await res.json();
            assert.deepEqual(Object.keys(body), ["post"]);
            assert.equal(calls.createLfg.length, 1);
            assert.equal(calls.createReport.length, 0);
        });
    });

    it("should block LFG post with 400 and skip persistence when text is severe", async () => {
        await withServer({}, async (baseUrl, calls) => {
            const res = await sendJson(
                baseUrl,
                "POST",
                "/api/lfg/posts",
                buildLfgPayload("Descarga el juego desde fitgirl-repacks ahora mismo.")
            );

            assert.equal(res.status, 400);
            const body = await res.json();
            assert.deepEqual(body, {
                error: INAPPROPRIATE_CONTENT_MESSAGE,
                errorKey: INAPPROPRIATE_CONTENT_ERROR_KEY
            });
            assert.equal(calls.createLfg.length, 0);
            assert.equal(calls.createReport.length, 0);
        });
    });

    it("should save silently and create AUTO-MOD report when LFG post is flagged", async () => {
        await withServer({}, async (baseUrl, calls) => {
            const res = await sendJson(
                baseUrl,
                "POST",
                "/api/lfg/posts",
                buildLfgPayload("Busco equipo y alguien que comparta un crack gratis")
            );

            assert.equal(res.status, 201);
            const body = await res.json();
            assert.deepEqual(Object.keys(body), ["post"]);
            assert.equal(body.post.id_lfg, LFG_ID);
            assert.equal(calls.createLfg.length, 1);
            assert.equal(calls.createReport.length, 1);

            const report = calls.createReport[0];
            assert.equal(report.reporterId, SESSION_USER_ID);
            assert.equal(report.contentType, "POST");
            assert.equal(report.reportedContentId, LFG_ID);
            assert.equal(report.reason, "PIRACY");
            assert.ok(report.description.startsWith(`${AUTO_MOD_PREFIX} `));
            assert.ok(report.description.includes("LFG post"));
        });
    });

    it("should still return 201 when auto-report creation fails on LFG post", async () => {
        await withMutedConsoleError(async (errors) => {
            await withServer({ failReport: true }, async (baseUrl, calls) => {
                const res = await sendJson(
                    baseUrl,
                    "POST",
                    "/api/lfg/posts",
                    buildLfgPayload("JOIN MY CLAN RIGHT NOW FOR DAILY MATCHES")
                );

                assert.equal(res.status, 201);
                const body = await res.json();
                assert.equal(body.post.id_lfg, LFG_ID);
                assert.equal(calls.createLfg.length, 1);
                assert.equal(calls.createReport.length, 1);
                assert.equal(errors.length, 1);
            });
        });
    });
});

describe("Automated moderation — PUT /api/me/profile", () => {
    it("should allow profile update without auto-report when fields are clean", async () => {
        await withServer({}, async (baseUrl, calls) => {
            const res = await sendJson(
                baseUrl,
                "PUT",
                "/api/me/profile",
                buildProfilePayload("ShadowAssassin", "Playing Diablo and Doom every weekend."),
                { Cookie: SESSION_COOKIE }
            );

            assert.equal(res.status, 200);
            const body = await res.json();
            assert.deepEqual(Object.keys(body), ["profile"]);
            assert.equal(calls.updateProfile.length, 1);
            assert.equal(calls.createReport.length, 0);
        });
    });

    it("should allow profile update without auto-report when visibleName is Kike", async () => {
        await withServer({}, async (baseUrl, calls) => {
            const res = await sendJson(
                baseUrl,
                "PUT",
                "/api/me/profile",
                buildProfilePayload("Kike Martinez", "Hola soy Kike"),
                { Cookie: SESSION_COOKIE }
            );

            assert.equal(res.status, 200);
            assert.equal(calls.updateProfile.length, 1);
            assert.equal(calls.createReport.length, 0);
        });
    });

    it("should block profile update with 400 and skip save when text is severe", async () => {
        await withServer({}, async (baseUrl, calls) => {
            const res = await sendJson(
                baseUrl,
                "PUT",
                "/api/me/profile",
                buildProfilePayload("Free nitro fan", "Vendo nudes por mensaje privado"),
                { Cookie: SESSION_COOKIE }
            );

            assert.equal(res.status, 400);
            const body = await res.json();
            assert.deepEqual(body, {
                error: INAPPROPRIATE_CONTENT_MESSAGE,
                errorKey: INAPPROPRIATE_CONTENT_ERROR_KEY
            });
            assert.equal(calls.updateProfile.length, 0);
            assert.equal(calls.createReport.length, 0);
        });
    });

    it("should save silently and create AUTO-MOD report when profile is flagged", async () => {
        await withServer({}, async (baseUrl, calls) => {
            const res = await sendJson(
                baseUrl,
                "PUT",
                "/api/me/profile",
                buildProfilePayload("GamerOne", "Publico contenido +18 en mi perfil"),
                { Cookie: SESSION_COOKIE }
            );

            assert.equal(res.status, 200);
            const body = await res.json();
            assert.deepEqual(Object.keys(body), ["profile"]);
            assert.equal(body.profile.id_user, SESSION_USER_ID);
            assert.equal(calls.updateProfile.length, 1);
            assert.equal(calls.createReport.length, 1);

            const report = calls.createReport[0];
            assert.equal(report.reporterId, SESSION_USER_ID);
            assert.equal(report.contentType, "USER");
            assert.equal(report.reportedContentId, SESSION_USER_ID);
            assert.equal(report.reason, "INAPPROPRIATE");
            assert.ok(report.description.startsWith(`${AUTO_MOD_PREFIX} `));
            assert.ok(report.description.includes("Profile update"));
        });
    });

    it("should still return 200 when auto-report creation fails on profile update", async () => {
        await withMutedConsoleError(async (errors) => {
            await withServer({ failReport: true }, async (baseUrl, calls) => {
                const res = await sendJson(
                    baseUrl,
                    "PUT",
                    "/api/me/profile",
                    buildProfilePayload("Noob", "Casual player"),
                    { Cookie: SESSION_COOKIE }
                );

                assert.equal(res.status, 200);
                const body = await res.json();
                assert.equal(body.profile.id_user, SESSION_USER_ID);
                assert.equal(calls.updateProfile.length, 1);
                assert.equal(calls.createReport.length, 1);
                assert.equal(errors.length, 1);
            });
        });
    });
});

describe("Automated moderation — POST /api/auth/register", () => {
    it("should allow registration without auto-report when username is clean", async () => {
        await withServer({}, async (baseUrl, calls) => {
            const res = await sendJson(
                baseUrl,
                "POST",
                "/api/auth/register",
                buildRegistrationPayload("ShadowGamer")
            );

            assert.equal(res.status, 201);
            const body = await res.json();
            assert.deepEqual(Object.keys(body), ["user"]);
            assert.equal(calls.findConflict.length, 1);
            assert.equal(calls.createAccount.length, 1);
            assert.equal(calls.createReport.length, 0);
        });
    });

    it("should block registration with 400 before checks when username is severe", async () => {
        await withServer({}, async (baseUrl, calls) => {
            const res = await sendJson(
                baseUrl,
                "POST",
                "/api/auth/register",
                buildRegistrationPayload("p3nd3j0")
            );

            assert.equal(res.status, 400);
            const body = await res.json();
            assert.deepEqual(body, { errorKey: INAPPROPRIATE_CONTENT_ERROR_KEY });
            assert.equal(calls.findConflict.length, 0);
            assert.equal(calls.createAccount.length, 0);
            assert.equal(calls.createReport.length, 0);
        });
    });

    it("should block registration when username hides severe terms with underscores", async () => {
        const evasiveUsernames = [
            "p_u_t_o",
            "fuck_you",
            "el_pendejo",
            "puto_123",
            "_nazi_",
            "kys_now",
            "p3nd3j0_99"
        ];

        await withServer({}, async (baseUrl, calls) => {
            for (const username of evasiveUsernames) {
                const res = await sendJson(
                    baseUrl,
                    "POST",
                    "/api/auth/register",
                    buildRegistrationPayload(username)
                );

                assert.equal(res.status, 400, `Expected 400 for "${username}"`);
                const body = await res.json();
                assert.deepEqual(body, { errorKey: INAPPROPRIATE_CONTENT_ERROR_KEY });
            }
            assert.equal(calls.findConflict.length, 0);
            assert.equal(calls.createAccount.length, 0);
            assert.equal(calls.createReport.length, 0);
        });
    });

    it("should register silently and create AUTO-MOD report when username is flagged", async () => {
        await withServer({}, async (baseUrl, calls) => {
            const res = await sendJson(
                baseUrl,
                "POST",
                "/api/auth/register",
                buildRegistrationPayload("idiota")
            );

            assert.equal(res.status, 201);
            const body = await res.json();
            assert.deepEqual(Object.keys(body), ["user"]);
            assert.equal(body.user.id, REGISTERED_USER_ID);
            assert.equal(calls.createAccount.length, 1);
            assert.equal(calls.createReport.length, 1);

            const report = calls.createReport[0];
            assert.equal(report.reporterId, REGISTERED_USER_ID);
            assert.equal(report.contentType, "USER");
            assert.equal(report.reportedContentId, REGISTERED_USER_ID);
            assert.equal(report.reason, "TOXICITY");
            assert.ok(report.description.startsWith(`${AUTO_MOD_PREFIX} `));
            assert.ok(report.description.includes("Account registration username"));
        });
    });

    it("should still return 201 when auto-report creation fails on registration", async () => {
        await withMutedConsoleError(async (errors) => {
            await withServer({ failReport: true }, async (baseUrl, calls) => {
                const res = await sendJson(
                    baseUrl,
                    "POST",
                    "/api/auth/register",
                    buildRegistrationPayload("onlyfans")
                );

                assert.equal(res.status, 201);
                const body = await res.json();
                assert.equal(body.user.id, REGISTERED_USER_ID);
                assert.equal(calls.createAccount.length, 1);
                assert.equal(calls.createReport.length, 1);
                assert.equal(errors.length, 1);
            });
        });
    });
});
