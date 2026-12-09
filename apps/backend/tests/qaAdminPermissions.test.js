const crypto = require("node:crypto");
const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { createApp } = require("../src/app");
const { hashSessionToken } = require("../src/auth/sessionToken");
const { createReportRepository } = require("../src/repositories/reportRepository");
const { AUTO_MOD_PREFIX } = require("../src/moderation/contentModerator");

const ALLOWED_ORIGIN = "http://localhost:5173";
const FOREIGN_ORIGIN = "https://malicious.example";

const USER_REGULAR_ID = "11111111-1111-4111-8111-111111111111";
const USER_TARGET_ID = "22222222-2222-4222-8222-222222222222";
const USER_MOD_ID = "33333333-3333-4333-8333-333333333333";
const SPOOFED_REVIEWER_ID = "99999999-9999-4999-8999-999999999999";

const GAME_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const POST_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const COMMENT_ID = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";

const REGULAR_TOKEN = "qa-regular-session-token";
const MOD_TOKEN = "qa-moderator-session-token";
const REGULAR_COOKIE = `letsplay_session=${REGULAR_TOKEN}`;
const MOD_COOKIE = `letsplay_session=${MOD_TOKEN}`;

async function withModeratorUsernames(value, callback) {
    const previous = process.env.MODERATOR_USERNAMES;
    if (value === undefined) {
        delete process.env.MODERATOR_USERNAMES;
    } else {
        process.env.MODERATOR_USERNAMES = value;
    }

    try {
        await callback();
    } finally {
        if (previous === undefined) {
            delete process.env.MODERATOR_USERNAMES;
        } else {
            process.env.MODERATOR_USERNAMES = previous;
        }
    }
}

function createInMemoryModerationDb() {
    const users = [
        {
            id_user: USER_REGULAR_ID,
            username: "regular_user",
            display_name: "Regular User",
            description: "Just playing games",
            account_status: "ACTIVE"
        },
        {
            id_user: USER_TARGET_ID,
            username: "reported_user",
            display_name: "Reported User",
            description: "Target bio for CU-18 check",
            account_status: "ACTIVE"
        },
        {
            id_user: USER_MOD_ID,
            username: "admin_mod",
            display_name: "Admin Moderator",
            description: "Community moderator",
            account_status: "ACTIVE"
        }
    ];
    const posts = [
        {
            id_post: POST_ID,
            id_user: USER_TARGET_ID,
            id_videogame: GAME_ID,
            content: "Reported game post content",
            status: "ACTIVE"
        }
    ];
    const lfgPosts = [];
    const comments = [
        {
            id_comment: COMMENT_ID,
            id_post: POST_ID,
            id_user: USER_TARGET_ID,
            content: "Reported comment content"
        }
    ];
    const reports = [];
    const notifications = [];
    let userMutationCalls = 0;

    const findUserById = (id) => users.find((user) => user.id_user === id) || null;

    const prisma = {
        user: {
            async findFirst({ where }) {
                return users.find((user) => (
                    user.id_user === where.id_user
                    && (!where.account_status || user.account_status === where.account_status)
                )) || null;
            },
            async findMany({ where }) {
                const ids = new Set(where?.id_user?.in || []);
                return users.filter((user) => ids.has(user.id_user));
            },
            async update() {
                userMutationCalls += 1;
                return null;
            },
            async updateMany() {
                userMutationCalls += 1;
                return { count: 0 };
            },
            async delete() {
                userMutationCalls += 1;
                return null;
            },
            async deleteMany() {
                userMutationCalls += 1;
                return { count: 0 };
            }
        },
        post: {
            async findFirst({ where }) {
                return posts.find((post) => (
                    post.id_post === where.id_post
                    && (!where.status || post.status === where.status)
                )) || null;
            },
            async findUnique({ where }) {
                return posts.find((post) => post.id_post === where.id_post) || null;
            },
            async findMany({ where }) {
                const ids = new Set(where?.id_post?.in || []);
                return posts.filter((post) => ids.has(post.id_post));
            },
            async updateMany({ where, data }) {
                let count = 0;
                for (const post of posts) {
                    if (post.id_post === where.id_post) {
                        Object.assign(post, data);
                        count += 1;
                    }
                }
                return { count };
            }
        },
        lfgPost: {
            async findFirst({ where }) {
                return lfgPosts.find((post) => (
                    post.id_lfg === where.id_lfg
                    && (!where.status || post.status === where.status)
                )) || null;
            },
            async findMany({ where }) {
                const ids = new Set(where?.id_lfg?.in || []);
                return lfgPosts.filter((post) => ids.has(post.id_lfg));
            },
            async updateMany({ where, data }) {
                let count = 0;
                for (const post of lfgPosts) {
                    if (post.id_lfg === where.id_lfg) {
                        Object.assign(post, data);
                        count += 1;
                    }
                }
                return { count };
            }
        },
        comment: {
            async findFirst({ where }) {
                return comments.find((comment) => comment.id_comment === where.id_comment) || null;
            },
            async findUnique({ where }) {
                return comments.find((comment) => comment.id_comment === where.id_comment) || null;
            },
            async findMany({ where }) {
                const ids = new Set(where?.id_comment?.in || []);
                return comments.filter((comment) => ids.has(comment.id_comment));
            },
            async deleteMany({ where }) {
                let count = 0;
                for (let idx = comments.length - 1; idx >= 0; idx -= 1) {
                    if (comments[idx].id_comment === where.id_comment) {
                        comments.splice(idx, 1);
                        count += 1;
                    }
                }
                return { count };
            }
        },
        report: {
            async create({ data }) {
                const row = {
                    ...data,
                    evidence_url: null,
                    id_reviewed_by: null,
                    review_comment: null,
                    created_at: new Date(),
                    reviewed_at: null
                };
                reports.push(row);
                return { ...row };
            },
            async findMany({ where }) {
                const filtered = where?.status
                    ? reports.filter((item) => item.status === where.status)
                    : [...reports];
                return filtered
                    .sort((a, b) => b.created_at - a.created_at)
                    .map((item) => {
                        const reporter = findUserById(item.id_reporter);
                        const reviewer = item.id_reviewed_by
                            ? findUserById(item.id_reviewed_by)
                            : null;
                        return {
                            ...item,
                            User_Report_id_reporterToUser: {
                                username: reporter?.username || "unknown",
                                display_name: reporter?.display_name || "Unknown"
                            },
                            User_Report_id_reviewed_byToUser: reviewer
                                ? {
                                    username: reviewer.username,
                                    display_name: reviewer.display_name
                                }
                                : null
                        };
                    });
            },
            async findUnique({ where }) {
                const found = reports.find((item) => item.id_report === where.id_report);
                return found ? { ...found } : null;
            },
            async update({ where, data }) {
                const target = reports.find((item) => item.id_report === where.id_report);
                if (!target) {
                    const error = new Error("Record not found");
                    error.code = "P2025";
                    throw error;
                }
                for (const [key, value] of Object.entries(data)) {
                    if (value !== undefined) {
                        target[key] = value;
                    }
                }
                return { ...target };
            }
        },
        userNotifications: {
            async create({ data }) {
                notifications.push({ ...data });
                return { ...data };
            }
        },
        async $transaction(callback) {
            return callback(prisma);
        }
    };

    const sessions = new Map([
        [hashSessionToken(REGULAR_TOKEN), findUserById(USER_REGULAR_ID)],
        [hashSessionToken(MOD_TOKEN), findUserById(USER_MOD_ID)]
    ]);

    const authRepository = {
        async findActiveSessionUser(tokenHash) {
            return sessions.get(tokenHash) || null;
        }
    };

    const videogameRepository = {
        async findPublicVideogames() {
            return [];
        },
        async createPublicPostForVideogame(payload) {
            const created = {
                id_post: crypto.randomUUID(),
                id_user: payload.userId || USER_REGULAR_ID,
                id_videogame: payload.videogameId,
                content: payload.content,
                status: "ACTIVE"
            };
            posts.push(created);
            return created;
        }
    };

    return {
        prisma,
        users,
        posts,
        comments,
        reports,
        notifications,
        getUserMutationCalls: () => userMutationCalls,
        authRepository,
        videogameRepository,
        reportRepository: createReportRepository(prisma)
    };
}

async function withModerationServer(callback) {
    const db = createInMemoryModerationDb();
    const app = createApp({
        videogameRepository: db.videogameRepository,
        authRepository: db.authRepository,
        reportRepository: db.reportRepository
    });
    const server = await new Promise((resolve) => {
        const instance = app.listen(0, "127.0.0.1", () => resolve(instance));
    });
    const baseUrl = `http://127.0.0.1:${server.address().port}`;

    try {
        await callback(baseUrl, db);
    } finally {
        await new Promise((resolve, reject) => {
            server.close((err) => (err ? reject(err) : resolve()));
        });
    }
}

function sendJson(baseUrl, path, options = {}) {
    const { method = "GET", body, cookie, origin } = options;
    const headers = {};
    if (body !== undefined) {
        headers["Content-Type"] = "application/json";
    }
    if (cookie) {
        headers.Cookie = cookie;
    }
    if (origin) {
        headers.Origin = origin;
    }
    return fetch(`${baseUrl}${path}`, {
        method,
        headers,
        body: body !== undefined ? JSON.stringify(body) : undefined
    });
}

describe("QA 1.5 Admin & Moderation Access Control", () => {
    it(
        "should return 401 without session and 403 for non-moderators when enforcing moderation",
        async () => {
        await withModerationServer(async (baseUrl, db) => {
            const seeded = await db.reportRepository.createReport({
                reporterId: USER_REGULAR_ID,
                contentType: "POST",
                reportedContentId: POST_ID,
                reason: "SPAM",
                description: "Seeded report"
            });

            const unauthList = await sendJson(baseUrl, "/api/reports");
            const unauthPatch = await sendJson(baseUrl, `/api/reports/${seeded.id_report}`, {
                method: "PATCH",
                body: { status: "IN_REVIEW" },
                origin: ALLOWED_ORIGIN
            });
            const unauthRemove = await sendJson(
                baseUrl,
                `/api/reports/${seeded.id_report}/remove-content`,
                {
                    method: "POST",
                    body: { reviewComment: "Removed" },
                    origin: ALLOWED_ORIGIN
                }
            );
            assert.equal(unauthList.status, 401);
            assert.equal(unauthPatch.status, 401);
            assert.equal(unauthRemove.status, 401);

            await withModeratorUsernames("", async () => {
                const emptyList = await sendJson(baseUrl, "/api/reports", {
                    cookie: REGULAR_COOKIE
                });
                const emptyPatch = await sendJson(baseUrl, `/api/reports/${seeded.id_report}`, {
                    method: "PATCH",
                    body: { status: "IN_REVIEW" },
                    cookie: REGULAR_COOKIE,
                    origin: ALLOWED_ORIGIN
                });
                const emptyRemove = await sendJson(
                    baseUrl,
                    `/api/reports/${seeded.id_report}/remove-content`,
                    {
                        method: "POST",
                        body: { reviewComment: "Removed" },
                        cookie: REGULAR_COOKIE,
                        origin: ALLOWED_ORIGIN
                    }
                );
                assert.equal(emptyList.status, 403);
                assert.equal(emptyPatch.status, 403);
                assert.equal(emptyRemove.status, 403);
            });

            await withModeratorUsernames("admin_mod,other_admin", async () => {
                const nonModList = await sendJson(baseUrl, "/api/reports", {
                    cookie: REGULAR_COOKIE
                });
                const nonModPatch = await sendJson(baseUrl, `/api/reports/${seeded.id_report}`, {
                    method: "PATCH",
                    body: { status: "IN_REVIEW" },
                    cookie: REGULAR_COOKIE,
                    origin: ALLOWED_ORIGIN
                });
                const nonModRemove = await sendJson(
                    baseUrl,
                    `/api/reports/${seeded.id_report}/remove-content`,
                    {
                        method: "POST",
                        body: { reviewComment: "Removed" },
                        cookie: REGULAR_COOKIE,
                        origin: ALLOWED_ORIGIN
                    }
                );
                assert.equal(nonModList.status, 403);
                assert.equal(nonModPatch.status, 403);
                assert.equal(nonModRemove.status, 403);
            });
        });
    });

    it(
        "should return 403 Origin not allowed on report mutations when Origin is foreign",
        async () => {
        await withModeratorUsernames("admin_mod", async () => {
            await withModerationServer(async (baseUrl, db) => {
                const seeded = await db.reportRepository.createReport({
                    reporterId: USER_REGULAR_ID,
                    contentType: "POST",
                    reportedContentId: POST_ID,
                    reason: "SPAM",
                    description: "Seeded report"
                });

                const createRes = await sendJson(baseUrl, "/api/reports", {
                    method: "POST",
                    body: {
                        contentType: "POST",
                        reportedContentId: POST_ID,
                        reason: "SPAM",
                        description: "Cross-site report attempt"
                    },
                    cookie: REGULAR_COOKIE,
                    origin: FOREIGN_ORIGIN
                });
                assert.equal(createRes.status, 403);
                assert.deepEqual(await createRes.json(), { error: "Origin not allowed" });

                const patchRes = await sendJson(baseUrl, `/api/reports/${seeded.id_report}`, {
                    method: "PATCH",
                    body: { status: "IN_REVIEW" },
                    cookie: MOD_COOKIE,
                    origin: FOREIGN_ORIGIN
                });
                assert.equal(patchRes.status, 403);
                assert.deepEqual(await patchRes.json(), { error: "Origin not allowed" });

                const removeRes = await sendJson(
                    baseUrl,
                    `/api/reports/${seeded.id_report}/remove-content`,
                    {
                        method: "POST",
                        body: { reviewComment: "Attempt" },
                        cookie: MOD_COOKIE,
                        origin: FOREIGN_ORIGIN
                    }
                );
                assert.equal(removeRes.status, 403);
                assert.deepEqual(await removeRes.json(), { error: "Origin not allowed" });
            });
        });
    });

    it(
        "should enforce session, block self-reports, and strip [AUTO-MOD] when creating reports",
        async () => {
        await withModerationServer(async (baseUrl) => {
            const unauthCreate = await sendJson(baseUrl, "/api/reports", {
                method: "POST",
                body: {
                    contentType: "POST",
                    reportedContentId: POST_ID,
                    reason: "TOXICITY",
                    description: "Anonymous report"
                },
                origin: ALLOWED_ORIGIN
            });
            assert.equal(unauthCreate.status, 401);

            const selfReport = await sendJson(baseUrl, "/api/reports", {
                method: "POST",
                body: {
                    contentType: "USER",
                    reportedContentId: USER_REGULAR_ID,
                    reason: "OTHER",
                    description: "Trying to report myself"
                },
                cookie: REGULAR_COOKIE,
                origin: ALLOWED_ORIGIN
            });
            assert.equal(selfReport.status, 400);
            assert.deepEqual(await selfReport.json(), { error: "Cannot report yourself" });

            const onlyPrefixRes = await sendJson(baseUrl, "/api/reports", {
                method: "POST",
                body: {
                    contentType: "POST",
                    reportedContentId: POST_ID,
                    reason: "SPAM",
                    description: "[AUTO-MOD]   [auto-mod]"
                },
                cookie: REGULAR_COOKIE,
                origin: ALLOWED_ORIGIN
            });
            assert.equal(onlyPrefixRes.status, 400);

            const prefixedReport = await sendJson(baseUrl, "/api/reports", {
                method: "POST",
                body: {
                    contentType: "POST",
                    reportedContentId: POST_ID,
                    reason: "SPAM",
                    description: "[AUTO-MOD] [auto-mod] Manual spam report"
                },
                cookie: REGULAR_COOKIE,
                origin: ALLOWED_ORIGIN
            });
            const prefixedBody = await prefixedReport.json();
            assert.equal(prefixedReport.status, 201);
            assert.equal(prefixedBody.report.description, "Manual spam report");
            assert.equal(prefixedBody.report.id_reporter, USER_REGULAR_ID);
        });
    });
});

describe("QA 1.5 Authorized Moderator Workflow & CU-18 Protections", () => {
    it(
        "should allow moderators to review and attend reports without altering Users when acting",
        async () => {
        await withModeratorUsernames("  other_mod ,  Admin_Mod  ", async () => {
            await withModerationServer(async (baseUrl, db) => {
                const postReportRes = await sendJson(baseUrl, "/api/reports", {
                    method: "POST",
                    body: {
                        contentType: "POST",
                        reportedContentId: POST_ID,
                        reason: "TOXICITY",
                        description: "Abusive post"
                    },
                    cookie: REGULAR_COOKIE,
                    origin: ALLOWED_ORIGIN
                });
                const postReportId = (await postReportRes.json()).report.id_report;

                const commentReportRes = await sendJson(baseUrl, "/api/reports", {
                    method: "POST",
                    body: {
                        contentType: "COMMENT",
                        reportedContentId: COMMENT_ID,
                        reason: "TOXICITY",
                        description: "Abusive comment"
                    },
                    cookie: REGULAR_COOKIE,
                    origin: ALLOWED_ORIGIN
                });
                const commentReportId = (await commentReportRes.json()).report.id_report;

                const userReportRes = await sendJson(baseUrl, "/api/reports", {
                    method: "POST",
                    body: {
                        contentType: "USER",
                        reportedContentId: USER_TARGET_ID,
                        reason: "INAPPROPRIATE",
                        description: "Suspicious account bio"
                    },
                    cookie: REGULAR_COOKIE,
                    origin: ALLOWED_ORIGIN
                });
                const userReportId = (await userReportRes.json()).report.id_report;

                const autoModPostRes = await sendJson(
                    baseUrl,
                    `/api/videogames/${GAME_ID}/posts`,
                    {
                        method: "POST",
                        body: {
                            userId: USER_REGULAR_ID,
                            content: "Eres un manco idiota en este juego"
                        },
                        cookie: REGULAR_COOKIE,
                        origin: ALLOWED_ORIGIN
                    }
                );
                assert.equal(autoModPostRes.status, 201);

                const listAllRes = await sendJson(baseUrl, "/api/reports", {
                    cookie: MOD_COOKIE
                });
                const listAllBody = await listAllRes.json();
                assert.equal(listAllRes.status, 200);
                assert.equal(listAllBody.reports.length, 4);

                const types = new Set(listAllBody.reports.map((r) => r.content_type));
                assert.ok(types.has("POST"));
                assert.ok(types.has("COMMENT"));
                assert.ok(types.has("USER"));

                const autoModReport = listAllBody.reports.find(
                    (r) => r.description.startsWith(AUTO_MOD_PREFIX)
                );
                assert.ok(autoModReport);

                const inReviewRes = await sendJson(
                    baseUrl,
                    `/api/reports/${autoModReport.id_report}`,
                    {
                        method: "PATCH",
                        body: {
                            status: "IN_REVIEW",
                            reviewComment: "Investigating auto-mod flag",
                            reviewerId: SPOOFED_REVIEWER_ID
                        },
                        cookie: MOD_COOKIE,
                        origin: ALLOWED_ORIGIN
                    }
                );
                const inReviewBody = await inReviewRes.json();
                assert.equal(inReviewRes.status, 200);
                assert.equal(inReviewBody.report.status, "IN_REVIEW");
                assert.equal(inReviewBody.report.review_comment, "Investigating auto-mod flag");
                assert.equal(inReviewBody.report.id_reviewed_by, USER_MOD_ID);

                const filterInReviewRes = await sendJson(
                    baseUrl,
                    "/api/reports?status=IN_REVIEW",
                    { cookie: MOD_COOKIE }
                );
                const filterInReviewBody = await filterInReviewRes.json();
                assert.equal(filterInReviewRes.status, 200);
                assert.equal(filterInReviewBody.reports.length, 1);
                assert.equal(filterInReviewBody.reports[0].id_report, autoModReport.id_report);

                const closeRes = await sendJson(
                    baseUrl,
                    `/api/reports/${autoModReport.id_report}`,
                    {
                        method: "PATCH",
                        body: {
                            status: "CLOSED",
                            reviewComment: "Dismissed after review"
                        },
                        cookie: MOD_COOKIE,
                        origin: ALLOWED_ORIGIN
                    }
                );
                const closeBody = await closeRes.json();
                assert.equal(closeRes.status, 200);
                assert.equal(closeBody.report.status, "CLOSED");
                assert.equal(closeBody.report.review_comment, "Dismissed after review");
                assert.equal(closeBody.report.id_reviewed_by, USER_MOD_ID);

                const removePostRes = await sendJson(
                    baseUrl,
                    `/api/reports/${postReportId}/remove-content`,
                    {
                        method: "POST",
                        body: { reviewComment: "Post removed for toxicity" },
                        cookie: MOD_COOKIE,
                        origin: ALLOWED_ORIGIN
                    }
                );
                const removePostBody = await removePostRes.json();
                assert.equal(removePostRes.status, 200);
                assert.equal(removePostBody.contentRemoved, false);
                assert.equal(removePostBody.report.status, "ATTENDED");
                assert.equal(removePostBody.report.id_reviewed_by, USER_MOD_ID);
                assert.ok(removePostBody.report.removal_scheduled_at);
                const moderatedPost = db.posts.find((p) => p.id_post === POST_ID);
                assert.equal(moderatedPost.status, "ACTIVE");
                assert.equal(db.notifications.length, 1);
                assert.equal(db.notifications[0].type, "REMOVAL_SCHEDULED");

                const removeCommentRes = await sendJson(
                    baseUrl,
                    `/api/reports/${commentReportId}/remove-content`,
                    {
                        method: "POST",
                        body: { reviewComment: "Comment deleted for toxicity" },
                        cookie: MOD_COOKIE,
                        origin: ALLOWED_ORIGIN
                    }
                );
                const removeCommentBody = await removeCommentRes.json();
                assert.equal(removeCommentRes.status, 200);
                assert.equal(removeCommentBody.contentRemoved, false);
                assert.equal(removeCommentBody.report.status, "ATTENDED");
                assert.equal(db.comments.some((c) => c.id_comment === COMMENT_ID), true);

                const userBefore = {
                    ...db.users.find((u) => u.id_user === USER_TARGET_ID)
                };
                const attendUserRes = await sendJson(
                    baseUrl,
                    `/api/reports/${userReportId}/remove-content`,
                    {
                        method: "POST",
                        body: { reviewComment: "Reviewed user report per CU-18" },
                        cookie: MOD_COOKIE,
                        origin: ALLOWED_ORIGIN
                    }
                );
                const attendUserBody = await attendUserRes.json();
                assert.equal(attendUserRes.status, 200);
                assert.equal(attendUserBody.contentRemoved, true);
                assert.equal(attendUserBody.report.status, "ATTENDED");

                const userAfter = db.users.find((u) => u.id_user === USER_TARGET_ID);
                assert.deepEqual(userAfter, userBefore);
                assert.equal(userAfter.account_status, "ACTIVE");
                assert.equal(db.getUserMutationCalls(), 0);
            });
        });
    });
});
