const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { createApp } = require("../src/app");
const { DEMO_USER_ID, createReportRepository } = require("../src/repositories/reportRepository");
const { canModerate } = require("../src/auth/moderationPolicy");
const { hashSessionToken } = require("../src/auth/sessionToken");

const SAMPLE_CONTENT_ID = "33333333-3333-4333-8333-333333333333";
const SAMPLE_REPORTER_ID = "22222222-2222-4222-8222-222222222222";
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function createMockVideogameRepository() {
    return {
        async findPublicVideogames() {
            return [];
        },
        async findPublicVideogameFilters() {
            return { genres: [], platforms: [] };
        },
        async findPublicVideogameById() {
            return null;
        },
        async findRelatedCommunitiesByVideogameId() {
            return [];
        },
        async findPublicPostsByVideogameId() {
            return [];
        },
        async findCommentsByPostId() {
            return [];
        }
    };
}

const SAMPLE_REPORT_ID = "44444444-4444-4444-8444-444444444444";
const SAMPLE_REVIEWER_ID = "55555555-5555-4555-8555-555555555555";
const SAMPLE_SESSION_USER_ID = "66666666-6666-4666-8666-666666666666";
const SAMPLE_OWNER_ID = "77777777-7777-4777-8777-777777777777";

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

function createMockReportRepository(overrides = {}) {
    return {
        async createReport() {
            return null;
        },
        async findReports() {
            return [];
        },
        async findPriorityReports() {
            return [];
        },
        async updateReportStatus() {
            return null;
        },
        async removeReportedContentAndAttend() {
            return null;
        },
        ...overrides
    };
}

const allowModeration = (req, res, next) => next();

async function withServer(reportRepository, callback, options = {}) {
    const app = createApp({
        videogameRepository: createMockVideogameRepository(),
        reportRepository,
        authRepository: options.authRepository,
        requireModerator: options.enforceModeration ? undefined : allowModeration
    });
    const server = await new Promise((resolve) => {
        const instance = app.listen(0, "127.0.0.1", () => resolve(instance));
    });

    const address = server.address();
    const baseUrl = `http://127.0.0.1:${address.port}`;

    try {
        await callback(baseUrl);
    } finally {
        await new Promise((resolve, reject) => {
            server.close((err) => (err ? reject(err) : resolve()));
        });
    }
}

describe("reportsRouter", () => {
    it("POST /api/reports returns 400 for invalid contentType", async () => {
        await withServer(createMockReportRepository(), async (baseUrl) => {
            const response = await fetch(`${baseUrl}/api/reports`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    contentType: "INVALID",
                    reportedContentId: SAMPLE_CONTENT_ID,
                    reason: "SPAM",
                    description: "Spam post"
                })
            });
            const body = await response.json();

            assert.equal(response.status, 400);
            assert.deepEqual(body, { error: "Invalid content type" });
        });
    });

    it("POST /api/reports returns 400 for invalid reportedContentId UUID", async () => {
        await withServer(createMockReportRepository(), async (baseUrl) => {
            const response = await fetch(`${baseUrl}/api/reports`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    contentType: "POST",
                    reportedContentId: "not-a-uuid",
                    reason: "SPAM",
                    description: "Spam post"
                })
            });
            const body = await response.json();

            assert.equal(response.status, 400);
            assert.deepEqual(body, { error: "Invalid reported content id" });
        });
    });

    it("POST /api/reports returns 400 for invalid reason", async () => {
        await withServer(createMockReportRepository(), async (baseUrl) => {
            const response = await fetch(`${baseUrl}/api/reports`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    contentType: "POST",
                    reportedContentId: SAMPLE_CONTENT_ID,
                    reason: "UNKNOWN_REASON",
                    description: "Spam post"
                })
            });
            const body = await response.json();

            assert.equal(response.status, 400);
            assert.deepEqual(body, { error: "Invalid report reason" });
        });
    });

    it("POST /api/reports returns 400 for empty or whitespace description", async () => {
        await withServer(createMockReportRepository(), async (baseUrl) => {
            const response = await fetch(`${baseUrl}/api/reports`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    contentType: "COMMENT",
                    reportedContentId: SAMPLE_CONTENT_ID,
                    reason: "TOXICITY",
                    description: "   "
                })
            });
            const body = await response.json();

            assert.equal(response.status, 400);
            assert.deepEqual(body, { error: "Report description is required" });
        });
    });

    it("POST /api/reports returns 400 when reporterId is not a valid UUID", async () => {
        await withServer(createMockReportRepository(), async (baseUrl) => {
            const response = await fetch(`${baseUrl}/api/reports`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    reporterId: "bad-uuid",
                    contentType: "POST",
                    reportedContentId: SAMPLE_CONTENT_ID,
                    reason: "SPOILER",
                    description: "Unmarked ending spoiler"
                })
            });
            const body = await response.json();

            assert.equal(response.status, 400);
            assert.deepEqual(body, { error: "Invalid reporter id" });
        });
    });

    it("POST /api/reports returns 404 when reported content does not exist", async () => {
        const repository = createMockReportRepository({
            async createReport() {
                return null;
            }
        });

        await withServer(repository, async (baseUrl) => {
            const response = await fetch(`${baseUrl}/api/reports`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    contentType: "POST",
                    reportedContentId: SAMPLE_CONTENT_ID,
                    reason: "INAPPROPRIATE",
                    description: "Inappropriate image"
                })
            });
            const body = await response.json();

            assert.equal(response.status, 404);
            assert.deepEqual(body, { error: "Reported content not found" });
        });
    });

    it("POST /api/reports returns 201 with created report", async () => {
        const expectedReport = {
            id_report: "44444444-4444-4444-8444-444444444444",
            id_reporter: SAMPLE_REPORTER_ID,
            content_type: "POST",
            id_reported_content: SAMPLE_CONTENT_ID,
            reason: "SPOILER",
            description: "Contains boss spoiler",
            status: "PENDING",
            id_reviewed_by: null,
            created_at: "2026-01-01T00:00:00.000Z",
            reviewed_at: null
        };

        let capturedPayload = null;
        const repository = createMockReportRepository({
            async createReport(payload) {
                capturedPayload = payload;
                return expectedReport;
            }
        });

        await withServer(repository, async (baseUrl) => {
            const response = await fetch(`${baseUrl}/api/reports`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    reporterId: SAMPLE_REPORTER_ID,
                    contentType: "POST",
                    reportedContentId: SAMPLE_CONTENT_ID,
                    reason: "SPOILER",
                    description: "  Contains boss spoiler  "
                })
            });
            const body = await response.json();

            assert.equal(response.status, 201);
            assert.deepEqual(body, { report: expectedReport });
            assert.deepEqual(capturedPayload, {
                reporterId: SAMPLE_REPORTER_ID,
                contentType: "POST",
                reportedContentId: SAMPLE_CONTENT_ID,
                reason: "SPOILER",
                description: "Contains boss spoiler"
            });
        });
    });

    it("should strip leading AUTO-MOD prefixes when creating a manual report", async () => {
        const capturedDescriptions = [];
        const repository = createMockReportRepository({
            async createReport(payload) {
                capturedDescriptions.push(payload.description);
                return {
                    id_report: SAMPLE_REPORT_ID,
                    description: payload.description
                };
            }
        });

        await withServer(repository, async (baseUrl) => {
            const inputs = [
                "[AUTO-MOD] Spoofed automated report",
                "  [auto-mod]   [AUTO-MOD]   Actual user report  "
            ];

            for (const description of inputs) {
                const response = await fetch(`${baseUrl}/api/reports`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        reporterId: SAMPLE_REPORTER_ID,
                        contentType: "POST",
                        reportedContentId: SAMPLE_CONTENT_ID,
                        reason: "SPAM",
                        description
                    })
                });
                assert.equal(response.status, 201);
            }
        });

        assert.deepEqual(capturedDescriptions, [
            "Spoofed automated report",
            "Actual user report"
        ]);
    });

    it("should return 400 when description is empty after stripping AUTO-MOD prefix", async () => {
        const repository = createMockReportRepository({
            async createReport() {
                assert.fail("createReport must not run when description is only AUTO-MOD prefix");
            }
        });

        await withServer(repository, async (baseUrl) => {
            const invalidInputs = [
                "[AUTO-MOD]",
                "   [auto-mod]   [AUTO-MOD]   "
            ];

            for (const description of invalidInputs) {
                const response = await fetch(`${baseUrl}/api/reports`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        reporterId: SAMPLE_REPORTER_ID,
                        contentType: "POST",
                        reportedContentId: SAMPLE_CONTENT_ID,
                        reason: "SPAM",
                        description
                    })
                });
                const body = await response.json();

                assert.equal(response.status, 400);
                assert.deepEqual(body, { error: "Report description is required" });
            }
        });
    });

    it("GET /api/reports returns 400 for invalid status query param", async () => {
        await withServer(createMockReportRepository(), async (baseUrl) => {
            const response = await fetch(`${baseUrl}/api/reports?status=INVALID`);
            const body = await response.json();

            assert.equal(response.status, 400);
            assert.deepEqual(body, { error: "Invalid report status" });
        });
    });

    it("GET /api/reports returns 200 with reports and forwards optional status", async () => {
        const expectedReports = [
            {
                id_report: SAMPLE_REPORT_ID,
                status: "PENDING",
                reporter_username: "player1",
                reported_content_preview: "Spam message"
            }
        ];

        const capturedFilters = [];
        const repository = createMockReportRepository({
            async findReports(filters) {
                capturedFilters.push(filters);
                return expectedReports;
            }
        });

        await withServer(repository, async (baseUrl) => {
            const allResponse = await fetch(`${baseUrl}/api/reports`);
            const allBody = await allResponse.json();
            assert.equal(allResponse.status, 200);
            assert.deepEqual(allBody, { reports: expectedReports });

            const filteredResponse = await fetch(`${baseUrl}/api/reports?status=IN_REVIEW`);
            const filteredBody = await filteredResponse.json();
            assert.equal(filteredResponse.status, 200);
            assert.deepEqual(filteredBody, { reports: expectedReports });
        });

        assert.deepEqual(capturedFilters, [
            { status: undefined },
            { status: "IN_REVIEW" }
        ]);
    });

    it("GET /api/reports/priority returns 400 for an invalid or missing contentType", async () => {
        await withServer(createMockReportRepository(), async (baseUrl) => {
            const missingResponse = await fetch(`${baseUrl}/api/reports/priority`);
            const invalidResponse = await fetch(
                `${baseUrl}/api/reports/priority?contentType=COMMENT`
            );

            assert.equal(missingResponse.status, 400);
            assert.deepEqual(await missingResponse.json(), {
                error: "Invalid priority content type"
            });
            assert.equal(invalidResponse.status, 400);
            assert.deepEqual(await invalidResponse.json(), {
                error: "Invalid priority content type"
            });
        });
    });

    it("GET /api/reports/priority returns 400 for invalid minReporters or limit", async () => {
        await withServer(createMockReportRepository(), async (baseUrl) => {
            const reportersResponse = await fetch(
                `${baseUrl}/api/reports/priority?contentType=USER&minReporters=0`
            );
            const limitResponse = await fetch(
                `${baseUrl}/api/reports/priority?contentType=USER&limit=999`
            );

            assert.equal(reportersResponse.status, 400);
            assert.deepEqual(await reportersResponse.json(), { error: "Invalid min reporters" });
            assert.equal(limitResponse.status, 400);
            assert.deepEqual(await limitResponse.json(), { error: "Invalid priority limit" });
        });
    });

    it("should return 200 with ranked items and forward the priority filters", async () => {
        const expectedItems = [
            {
                content_type: "USER",
                id_reported_content: SAMPLE_CONTENT_ID,
                report_count: 4,
                distinct_reporter_count: 3
            }
        ];
        const capturedParams = [];
        const repository = createMockReportRepository({
            async findPriorityReports(params) {
                capturedParams.push(params);
                return expectedItems;
            }
        });

        await withServer(repository, async (baseUrl) => {
            const defaultResponse = await fetch(
                `${baseUrl}/api/reports/priority?contentType=USER`
            );
            const customResponse = await fetch(
                `${baseUrl}/api/reports/priority?contentType=POST&minReporters=3&limit=5`
            );

            assert.equal(defaultResponse.status, 200);
            assert.deepEqual(await defaultResponse.json(), { items: expectedItems });
            assert.equal(customResponse.status, 200);
        });

        assert.deepEqual(capturedParams, [
            { contentType: "USER", minReporters: 2, limit: 10 },
            { contentType: "POST", minReporters: 3, limit: 5 }
        ]);
    });

    it("PATCH /api/reports/:id returns 400 for invalid report id", async () => {
        await withServer(createMockReportRepository(), async (baseUrl) => {
            const response = await fetch(`${baseUrl}/api/reports/not-a-uuid`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ status: "IN_REVIEW" })
            });
            const body = await response.json();

            assert.equal(response.status, 400);
            assert.deepEqual(body, { error: "Invalid report id" });
        });
    });

    it("PATCH /api/reports/:id returns 400 for invalid status", async () => {
        await withServer(createMockReportRepository(), async (baseUrl) => {
            const response = await fetch(`${baseUrl}/api/reports/${SAMPLE_REPORT_ID}`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ status: "PENDING" })
            });
            const body = await response.json();

            assert.equal(response.status, 400);
            assert.deepEqual(body, { error: "Invalid report status" });
        });
    });

    it("PATCH /api/reports/:id returns 400 for invalid reviewComment or reviewerId", async () => {
        await withServer(createMockReportRepository(), async (baseUrl) => {
            const commentResponse = await fetch(`${baseUrl}/api/reports/${SAMPLE_REPORT_ID}`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ status: "CLOSED", reviewComment: 123 })
            });
            assert.equal(commentResponse.status, 400);
            assert.deepEqual(await commentResponse.json(), { error: "Invalid review comment" });

            const reviewerResponse = await fetch(`${baseUrl}/api/reports/${SAMPLE_REPORT_ID}`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ status: "CLOSED", reviewerId: "bad-uuid" })
            });
            assert.equal(reviewerResponse.status, 400);
            assert.deepEqual(await reviewerResponse.json(), { error: "Invalid reviewer id" });
        });
    });

    it("PATCH /api/reports/:id returns 404 when report does not exist", async () => {
        await withServer(createMockReportRepository(), async (baseUrl) => {
            const response = await fetch(`${baseUrl}/api/reports/${SAMPLE_REPORT_ID}`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ status: "ATTENDED", reviewComment: "Handled" })
            });
            const body = await response.json();

            assert.equal(response.status, 404);
            assert.deepEqual(body, { error: "Report not found" });
        });
    });

    it("PATCH /api/reports/:id returns 200 with updated report", async () => {
        const expectedReport = {
            id_report: SAMPLE_REPORT_ID,
            status: "CLOSED",
            id_reviewed_by: SAMPLE_REVIEWER_ID,
            review_comment: "No violation found"
        };

        let capturedPayload = null;
        const repository = createMockReportRepository({
            async updateReportStatus(payload) {
                capturedPayload = payload;
                return expectedReport;
            }
        });

        await withServer(repository, async (baseUrl) => {
            const response = await fetch(`${baseUrl}/api/reports/${SAMPLE_REPORT_ID}`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    status: "CLOSED",
                    reviewComment: "  No violation found  ",
                    reviewerId: SAMPLE_REVIEWER_ID
                })
            });
            const body = await response.json();

            assert.equal(response.status, 200);
            assert.deepEqual(body, { report: expectedReport });
            assert.deepEqual(capturedPayload, {
                reportId: SAMPLE_REPORT_ID,
                status: "CLOSED",
                reviewComment: "No violation found",
                reviewerId: SAMPLE_REVIEWER_ID
            });
        });
    });

    it("POST /api/reports/:id/remove-content returns 400 for invalid report id", async () => {
        await withServer(createMockReportRepository(), async (baseUrl) => {
            const response = await fetch(`${baseUrl}/api/reports/not-a-uuid/remove-content`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({})
            });
            const body = await response.json();

            assert.equal(response.status, 400);
            assert.deepEqual(body, { error: "Invalid report id" });
        });
    });

    it("POST /api/reports/:id/remove-content returns 404 when report does not exist", async () => {
        await withServer(createMockReportRepository(), async (baseUrl) => {
            const response = await fetch(`${baseUrl}/api/reports/${SAMPLE_REPORT_ID}/remove-content`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ reviewComment: "Removed" })
            });
            const body = await response.json();

            assert.equal(response.status, 404);
            assert.deepEqual(body, { error: "Report not found" });
        });
    });

    it("POST /api/reports/:id/remove-content returns 200 with report and contentRemoved true", async () => {
        const expectedReport = {
            id_report: SAMPLE_REPORT_ID,
            status: "ATTENDED",
            id_reviewed_by: SAMPLE_REVIEWER_ID,
            review_comment: "Removed spam post"
        };

        let capturedPayload = null;
        const repository = createMockReportRepository({
            async removeReportedContentAndAttend(payload) {
                capturedPayload = payload;
                return expectedReport;
            }
        });

        await withServer(repository, async (baseUrl) => {
            const response = await fetch(`${baseUrl}/api/reports/${SAMPLE_REPORT_ID}/remove-content`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    reviewComment: "  Removed spam post  ",
                    reviewerId: SAMPLE_REVIEWER_ID
                })
            });
            const body = await response.json();

            assert.equal(response.status, 200);
            assert.deepEqual(body, { report: expectedReport, contentRemoved: true });
            assert.deepEqual(capturedPayload, {
                reportId: SAMPLE_REPORT_ID,
                reviewComment: "Removed spam post",
                reviewerId: SAMPLE_REVIEWER_ID
            });
        });
    });

    it(
        "should use session id_user and ignore body.reporterId when authRepository has a session",
        async () => {
        const expectedReport = {
            id_report: SAMPLE_REPORT_ID,
            id_reporter: SAMPLE_SESSION_USER_ID,
            content_type: "USER",
            id_reported_content: SAMPLE_CONTENT_ID,
            reason: "TOXICITY",
            description: "Harassment in chat",
            status: "PENDING"
        };
        const rawToken = "valid-session-token";
        let capturedTokenHash = null;
        let capturedPayload = null;

        const authRepository = {
            async findActiveSessionUser(tokenHash) {
                capturedTokenHash = tokenHash;
                return { id_user: SAMPLE_SESSION_USER_ID, username: "reporter_user" };
            }
        };
        const repository = createMockReportRepository({
            async createReport(payload) {
                capturedPayload = payload;
                return expectedReport;
            }
        });

        await withServer(repository, async (baseUrl) => {
            const response = await fetch(`${baseUrl}/api/reports`, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    Cookie: `letsplay_session=${rawToken}`
                },
                body: JSON.stringify({
                    reporterId: SAMPLE_REPORTER_ID,
                    contentType: "USER",
                    reportedContentId: SAMPLE_CONTENT_ID,
                    reason: "TOXICITY",
                    description: "Harassment in chat"
                })
            });
            const body = await response.json();

            assert.equal(response.status, 201);
            assert.deepEqual(body, { report: expectedReport });
            assert.equal(capturedTokenHash, hashSessionToken(rawToken));
            assert.equal(capturedPayload.reporterId, SAMPLE_SESSION_USER_ID);
        }, { authRepository });
    });

    it(
        "should return 400 when a user attempts to report themselves via session or body",
        async () => {
        const authRepository = {
            async findActiveSessionUser() {
                return { id_user: SAMPLE_SESSION_USER_ID, username: "self_user" };
            }
        };
        const repository = createMockReportRepository({
            async createReport() {
                assert.fail("createReport must not run on self-report");
            }
        });

        await withServer(repository, async (baseUrl) => {
            const sessionResponse = await fetch(`${baseUrl}/api/reports`, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    Cookie: "letsplay_session=session-token"
                },
                body: JSON.stringify({
                    contentType: "USER",
                    reportedContentId: SAMPLE_SESSION_USER_ID.toUpperCase(),
                    reason: "OTHER",
                    description: "Reporting myself"
                })
            });
            assert.equal(sessionResponse.status, 400);
            assert.deepEqual(await sessionResponse.json(), { error: "Cannot report yourself" });
        }, { authRepository });

        await withServer(repository, async (baseUrl) => {
            const bodyResponse = await fetch(`${baseUrl}/api/reports`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    reporterId: SAMPLE_REPORTER_ID,
                    contentType: "USER",
                    reportedContentId: SAMPLE_REPORTER_ID.toUpperCase(),
                    reason: "OTHER",
                    description: "Reporting myself"
                })
            });
            assert.equal(bodyResponse.status, 400);
            assert.deepEqual(await bodyResponse.json(), { error: "Cannot report yourself" });
        });
    });

    it("should return 404 when reporting a USER that is missing or not active", async () => {
        const prisma = createFakePrisma({
            user: {
                async findFirst() {
                    return null;
                }
            },
            report: {
                async create() {
                    assert.fail("create must not run when target user is missing or inactive");
                }
            }
        });
        const repository = createReportRepository(prisma);

        await withServer(repository, async (baseUrl) => {
            const response = await fetch(`${baseUrl}/api/reports`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    reporterId: SAMPLE_REPORTER_ID,
                    contentType: "USER",
                    reportedContentId: SAMPLE_CONTENT_ID,
                    reason: "SPAM",
                    description: "Inactive user"
                })
            });
            const body = await response.json();

            assert.equal(response.status, 404);
            assert.deepEqual(body, { error: "Reported content not found" });
        });
    });

    it(
        "should return 401 on POST /api/reports without a valid session when authRepository is set",
        async () => {
            const authRepository = {
                async findActiveSessionUser() {
                    return null;
                }
            };
            const repository = createMockReportRepository({
                async createReport() {
                    assert.fail("createReport must not run without a valid session");
                }
            });

            await withServer(repository, async (baseUrl) => {
                const response = await fetch(`${baseUrl}/api/reports`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        reporterId: SAMPLE_REPORTER_ID,
                        contentType: "USER",
                        reportedContentId: SAMPLE_CONTENT_ID,
                        reason: "TOXICITY",
                        description: "Unauthenticated report attempt"
                    })
                });
                const body = await response.json();

                assert.equal(response.status, 401);
                assert.deepEqual(body, { error: "Authentication required" });
            }, { authRepository });
        }
    );

    it(
        "should return 403 on POST and PATCH /api/reports for a foreign Origin with authRepository",
        async () => {
            const authRepository = {
                async findActiveSessionUser() {
                    return { id_user: SAMPLE_SESSION_USER_ID, username: "mod_alpha" };
                }
            };
            const repository = createMockReportRepository({
                async createReport() {
                    assert.fail("createReport must not run for a foreign Origin");
                },
                async updateReportStatus() {
                    assert.fail("updateReportStatus must not run for a foreign Origin");
                }
            });

            await withModeratorUsernames("mod_alpha", async () => {
                await withServer(repository, async (baseUrl) => {
                    const postResponse = await fetch(`${baseUrl}/api/reports`, {
                        method: "POST",
                        headers: {
                            "Content-Type": "application/json",
                            Origin: "https://evil.example",
                            Cookie: "letsplay_session=mod-token"
                        },
                        body: JSON.stringify({
                            contentType: "USER",
                            reportedContentId: SAMPLE_CONTENT_ID,
                            reason: "SPAM",
                            description: "Cross-origin report"
                        })
                    });
                    assert.equal(postResponse.status, 403);
                    assert.deepEqual(await postResponse.json(), { error: "Origin not allowed" });

                    const patchResponse = await fetch(
                        `${baseUrl}/api/reports/${SAMPLE_REPORT_ID}`,
                        {
                            method: "PATCH",
                            headers: {
                                "Content-Type": "application/json",
                                Origin: "https://evil.example",
                                Cookie: "letsplay_session=mod-token"
                            },
                            body: JSON.stringify({ status: "CLOSED" })
                        }
                    );
                    assert.equal(patchResponse.status, 403);
                    assert.deepEqual(await patchResponse.json(), { error: "Origin not allowed" });
                }, { enforceModeration: true, authRepository });
            });
        }
    );
});

describe("reportsRouter moderation access", () => {
    it("should return 401 for GET /api/reports when the request has no session cookie", async () => {
        await withServer(createMockReportRepository(), async (baseUrl) => {
            const response = await fetch(`${baseUrl}/api/reports`);
            assert.equal(response.status, 401);
        }, { enforceModeration: true });
    });

    it("should return 401 when the priority ranking has no session cookie", async () => {
        await withServer(createMockReportRepository(), async (baseUrl) => {
            const response = await fetch(`${baseUrl}/api/reports/priority?contentType=USER`);
            assert.equal(response.status, 401);
        }, { enforceModeration: true });
    });

    it("should return 403 when the account cannot moderate the priority ranking", async () => {
        const authRepository = {
            async findActiveSessionUser() {
                return { id_user: SAMPLE_REPORTER_ID, username: "player_one" };
            }
        };
        await withServer(createMockReportRepository(), async (baseUrl) => {
            const response = await fetch(`${baseUrl}/api/reports/priority?contentType=POST`, {
                headers: { Cookie: "letsplay_session=session-token" }
            });
            const body = await response.json();

            assert.equal(response.status, 403);
            assert.equal(body.error, "Moderation permission required");
        }, { enforceModeration: true, authRepository });
    });

    it("should return 403 for PATCH /api/reports/:id when the session account cannot moderate", async () => {
        const authRepository = {
            async findActiveSessionUser() {
                return { id_user: SAMPLE_REPORTER_ID, username: "player_one" };
            }
        };
        await withServer(createMockReportRepository(), async (baseUrl) => {
            const response = await fetch(`${baseUrl}/api/reports/${SAMPLE_CONTENT_ID}`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json", Cookie: "letsplay_session=session-token" },
                body: JSON.stringify({ status: "CLOSED" })
            });
            const body = await response.json();
            assert.equal(response.status, 403);
            assert.equal(body.error, "Moderation permission required");
        }, { enforceModeration: true, authRepository });
    });

    it(
        "should return 200 for GET /api/reports when session user is in MODERATOR_USERNAMES",
        async () => {
        const authRepository = {
            async findActiveSessionUser() {
                return { id_user: SAMPLE_REVIEWER_ID, username: "Mod_Alpha" };
            }
        };
        const expectedReports = [{ id_report: SAMPLE_REPORT_ID, status: "PENDING" }];
        const repository = createMockReportRepository({
            async findReports() {
                return expectedReports;
            }
        });

        await withModeratorUsernames(" admin_one , mod_alpha , ", async () => {
            await withServer(repository, async (baseUrl) => {
                const response = await fetch(`${baseUrl}/api/reports`, {
                    headers: { Cookie: "letsplay_session=mod-token" }
                });
                const body = await response.json();

                assert.equal(response.status, 200);
                assert.deepEqual(body, { reports: expectedReports });
            }, { enforceModeration: true, authRepository });
        });
    });

    it(
        "should use authenticated moderator id_user as reviewerId on PATCH and remove-content",
        async () => {
        const authRepository = {
            async findActiveSessionUser() {
                return { id_user: SAMPLE_SESSION_USER_ID, username: "mod_alpha" };
            }
        };
        let patchPayload = null;
        let removePayload = null;
        const repository = createMockReportRepository({
            async updateReportStatus(payload) {
                patchPayload = payload;
                return { id_report: SAMPLE_REPORT_ID, status: "CLOSED" };
            },
            async removeReportedContentAndAttend(payload) {
                removePayload = payload;
                return { id_report: SAMPLE_REPORT_ID, status: "ATTENDED" };
            }
        });

        await withModeratorUsernames("mod_alpha", async () => {
            await withServer(repository, async (baseUrl) => {
                const patchResponse = await fetch(`${baseUrl}/api/reports/${SAMPLE_REPORT_ID}`, {
                    method: "PATCH",
                    headers: {
                        "Content-Type": "application/json",
                        Cookie: "letsplay_session=mod-token"
                    },
                    body: JSON.stringify({
                        status: "CLOSED",
                        reviewerId: SAMPLE_REVIEWER_ID
                    })
                });
                assert.equal(patchResponse.status, 200);

                const removeResponse = await fetch(
                    `${baseUrl}/api/reports/${SAMPLE_REPORT_ID}/remove-content`,
                    {
                        method: "POST",
                        headers: {
                            "Content-Type": "application/json",
                            Cookie: "letsplay_session=mod-token"
                        },
                        body: JSON.stringify({
                            reviewComment: "Handled",
                            reviewerId: SAMPLE_REVIEWER_ID
                        })
                    }
                );
                assert.equal(removeResponse.status, 200);
            }, { enforceModeration: true, authRepository });
        });

        assert.equal(patchPayload.reviewerId, SAMPLE_SESSION_USER_ID);
        assert.equal(removePayload.reviewerId, SAMPLE_SESSION_USER_ID);
    });
});

describe("moderationPolicy", () => {
    it("should return false when MODERATOR_USERNAMES is missing or empty", async () => {
        await withModeratorUsernames(undefined, async () => {
            assert.equal(canModerate({ username: "admin" }), false);
        });

        await withModeratorUsernames("   , ,  ", async () => {
            assert.equal(canModerate({ username: "admin" }), false);
        });
    });

    it(
        "should match usernames case-insensitively with trimming and reject invalid users",
        async () => {
        await withModeratorUsernames(" ModOne ,  admin_two ,, ", async () => {
            assert.equal(canModerate({ username: "modone" }), true);
            assert.equal(canModerate({ username: "ADMIN_TWO" }), true);
            assert.equal(canModerate({ username: "  ModOne  " }), true);
            assert.equal(canModerate({ username: "regular_user" }), false);
            assert.equal(canModerate({ username: "   " }), false);
            assert.equal(canModerate({ username: 123 }), false);
            assert.equal(canModerate(null), false);
            assert.equal(canModerate(undefined), false);
        });
    });
});

function createFakePrisma(models) {
    const prisma = { ...models };
    prisma.$transaction = async (work) => work(prisma);
    return prisma;
}

const UNEXPECTED_LOOKUP = async () => {
    assert.fail("no content lookup is expected for this content type");
};

describe("reportRepository", () => {
    it("createReport returns null when neither active post nor open LFG post is found", async () => {
        const lookups = [];
        const prisma = createFakePrisma({
            post: {
                async findFirst(args) {
                    lookups.push(args);
                    return null;
                }
            },
            lfgPost: {
                async findFirst(args) {
                    lookups.push(args);
                    return null;
                }
            },
            report: {
                async create() {
                    assert.fail("create must not run when the content is missing");
                }
            }
        });

        const repository = createReportRepository(prisma);
        const result = await repository.createReport({
            contentType: "POST",
            reportedContentId: SAMPLE_CONTENT_ID,
            reason: "SPAM",
            description: "Spam link"
        });

        assert.equal(result, null);
        assert.equal(lookups.length, 2);
        assert.deepEqual(lookups[0].where, { id_post: SAMPLE_CONTENT_ID, status: "ACTIVE" });
        assert.deepEqual(lookups[1].where, { id_lfg: SAMPLE_CONTENT_ID, status: "OPEN" });
    });

    it("createReport accepts an open LfgPost when no active Post is found", async () => {
        const createdRow = {
            id_report: "generated",
            id_reporter: DEMO_USER_ID,
            content_type: "POST",
            id_reported_content: SAMPLE_CONTENT_ID,
            reason: "TOXICITY",
            description: "Toxic LFG listing",
            status: "PENDING",
            id_reviewed_by: null,
            created_at: "2026-01-01T00:00:00.000Z",
            reviewed_at: null
        };
        const creates = [];
        const prisma = createFakePrisma({
            post: {
                async findFirst() {
                    return null;
                }
            },
            lfgPost: {
                async findFirst() {
                    return { id_lfg: SAMPLE_CONTENT_ID };
                }
            },
            report: {
                async create(args) {
                    creates.push(args);
                    return createdRow;
                }
            }
        });

        const repository = createReportRepository(prisma);
        const result = await repository.createReport({
            contentType: "POST",
            reportedContentId: SAMPLE_CONTENT_ID,
            reason: "TOXICITY",
            description: "Toxic LFG listing"
        });

        assert.deepEqual(result, createdRow);
        assert.equal(creates.length, 1);
        assert.equal(creates[0].data.content_type, "POST");
        assert.equal(creates[0].data.id_reported_content, SAMPLE_CONTENT_ID);
    });

    it("createReport returns null when comment is not found", async () => {
        const lookups = [];
        const prisma = createFakePrisma({
            comment: {
                async findFirst(args) {
                    lookups.push(args);
                    return null;
                }
            },
            report: {
                async create() {
                    assert.fail("create must not run when the comment is missing");
                }
            }
        });

        const repository = createReportRepository(prisma);
        const result = await repository.createReport({
            contentType: "COMMENT",
            reportedContentId: SAMPLE_CONTENT_ID,
            reason: "TOXICITY",
            description: "Insult"
        });

        assert.equal(result, null);
        assert.equal(lookups.length, 1);
        assert.deepEqual(lookups[0].where, { id_comment: SAMPLE_CONTENT_ID });
    });

    it("createReport inserts with generated UUID, demo user, and PENDING status when reporterId is omitted", async () => {
        const creates = [];
        const prisma = createFakePrisma({
            post: {
                async findFirst() {
                    return { id_post: SAMPLE_CONTENT_ID };
                }
            },
            lfgPost: {
                async findFirst() {
                    return null;
                }
            },
            report: {
                async create(args) {
                    creates.push(args);
                    return { id_report: args.data.id_report };
                }
            }
        });

        const repository = createReportRepository(prisma);
        await repository.createReport({
            contentType: "POST",
            reportedContentId: SAMPLE_CONTENT_ID,
            reason: "PIRACY",
            description: "Pirated link"
        });

        assert.equal(creates.length, 1);
        assert.match(creates[0].data.id_report, UUID_REGEX);
        assert.deepEqual(creates[0].data, {
            id_report: creates[0].data.id_report,
            id_reporter: DEMO_USER_ID,
            content_type: "POST",
            id_reported_content: SAMPLE_CONTENT_ID,
            reason: "PIRACY",
            description: "Pirated link",
            status: "PENDING"
        });
    });

    it("createReport uses explicit reporterId for COMMUNITY without content lookup", async () => {
        const creates = [];
        const prisma = createFakePrisma({
            post: { findFirst: UNEXPECTED_LOOKUP },
            comment: { findFirst: UNEXPECTED_LOOKUP },
            user: { findFirst: UNEXPECTED_LOOKUP },
            report: {
                async create(args) {
                    creates.push(args);
                    return { id_report: args.data.id_report };
                }
            }
        });

        const repository = createReportRepository(prisma);
        await repository.createReport({
            reporterId: SAMPLE_REPORTER_ID,
            contentType: "COMMUNITY",
            reportedContentId: SAMPLE_CONTENT_ID,
            reason: "OTHER",
            description: "Off-topic community"
        });

        assert.equal(creates.length, 1);
        assert.equal(creates[0].data.id_reporter, SAMPLE_REPORTER_ID);
        assert.equal(creates[0].data.content_type, "COMMUNITY");
    });

    it(
        "should return null when creating a USER report for a missing or inactive user",
        async () => {
        const lookups = [];
        const prisma = createFakePrisma({
            user: {
                async findFirst(args) {
                    lookups.push(args);
                    return null;
                }
            },
            report: {
                async create() {
                    assert.fail("create must not run when the target user is not active");
                }
            }
        });

        const repository = createReportRepository(prisma);
        const result = await repository.createReport({
            reporterId: SAMPLE_REPORTER_ID,
            contentType: "USER",
            reportedContentId: SAMPLE_CONTENT_ID,
            reason: "TOXICITY",
            description: "Abusive user"
        });

        assert.equal(result, null);
        assert.equal(lookups.length, 1);
        assert.deepEqual(lookups[0], {
            where: { id_user: SAMPLE_CONTENT_ID, account_status: "ACTIVE" },
            select: { id_user: true }
        });
    });

    it("should create a USER report when the target user is ACTIVE", async () => {
        const creates = [];
        const lookups = [];
        const prisma = createFakePrisma({
            user: {
                async findFirst(args) {
                    lookups.push(args);
                    return { id_user: SAMPLE_CONTENT_ID };
                }
            },
            report: {
                async create(args) {
                    creates.push(args);
                    return { id_report: args.data.id_report, content_type: args.data.content_type };
                }
            }
        });

        const repository = createReportRepository(prisma);
        const result = await repository.createReport({
            reporterId: SAMPLE_REPORTER_ID,
            contentType: "USER",
            reportedContentId: SAMPLE_CONTENT_ID,
            reason: "TOXICITY",
            description: "Harassment"
        });

        assert.equal(lookups.length, 1);
        assert.deepEqual(lookups[0].where, {
            id_user: SAMPLE_CONTENT_ID,
            account_status: "ACTIVE"
        });
        assert.equal(creates.length, 1);
        assert.equal(creates[0].data.content_type, "USER");
        assert.equal(creates[0].data.id_reporter, SAMPLE_REPORTER_ID);
        assert.equal(creates[0].data.id_reported_content, SAMPLE_CONTENT_ID);
        assert.equal(result.content_type, "USER");
    });

    it(
        "should resolve content_author, preview, and status for USER reports in findReports",
        async () => {
        const userWithBioId = "77777777-7777-4777-8777-777777777777";
        const userWithoutBioId = "88888888-8888-4888-8888-888888888888";
        const missingUserId = "99999999-9999-4999-8999-999999999999";
        const baseRow = {
            id_reporter: SAMPLE_REPORTER_ID,
            content_type: "USER",
            reason: "TOXICITY",
            description: "Abuse",
            evidence_url: null,
            status: "PENDING",
            id_reviewed_by: null,
            review_comment: null,
            created_at: "2026-01-01T00:00:00.000Z",
            reviewed_at: null,
            User_Report_id_reporterToUser: { username: "reporter", display_name: "Reporter" },
            User_Report_id_reviewed_byToUser: null
        };
        const userQueries = [];
        const prisma = createFakePrisma({
            report: {
                async findMany() {
                    return [
                        { ...baseRow, id_report: "r1", id_reported_content: userWithBioId },
                        { ...baseRow, id_report: "r2", id_reported_content: userWithoutBioId },
                        { ...baseRow, id_report: "r3", id_reported_content: missingUserId }
                    ];
                }
            },
            post: { async findMany() { return []; } },
            lfgPost: { async findMany() { return []; } },
            comment: { async findMany() { return []; } },
            user: {
                async findMany(args) {
                    userQueries.push(args);
                    return [
                        {
                            id_user: userWithBioId,
                            username: "toxic_player",
                            display_name: "Toxic Player",
                            description: "  Main support player  ",
                            account_status: "ACTIVE"
                        },
                        {
                            id_user: userWithoutBioId,
                            username: "silent_user",
                            display_name: null,
                            description: "   ",
                            account_status: "DELETED"
                        }
                    ];
                }
            }
        });

        const repository = createReportRepository(prisma);
        const reports = await repository.findReports();

        assert.equal(userQueries.length, 1);
        assert.deepEqual(userQueries[0], {
            where: { id_user: { in: [userWithBioId, userWithoutBioId, missingUserId] } },
            select: {
                id_user: true,
                username: true,
                display_name: true,
                description: true,
                account_status: true
            }
        });

        assert.equal(reports[0].content_author, "Toxic Player (@toxic_player)");
        assert.equal(reports[0].reported_content_preview, "Main support player");
        assert.equal(reports[0].reported_content_status, "ACTIVE");

        assert.equal(reports[1].content_author, "@silent_user");
        assert.equal(reports[1].reported_content_preview, "@silent_user");
        assert.equal(reports[1].reported_content_status, "DELETED");

        assert.equal(reports[2].content_author, null);
        assert.equal(reports[2].reported_content_preview, null);
        assert.equal(reports[2].reported_content_status, null);
    });

    it("findReports maps reporter, reviewer, and reported content with optional status filter", async () => {
        const reportQueries = [];
        const reportRow = {
            id_report: SAMPLE_REPORT_ID,
            id_reporter: SAMPLE_REPORTER_ID,
            content_type: "POST",
            id_reported_content: SAMPLE_CONTENT_ID,
            reason: "SPAM",
            description: "Spam",
            evidence_url: null,
            status: "PENDING",
            id_reviewed_by: null,
            review_comment: null,
            created_at: "2026-01-01T00:00:00.000Z",
            reviewed_at: null,
            User_Report_id_reporterToUser: { username: "reporter", display_name: "Reporter" },
            User_Report_id_reviewed_byToUser: null
        };
        const prisma = createFakePrisma({
            report: {
                async findMany(args) {
                    reportQueries.push(args);
                    return [reportRow];
                }
            },
            post: {
                async findMany() {
                    return [{ id_post: SAMPLE_CONTENT_ID, content: "Buy now", status: "ACTIVE" }];
                }
            },
            lfgPost: {
                async findMany() {
                    return [];
                }
            },
            comment: {
                async findMany() {
                    return [];
                }
            }
        });

        const repository = createReportRepository(prisma);
        const allReports = await repository.findReports();
        await repository.findReports({ status: "PENDING" });

        assert.equal(allReports.length, 1);
        assert.deepEqual(allReports[0], {
            id_report: SAMPLE_REPORT_ID,
            id_reporter: SAMPLE_REPORTER_ID,
            content_type: "POST",
            id_reported_content: SAMPLE_CONTENT_ID,
            reason: "SPAM",
            description: "Spam",
            evidence_url: null,
            status: "PENDING",
            id_reviewed_by: null,
            review_comment: null,
            created_at: "2026-01-01T00:00:00.000Z",
            reviewed_at: null,
            reporter_username: "reporter",
            reporter_display_name: "Reporter",
            reviewer_username: null,
            reviewer_display_name: null,
            reported_content_preview: "Buy now",
            reported_content_status: "ACTIVE"
        });
        assert.equal(reportQueries[0].where, undefined);
        assert.deepEqual(reportQueries[0].orderBy, { created_at: "desc" });
        assert.deepEqual(reportQueries[1].where, { status: "PENDING" });
    });

    it("updateReportStatus sets reviewer and reviewed_at and returns null when missing", async () => {
        const updates = [];
        const updatedRow = {
            id_report: SAMPLE_REPORT_ID,
            status: "IN_REVIEW",
            id_reviewed_by: DEMO_USER_ID,
            review_comment: "Checking"
        };
        const prisma = createFakePrisma({
            report: {
                async update(args) {
                    updates.push(args);
                    if (updates.length === 1) {
                        throw Object.assign(new Error("Record not found"), { code: "P2025" });
                    }
                    return updatedRow;
                }
            }
        });

        const repository = createReportRepository(prisma);
        const missing = await repository.updateReportStatus({
            reportId: SAMPLE_REPORT_ID,
            status: "IN_REVIEW"
        });
        const updated = await repository.updateReportStatus({
            reportId: SAMPLE_REPORT_ID,
            status: "IN_REVIEW",
            reviewComment: "  Checking  "
        });

        assert.equal(missing, null);
        assert.deepEqual(updated, updatedRow);
        assert.deepEqual(updates[1].where, { id_report: SAMPLE_REPORT_ID });
        assert.equal(updates[1].data.status, "IN_REVIEW");
        assert.equal(updates[1].data.review_comment, "Checking");
        assert.equal(updates[1].data.id_reviewed_by, DEMO_USER_ID);
        assert.ok(updates[1].data.reviewed_at instanceof Date);
    });

    it("updateReportStatus rethrows unexpected database errors", async () => {
        const prisma = createFakePrisma({
            report: {
                async update() {
                    throw new Error("DB failure");
                }
            }
        });

        const repository = createReportRepository(prisma);
        await assert.rejects(
            () => repository.updateReportStatus({ reportId: SAMPLE_REPORT_ID, status: "CLOSED" }),
            /DB failure/
        );
    });

    it("should schedule the removal of a Post and notify its author when a moderator removes it", async () => {
        const calls = [];
        const attendedRow = { id_report: SAMPLE_REPORT_ID, status: "ATTENDED" };
        const prisma = createFakePrisma({
            report: {
                async findUnique() {
                    return {
                        id_report: SAMPLE_REPORT_ID,
                        content_type: "POST",
                        id_reported_content: SAMPLE_CONTENT_ID,
                        review_comment: null,
                        removal_scheduled_at: null
                    };
                },
                async update(args) {
                    calls.push({ model: "report", args });
                    return attendedRow;
                }
            },
            post: {
                async findUnique() {
                    return { id_user: SAMPLE_OWNER_ID };
                },
                async updateMany() {
                    assert.fail("the Post must not be deleted before the grace period");
                }
            },
            userNotifications: {
                async create(args) {
                    calls.push({ model: "userNotifications", args });
                    return args.data;
                }
            }
        });

        const repository = createReportRepository(prisma);
        const result = await repository.removeReportedContentAndAttend({
            reportId: SAMPLE_REPORT_ID,
            reviewerId: SAMPLE_REVIEWER_ID
        });

        assert.deepEqual(result, attendedRow);
        assert.equal(calls[0].model, "userNotifications");
        assert.equal(calls[0].args.data.id_user, SAMPLE_OWNER_ID);
        assert.equal(calls[0].args.data.type, "REMOVAL_SCHEDULED");
        assert.equal(calls[1].args.data.status, "ATTENDED");
        assert.ok(calls[1].args.data.removal_scheduled_at instanceof Date);
    });

    it("should schedule the removal of an LfgPost when no Post matches the reported id", async () => {
        const calls = [];
        const prisma = createFakePrisma({
            report: {
                async findUnique() {
                    return {
                        id_report: SAMPLE_REPORT_ID,
                        content_type: "POST",
                        id_reported_content: SAMPLE_CONTENT_ID,
                        review_comment: "Earlier note",
                        removal_scheduled_at: null
                    };
                },
                async update(args) {
                    calls.push({ model: "report", args });
                    return { id_report: SAMPLE_REPORT_ID, status: "ATTENDED" };
                }
            },
            post: {
                async findUnique() {
                    return null;
                },
                async updateMany() {
                    assert.fail("no Post must be updated when the reported id is an LfgPost");
                }
            },
            lfgPost: {
                async findUnique() {
                    return { id_user: SAMPLE_OWNER_ID };
                },
                async updateMany() {
                    assert.fail("the LfgPost must not be cancelled before the grace period");
                }
            },
            userNotifications: {
                async create(args) {
                    calls.push({ model: "userNotifications", args });
                    return args.data;
                }
            }
        });

        const repository = createReportRepository(prisma);
        await repository.removeReportedContentAndAttend({
            reportId: SAMPLE_REPORT_ID,
            reviewComment: "Scheduled LFG removal"
        });

        assert.equal(calls[0].args.data.id_user, SAMPLE_OWNER_ID);
        assert.equal(calls[1].args.data.review_comment, "Scheduled LFG removal");
        assert.ok(calls[1].args.data.removal_scheduled_at instanceof Date);
    });

    it("should keep the existing review comment and schedule the Comment removal when none is sent", async () => {
        const reportUpdates = [];
        const prisma = createFakePrisma({
            report: {
                async findUnique() {
                    return {
                        id_report: SAMPLE_REPORT_ID,
                        content_type: "COMMENT",
                        id_reported_content: SAMPLE_CONTENT_ID,
                        review_comment: "Earlier note",
                        removal_scheduled_at: null
                    };
                },
                async update(args) {
                    reportUpdates.push(args);
                    return { id_report: SAMPLE_REPORT_ID, status: "ATTENDED" };
                }
            },
            comment: {
                async findUnique() {
                    return { id_user: SAMPLE_OWNER_ID };
                },
                async deleteMany() {
                    assert.fail("the Comment must not be deleted before the grace period");
                }
            },
            userNotifications: {
                async create(args) {
                    return args.data;
                }
            }
        });

        const repository = createReportRepository(prisma);
        await repository.removeReportedContentAndAttend({ reportId: SAMPLE_REPORT_ID });

        assert.equal(reportUpdates[0].data.review_comment, "Earlier note");
        assert.ok(reportUpdates[0].data.removal_scheduled_at instanceof Date);
    });

    it("removeReportedContentAndAttend returns null when the report does not exist", async () => {
        const prisma = createFakePrisma({
            report: {
                async findUnique() {
                    return null;
                },
                async update() {
                    assert.fail("update must not run when the report is missing");
                }
            }
        });

        const repository = createReportRepository(prisma);
        const result = await repository.removeReportedContentAndAttend({ reportId: SAMPLE_REPORT_ID });

        assert.equal(result, null);
    });

    it(
        "should not alter user accounts when removeReportedContentAndAttend handles a USER report",
        async () => {
        const reportUpdates = [];
        const prisma = createFakePrisma({
            report: {
                async findUnique() {
                    return {
                        id_report: SAMPLE_REPORT_ID,
                        content_type: "USER",
                        id_reported_content: SAMPLE_CONTENT_ID,
                        review_comment: null
                    };
                },
                async update(args) {
                    reportUpdates.push(args);
                    return { id_report: SAMPLE_REPORT_ID, status: "ATTENDED" };
                }
            },
            user: {
                async update() {
                    assert.fail("user.update must not run for USER reports");
                },
                async updateMany() {
                    assert.fail("user.updateMany must not run for USER reports");
                },
                async delete() {
                    assert.fail("user.delete must not run for USER reports");
                },
                async deleteMany() {
                    assert.fail("user.deleteMany must not run for USER reports");
                }
            }
        });

        const repository = createReportRepository(prisma);
        const result = await repository.removeReportedContentAndAttend({
            reportId: SAMPLE_REPORT_ID,
            reviewerId: SAMPLE_REVIEWER_ID
        });

        assert.deepEqual(result, { id_report: SAMPLE_REPORT_ID, status: "ATTENDED" });
        assert.equal(reportUpdates.length, 1);
        assert.equal(reportUpdates[0].data.status, "ATTENDED");
    });

    it("removeReportedContentAndAttend propagates errors so the transaction can roll back", async () => {
        const prisma = createFakePrisma({
            report: {
                async findUnique() {
                    throw new Error("DB failure");
                }
            }
        });

        const repository = createReportRepository(prisma);
        await assert.rejects(
            () => repository.removeReportedContentAndAttend({ reportId: SAMPLE_REPORT_ID }),
            /DB failure/
        );
    });

    it(
        "should rank posts by distinct human reporters and skip groups below the threshold",
        async () => {
        const reportedPostId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
        const lonelyPostId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
        const secondReporterId = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
        const reportQueries = [];
        const reportRow = {
            content_type: "POST",
            description: "Spam",
            status: "PENDING"
        };
        const prisma = createFakePrisma({
            report: {
                async findMany(args) {
                    reportQueries.push(args);
                    return [
                        {
                            ...reportRow,
                            id_report: "r1",
                            id_reporter: SAMPLE_REPORTER_ID,
                            id_reported_content: reportedPostId,
                            created_at: "2026-01-01T00:00:00.000Z"
                        },
                        {
                            ...reportRow,
                            id_report: "r2",
                            id_reporter: secondReporterId,
                            id_reported_content: reportedPostId,
                            created_at: "2026-01-02T00:00:00.000Z"
                        },
                        {
                            ...reportRow,
                            id_report: "r3",
                            id_reporter: SAMPLE_REPORTER_ID,
                            id_reported_content: reportedPostId,
                            created_at: "2026-01-03T00:00:00.000Z"
                        },
                        {
                            ...reportRow,
                            id_report: "r4",
                            id_reporter: DEMO_USER_ID,
                            id_reported_content: reportedPostId,
                            description: "[AUTO-MOD] Flagged Post (SPAM): spam_urls",
                            created_at: "2026-01-04T00:00:00.000Z"
                        },
                        {
                            ...reportRow,
                            id_report: "r5",
                            id_reporter: SAMPLE_REPORTER_ID,
                            id_reported_content: lonelyPostId,
                            created_at: "2026-01-05T00:00:00.000Z"
                        }
                    ];
                }
            },
            post: {
                async findMany() {
                    return [
                        {
                            id_post: reportedPostId,
                            id_user: DEMO_USER_ID,
                            content: "Buy now",
                            status: "ACTIVE"
                        },
                        {
                            id_post: lonelyPostId,
                            id_user: DEMO_USER_ID,
                            content: "Hello",
                            status: "ACTIVE"
                        }
                    ];
                }
            },
            lfgPost: { async findMany() { return []; } },
            comment: { async findMany() { return []; } },
            user: {
                async findMany() {
                    assert.fail("accounts must not be queried when ranking posts");
                }
            }
        });

        const repository = createReportRepository(prisma);
        const items = await repository.findPriorityReports({
            contentType: "POST",
            minReporters: 2,
            limit: 10
        });

        assert.deepEqual(reportQueries[0].where, { status: { in: ["PENDING", "IN_REVIEW"] } });
        assert.equal(items.length, 1);
        assert.deepEqual(items[0], {
            content_type: "POST",
            id_reported_content: reportedPostId,
            report_count: 4,
            distinct_reporter_count: 2,
            auto_mod_count: 1,
            last_reported_at: "2026-01-04T00:00:00.000Z",
            report_ids: ["r1", "r2", "r3", "r4"],
            reported_content_preview: "Buy now",
            reported_content_status: "ACTIVE"
        });
    });

    it(
        "should attribute post and comment reports to the author account",
        async () => {
        const reportedAccountId = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
        const otherAccountId = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
        const postId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
        const commentId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
        const secondReporterId = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
        const thirdReporterId = "ffffffff-ffff-4fff-8fff-ffffffffffff";
        const userQueries = [];
        const prisma = createFakePrisma({
            report: {
                async findMany() {
                    return [
                        {
                            id_report: "r1",
                            id_reporter: SAMPLE_REPORTER_ID,
                            content_type: "USER",
                            id_reported_content: reportedAccountId,
                            description: "Harassment",
                            created_at: "2026-01-01T00:00:00.000Z"
                        },
                        {
                            id_report: "r2",
                            id_reporter: secondReporterId,
                            content_type: "POST",
                            id_reported_content: postId,
                            description: "Spam",
                            created_at: "2026-01-02T00:00:00.000Z"
                        },
                        {
                            id_report: "r3",
                            id_reporter: thirdReporterId,
                            content_type: "COMMENT",
                            id_reported_content: commentId,
                            description: "Insult",
                            created_at: "2026-01-03T00:00:00.000Z"
                        },
                        {
                            id_report: "r4",
                            id_reporter: SAMPLE_REPORTER_ID,
                            content_type: "POST",
                            id_reported_content: postId,
                            description: "Spam again",
                            created_at: "2026-01-04T00:00:00.000Z"
                        }
                    ];
                }
            },
            post: {
                async findMany() {
                    return [
                        {
                            id_post: postId,
                            id_user: reportedAccountId,
                            content: "Buy now",
                            status: "ACTIVE"
                        }
                    ];
                }
            },
            lfgPost: { async findMany() { return []; } },
            comment: {
                async findMany() {
                    return [
                        { id_comment: commentId, id_user: reportedAccountId, content: "Insult" }
                    ];
                }
            },
            user: {
                async findMany(args) {
                    userQueries.push(args);
                    return [
                        {
                            id_user: reportedAccountId,
                            username: "toxic_player",
                            display_name: "Toxic Player",
                            description: "  Main support player  ",
                            account_status: "ACTIVE"
                        },
                        {
                            id_user: otherAccountId,
                            username: "quiet_player",
                            display_name: null,
                            description: "",
                            account_status: "ACTIVE"
                        }
                    ];
                }
            }
        });

        const repository = createReportRepository(prisma);
        const items = await repository.findPriorityReports({
            contentType: "USER",
            minReporters: 2,
            limit: 10
        });

        assert.deepEqual(userQueries[userQueries.length - 1].where, {
            id_user: { in: [reportedAccountId] }
        });
        assert.equal(items.length, 1);
        assert.deepEqual(items[0], {
            content_type: "USER",
            id_reported_content: reportedAccountId,
            report_count: 4,
            distinct_reporter_count: 3,
            auto_mod_count: 0,
            last_reported_at: "2026-01-04T00:00:00.000Z",
            report_ids: ["r1", "r2", "r3", "r4"],
            content_author: "Toxic Player (@toxic_player)",
            reported_content_preview: "Main support player",
            reported_content_status: "ACTIVE"
        });
    });
});

describe("reportsRouter received reports and appeals", () => {
    const SESSION_HEADERS = { Cookie: "letsplay_session=session-token" };
    const SAMPLE_APPEAL_ID = "88888888-8888-4888-8888-888888888888";

    async function withAuthenticatedServer(repository, callback) {
        const authRepository = {
            async findActiveSessionUser() {
                return { id_user: SAMPLE_OWNER_ID, username: "owner_player" };
            }
        };
        await withServer(repository, callback, { authRepository });
    }

    it("GET /api/reports/received returns 200 with the account reports for the session user", async () => {
        const capturedUserIds = [];
        const expectedReports = [{ id_report: SAMPLE_REPORT_ID, status: "PENDING", appeal: null }];
        const repository = createMockReportRepository({
            async findReceivedReports(userId) {
                capturedUserIds.push(userId);
                return expectedReports;
            }
        });

        await withAuthenticatedServer(repository, async (baseUrl) => {
            const response = await fetch(`${baseUrl}/api/reports/received`, { headers: SESSION_HEADERS });
            const body = await response.json();

            assert.equal(response.status, 200);
            assert.deepEqual(body, { reports: expectedReports });
        });
        assert.deepEqual(capturedUserIds, [SAMPLE_OWNER_ID]);
    });

    it("GET /api/reports/received/:id returns 400 for an invalid report id", async () => {
        await withAuthenticatedServer(createMockReportRepository(), async (baseUrl) => {
            const response = await fetch(`${baseUrl}/api/reports/received/not-a-uuid`, {
                headers: SESSION_HEADERS
            });
            const body = await response.json();

            assert.equal(response.status, 400);
            assert.deepEqual(body, { error: "Invalid report id" });
        });
    });

    it("GET /api/reports/received/:id returns 404 when the report is not from the account", async () => {
        const repository = createMockReportRepository({
            async findReceivedReport() {
                return null;
            }
        });

        await withAuthenticatedServer(repository, async (baseUrl) => {
            const response = await fetch(`${baseUrl}/api/reports/received/${SAMPLE_REPORT_ID}`, {
                headers: SESSION_HEADERS
            });
            const body = await response.json();

            assert.equal(response.status, 404);
            assert.deepEqual(body, { error: "Report not found" });
        });
    });

    it("POST /api/reports/received/:id/appeals returns 400 for an invalid appeal type", async () => {
        await withAuthenticatedServer(createMockReportRepository(), async (baseUrl) => {
            const response = await fetch(`${baseUrl}/api/reports/received/${SAMPLE_REPORT_ID}/appeals`, {
                method: "POST",
                headers: { ...SESSION_HEADERS, "Content-Type": "application/json" },
                body: JSON.stringify({ appealType: "OTHER", message: "Please review" })
            });
            const body = await response.json();

            assert.equal(response.status, 400);
            assert.deepEqual(body, { error: "Invalid appeal type" });
        });
    });

    it("POST /api/reports/received/:id/appeals returns 400 when the message is blank", async () => {
        await withAuthenticatedServer(createMockReportRepository(), async (baseUrl) => {
            const response = await fetch(`${baseUrl}/api/reports/received/${SAMPLE_REPORT_ID}/appeals`, {
                method: "POST",
                headers: { ...SESSION_HEADERS, "Content-Type": "application/json" },
                body: JSON.stringify({ appealType: "MISTAKE", message: "   " })
            });
            const body = await response.json();

            assert.equal(response.status, 400);
            assert.deepEqual(body, { error: "Appeal message is required" });
        });
    });

    it("POST /api/reports/received/:id/appeals returns 400 when the message exceeds 1000 characters", async () => {
        await withAuthenticatedServer(createMockReportRepository(), async (baseUrl) => {
            const response = await fetch(`${baseUrl}/api/reports/received/${SAMPLE_REPORT_ID}/appeals`, {
                method: "POST",
                headers: { ...SESSION_HEADERS, "Content-Type": "application/json" },
                body: JSON.stringify({ appealType: "MISTAKE", message: "a".repeat(1001) })
            });
            const body = await response.json();

            assert.equal(response.status, 400);
            assert.deepEqual(body, { error: "Appeal message is too long" });
        });
    });

    it("POST /api/reports/received/:id/appeals returns 404 when the report is not from the account", async () => {
        const repository = createMockReportRepository({
            async createReportAppeal() {
                return { error: "APPEAL_NOT_FOUND" };
            }
        });

        await withAuthenticatedServer(repository, async (baseUrl) => {
            const response = await fetch(`${baseUrl}/api/reports/received/${SAMPLE_REPORT_ID}/appeals`, {
                method: "POST",
                headers: { ...SESSION_HEADERS, "Content-Type": "application/json" },
                body: JSON.stringify({ appealType: "UNJUST", message: "Please review" })
            });
            const body = await response.json();

            assert.equal(response.status, 404);
            assert.deepEqual(body, { error: "Report not found" });
        });
    });

    it("POST /api/reports/received/:id/appeals returns 409 when the report is closed", async () => {
        const repository = createMockReportRepository({
            async createReportAppeal() {
                return { error: "REPORT_CLOSED" };
            }
        });

        await withAuthenticatedServer(repository, async (baseUrl) => {
            const response = await fetch(`${baseUrl}/api/reports/received/${SAMPLE_REPORT_ID}/appeals`, {
                method: "POST",
                headers: { ...SESSION_HEADERS, "Content-Type": "application/json" },
                body: JSON.stringify({ appealType: "UNJUST", message: "Please review" })
            });
            const body = await response.json();

            assert.equal(response.status, 409);
            assert.deepEqual(body, { error: "Closed reports cannot be appealed" });
        });
    });

    it("POST /api/reports/received/:id/appeals returns 409 when the report was already appealed", async () => {
        const repository = createMockReportRepository({
            async createReportAppeal() {
                return { error: "APPEAL_EXISTS" };
            }
        });

        await withAuthenticatedServer(repository, async (baseUrl) => {
            const response = await fetch(`${baseUrl}/api/reports/received/${SAMPLE_REPORT_ID}/appeals`, {
                method: "POST",
                headers: { ...SESSION_HEADERS, "Content-Type": "application/json" },
                body: JSON.stringify({ appealType: "UNJUST", message: "Please review" })
            });
            const body = await response.json();

            assert.equal(response.status, 409);
            assert.deepEqual(body, { error: "Report already appealed" });
        });
    });

    it("POST /api/reports/received/:id/appeals returns 201 with the trimmed message when created", async () => {
        const capturedPayloads = [];
        const createdAppeal = { id_appeal: SAMPLE_APPEAL_ID, status: "PENDING" };
        const repository = createMockReportRepository({
            async createReportAppeal(payload) {
                capturedPayloads.push(payload);
                return { appeal: createdAppeal };
            }
        });

        await withAuthenticatedServer(repository, async (baseUrl) => {
            const response = await fetch(`${baseUrl}/api/reports/received/${SAMPLE_REPORT_ID}/appeals`, {
                method: "POST",
                headers: { ...SESSION_HEADERS, "Content-Type": "application/json" },
                body: JSON.stringify({ appealType: "MISTAKE", message: "  The post was misread.  " })
            });
            const body = await response.json();

            assert.equal(response.status, 201);
            assert.deepEqual(body, { appeal: createdAppeal });
        });
        assert.deepEqual(capturedPayloads[0], {
            userId: SAMPLE_OWNER_ID,
            reportId: SAMPLE_REPORT_ID,
            appealType: "MISTAKE",
            message: "The post was misread."
        });
    });

    it("GET /api/reports/appeals returns 400 for an invalid appeal status", async () => {
        await withServer(createMockReportRepository(), async (baseUrl) => {
            const response = await fetch(`${baseUrl}/api/reports/appeals?status=IN_REVIEW`);
            const body = await response.json();

            assert.equal(response.status, 400);
            assert.deepEqual(body, { error: "Invalid appeal status" });
        });
    });

    it("PATCH /api/reports/appeals/:id returns 400 when the review status is not ACCEPTED or REJECTED", async () => {
        await withServer(createMockReportRepository(), async (baseUrl) => {
            const response = await fetch(`${baseUrl}/api/reports/appeals/${SAMPLE_APPEAL_ID}`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ status: "PENDING" })
            });
            const body = await response.json();

            assert.equal(response.status, 400);
            assert.deepEqual(body, { error: "Invalid appeal status" });
        });
    });

    it("PATCH /api/reports/appeals/:id returns 404 when the appeal is missing or already reviewed", async () => {
        const repository = createMockReportRepository({
            async reviewReportAppeal() {
                return null;
            }
        });

        await withServer(repository, async (baseUrl) => {
            const response = await fetch(`${baseUrl}/api/reports/appeals/${SAMPLE_APPEAL_ID}`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ status: "REJECTED" })
            });
            const body = await response.json();

            assert.equal(response.status, 404);
            assert.deepEqual(body, { error: "Appeal not found or already reviewed" });
        });
    });

    it("PATCH /api/reports/appeals/:id returns 200 with the reviewed appeal and a trimmed comment", async () => {
        const capturedPayloads = [];
        const reviewedAppeal = { id_appeal: SAMPLE_APPEAL_ID, status: "ACCEPTED" };
        const repository = createMockReportRepository({
            async reviewReportAppeal(payload) {
                capturedPayloads.push(payload);
                return reviewedAppeal;
            }
        });

        await withServer(repository, async (baseUrl) => {
            const response = await fetch(`${baseUrl}/api/reports/appeals/${SAMPLE_APPEAL_ID}`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ status: "ACCEPTED", reviewComment: "  Content was correct.  " })
            });
            const body = await response.json();

            assert.equal(response.status, 200);
            assert.deepEqual(body, { appeal: reviewedAppeal });
        });
        assert.equal(capturedPayloads[0].reviewComment, "Content was correct.");
    });
});

describe("reportRepository received reports and appeals", () => {
    function createReceivedFakePrisma({ post, lfgPost, comment, report, user, ...rest }) {
        return createFakePrisma({
            post: { async findMany() { return []; }, ...post },
            lfgPost: { async findMany() { return []; }, ...lfgPost },
            comment: { async findMany() { return []; }, ...comment },
            report: { async findMany() { return []; }, ...report },
            user: { async findMany() { return []; }, ...user },
            ...rest
        });
    }

    it("should cancel the scheduled removal when an appeal is created", async () => {
        const reportUpdates = [];
        const prisma = createReceivedFakePrisma({
            report: {
                async findFirst() {
                    return {
                        id_report: SAMPLE_REPORT_ID,
                        content_type: "POST",
                        id_reported_content: SAMPLE_CONTENT_ID,
                        reason: "SPAM",
                        description: "Spam",
                        status: "ATTENDED",
                        review_comment: "Removed",
                        created_at: new Date(),
                        reviewed_at: new Date(),
                        removal_scheduled_at: new Date(),
                        ReportAppeals: null
                    };
                },
                async update(args) {
                    reportUpdates.push(args);
                    return { id_report: SAMPLE_REPORT_ID };
                }
            },
            reportAppeals: {
                async create({ data }) {
                    return { ...data, status: "PENDING" };
                }
            }
        });

        const repository = createReportRepository(prisma);
        const result = await repository.createReportAppeal({
            userId: SAMPLE_OWNER_ID,
            reportId: SAMPLE_REPORT_ID,
            appealType: "UNJUST",
            message: "Please review"
        });

        assert.equal(result.appeal.id_report, SAMPLE_REPORT_ID);
        assert.equal(reportUpdates[0].data.removal_scheduled_at, null);
    });

    it("should return REPORT_CLOSED when the report is closed", async () => {
        const prisma = createReceivedFakePrisma({
            report: {
                async findFirst() {
                    return {
                        id_report: SAMPLE_REPORT_ID,
                        content_type: "USER",
                        id_reported_content: SAMPLE_OWNER_ID,
                        reason: "OTHER",
                        description: "Closed",
                        status: "CLOSED",
                        review_comment: null,
                        created_at: new Date(),
                        reviewed_at: new Date(),
                        removal_scheduled_at: null,
                        ReportAppeals: null
                    };
                }
            },
            reportAppeals: {
                async create() {
                    assert.fail("no appeal must be created for a closed report");
                }
            }
        });

        const repository = createReportRepository(prisma);
        const result = await repository.createReportAppeal({
            userId: SAMPLE_OWNER_ID,
            reportId: SAMPLE_REPORT_ID,
            appealType: "MISTAKE",
            message: "Please review"
        });

        assert.deepEqual(result, { error: "REPORT_CLOSED" });
    });

    it("should return APPEAL_EXISTS when the report already has an appeal", async () => {
        const prisma = createReceivedFakePrisma({
            report: {
                async findFirst() {
                    return {
                        id_report: SAMPLE_REPORT_ID,
                        content_type: "USER",
                        id_reported_content: SAMPLE_OWNER_ID,
                        reason: "OTHER",
                        description: "Existing",
                        status: "PENDING",
                        review_comment: null,
                        created_at: new Date(),
                        reviewed_at: null,
                        removal_scheduled_at: null,
                        ReportAppeals: { id_appeal: "88888888-8888-4888-8888-888888888888" }
                    };
                }
            }
        });

        const repository = createReportRepository(prisma);
        const result = await repository.createReportAppeal({
            userId: SAMPLE_OWNER_ID,
            reportId: SAMPLE_REPORT_ID,
            appealType: "UNJUST",
            message: "Please review"
        });

        assert.deepEqual(result, { error: "APPEAL_EXISTS" });
    });

    it("should return APPEAL_EXISTS when the database rejects a concurrent duplicate appeal", async () => {
        const prisma = createReceivedFakePrisma({
            report: {
                async findFirst() {
                    return {
                        id_report: SAMPLE_REPORT_ID,
                        content_type: "USER",
                        id_reported_content: SAMPLE_OWNER_ID,
                        reason: "OTHER",
                        description: "Concurrent",
                        status: "PENDING",
                        review_comment: null,
                        created_at: new Date(),
                        reviewed_at: null,
                        removal_scheduled_at: null,
                        ReportAppeals: null
                    };
                }
            },
            reportAppeals: {
                async create() {
                    const error = new Error("Unique constraint failed");
                    error.code = "P2002";
                    throw error;
                }
            }
        });

        const repository = createReportRepository(prisma);
        const result = await repository.createReportAppeal({
            userId: SAMPLE_OWNER_ID,
            reportId: SAMPLE_REPORT_ID,
            appealType: "UNJUST",
            message: "Please review"
        });

        assert.deepEqual(result, { error: "APPEAL_EXISTS" });
    });

    it("should delete the content whose grace period ended when the owner reads received reports", async () => {
        const postUpdates = [];
        const reportUpdates = [];
        const prisma = createReceivedFakePrisma({
            post: {
                async updateMany(args) {
                    postUpdates.push(args);
                    return { count: 1 };
                }
            },
            report: {
                async findMany({ where }) {
                    if (!where.AND) {
                        return [];
                    }
                    return [{ id_report: SAMPLE_REPORT_ID, content_type: "POST", id_reported_content: SAMPLE_CONTENT_ID }];
                },
                async update(args) {
                    reportUpdates.push(args);
                    return { id_report: SAMPLE_REPORT_ID };
                }
            }
        });

        const repository = createReportRepository(prisma);
        await repository.findReceivedReports(SAMPLE_OWNER_ID);

        assert.deepEqual(postUpdates[0], {
            where: { id_post: SAMPLE_CONTENT_ID },
            data: { status: "DELETED" }
        });
        assert.deepEqual(reportUpdates[0].data, { removal_scheduled_at: null });
    });

    it("should omit the reporter identity when listing received reports", async () => {
        const prisma = createReceivedFakePrisma({
            report: {
                async findMany({ where }) {
                    if (where.AND) {
                        return [];
                    }
                    return [{
                        id_report: SAMPLE_REPORT_ID,
                        id_reporter: SAMPLE_REPORTER_ID,
                        content_type: "COMMENT",
                        id_reported_content: SAMPLE_CONTENT_ID,
                        reason: "SPAM",
                        description: "[AUTO-MOD] Spam here",
                        status: "PENDING",
                        review_comment: null,
                        created_at: new Date(),
                        reviewed_at: null,
                        removal_scheduled_at: null,
                        ReportAppeals: null
                    }];
                }
            }
        });

        const repository = createReportRepository(prisma);
        const [report] = await repository.findReceivedReports(SAMPLE_OWNER_ID);

        assert.equal("id_reporter" in report, false);
        assert.equal(report.description, "Spam here");
        assert.equal(report.is_auto_moderated, true);
    });
});

describe("applyReviewCensorship", () => {
    const { applyReviewCensorship } = require("../src/repositories/reportRepository");
    const UNDER_REVIEW_POST_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
    const VISIBLE_POST_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

    it("should censor posts under review and keep the content of the other posts", async () => {
        const prisma = {
            report: {
                async findMany() {
                    return [{ id_reported_content: UNDER_REVIEW_POST_ID }];
                }
            }
        };
        const posts = [
            { id_post: UNDER_REVIEW_POST_ID, content: "Spoiler", image_url: null, image_urls: ["/a.png"] },
            { id_post: VISIBLE_POST_ID, content: "Hello", image_url: null, image_urls: [] }
        ];

        const result = await applyReviewCensorship(prisma, posts);

        assert.deepEqual(result[0], {
            id_post: UNDER_REVIEW_POST_ID,
            content: null,
            image_url: null,
            image_urls: [],
            is_under_review: true
        });
        assert.deepEqual(result[1], { ...posts[1], is_under_review: false });
    });

    it("should check only POST reports that are unresolved, scheduled, or appealed", async () => {
        const captured = [];
        const prisma = {
            report: {
                async findMany(args) {
                    captured.push(args);
                    return [];
                }
            }
        };

        await applyReviewCensorship(prisma, [{ id_post: VISIBLE_POST_ID }]);

        assert.equal(captured[0].where.content_type, "POST");
        assert.deepEqual(captured[0].where.OR, [
            { status: { in: ["PENDING", "IN_REVIEW"] } },
            { removal_scheduled_at: { not: null } },
            { ReportAppeals: { is: { status: "PENDING" } } }
        ]);
    });

    it("should skip the database query when there are no posts", async () => {
        const prisma = {
            report: {
                async findMany() {
                    assert.fail("no report lookup is expected without posts");
                }
            }
        };

        const result = await applyReviewCensorship(prisma, []);

        assert.deepEqual(result, []);
    });
});

describe("moderation actions management (summary, contentType filter, restore)", () => {
    it("GET /api/reports/summary returns moderation workload counts for moderator", async () => {
        const mockRepo = createMockReportRepository();
        mockRepo.getModerationSummary = async () => ({
            pending: 4,
            inReview: 2,
            attended: 5,
            closed: 3,
            scheduledRemovals: 1,
            pendingAppeals: 2
        });

        await withServer(mockRepo, async (baseUrl) => {
            const res = await fetch(`${baseUrl}/api/reports/summary`);
            assert.equal(res.status, 200);
            const body = await res.json();
            assert.deepEqual(body.summary, {
                pending: 4,
                inReview: 2,
                attended: 5,
                closed: 3,
                scheduledRemovals: 1,
                pendingAppeals: 2
            });
        });
    });

    it("GET /api/reports validates and forwards optional contentType filter", async () => {
        let capturedFilter = null;
        const mockRepo = createMockReportRepository();
        mockRepo.findReports = async (filters) => {
            capturedFilter = filters;
            return [];
        };

        await withServer(mockRepo, async (baseUrl) => {
            const badRes = await fetch(`${baseUrl}/api/reports?contentType=INVALID`);
            assert.equal(badRes.status, 400);

            const okRes = await fetch(`${baseUrl}/api/reports?status=PENDING&contentType=POST`);
            assert.equal(okRes.status, 200);
            assert.deepEqual(capturedFilter, { status: "PENDING", contentType: "POST" });
        });
    });

    it("POST /api/reports/:id/restore-content restores content and closes report", async () => {
        const mockRepo = createMockReportRepository();
        mockRepo.restoreReportedContentAndClose = async ({ reportId, reviewComment }) => ({
            id_report: reportId,
            status: "CLOSED",
            removal_scheduled_at: null,
            review_comment: reviewComment
        });

        await withServer(mockRepo, async (baseUrl) => {
            const badIdRes = await fetch(`${baseUrl}/api/reports/not-a-uuid/restore-content`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({})
            });
            assert.equal(badIdRes.status, 400);

            const okRes = await fetch(`${baseUrl}/api/reports/${SAMPLE_REPORT_ID}/restore-content`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ reviewComment: "False positive, restored" })
            });
            assert.equal(okRes.status, 200);
            const body = await okRes.json();
            assert.equal(body.contentRestored, true);
            assert.equal(body.report.status, "CLOSED");
        });
    });
});
