const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { createApp } = require("../src/app");
const { parseFeedQuery } = require("../src/routes/feedRouter");

const SAMPLE_USER_ID = "22222222-2222-4222-8222-222222222222";
const SAMPLE_CURSOR = "2026-12-06T10:00:00.000Z|44444444-4444-4444-8444-444444444444";
const VALID_SESSION_REPOSITORY = {
    async findActiveSessionUser() {
        return { id_user: SAMPLE_USER_ID };
    }
};

function createMockFeedRepository(overrides = {}) {
    return {
        async findFeedPage() {
            return { posts: [], nextCursor: null };
        },
        ...overrides
    };
}

async function withServer(feedRepository, authRepository, callback) {
    const app = createApp({
        videogameRepository: {},
        feedRepository,
        authRepository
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

function feedRequest(baseUrl, query = "") {
    return fetch(`${baseUrl}/api/feed${query}`, {
        headers: { Cookie: "letsplay_session=valid-token" }
    });
}

describe("feedRouter", () => {
    it("should require a session when reading the feed", async () => {
        await withServer(createMockFeedRepository(), {
            async findActiveSessionUser() {
                return null;
            }
        }, async (baseUrl) => {
            const response = await fetch(`${baseUrl}/api/feed`);
            assert.equal(response.status, 401);
        });
    });

    it("should return the page with its next cursor when the session is valid", async () => {
        const page = { posts: [{ id_post: "p1" }], nextCursor: SAMPLE_CURSOR };
        await withServer(createMockFeedRepository({
            async findFeedPage() {
                return page;
            }
        }), VALID_SESSION_REPOSITORY, async (baseUrl) => {
            const response = await feedRequest(baseUrl);
            const body = await response.json();

            assert.equal(response.status, 200);
            assert.deepEqual(body, page);
        });
    });

    it("should read the feed for the session account with the default page size", async () => {
        let receivedParams;
        await withServer(createMockFeedRepository({
            async findFeedPage(params) {
                receivedParams = params;
                return { posts: [], nextCursor: null };
            }
        }), VALID_SESSION_REPOSITORY, async (baseUrl) => {
            await feedRequest(baseUrl);

            assert.deepEqual(receivedParams, { viewerId: SAMPLE_USER_ID, limit: 20, cursor: null });
        });
    });

    it("should forward the cursor and limit when both are valid", async () => {
        let receivedParams;
        await withServer(createMockFeedRepository({
            async findFeedPage(params) {
                receivedParams = params;
                return { posts: [], nextCursor: null };
            }
        }), VALID_SESSION_REPOSITORY, async (baseUrl) => {
            await feedRequest(baseUrl, `?limit=5&cursor=${encodeURIComponent(SAMPLE_CURSOR)}`);

            assert.equal(receivedParams.limit, 5);
            assert.equal(receivedParams.cursor, SAMPLE_CURSOR);
        });
    });

    it("should return 400 when the limit is not an integer within the allowed range", async () => {
        await withServer(createMockFeedRepository(), VALID_SESSION_REPOSITORY, async (baseUrl) => {
            const response = await feedRequest(baseUrl, "?limit=51");
            const body = await response.json();

            assert.equal(response.status, 400);
            assert.equal(typeof body.error, "string");
        });
    });

    it("should return 400 when the cursor is malformed", async () => {
        await withServer(createMockFeedRepository(), VALID_SESSION_REPOSITORY, async (baseUrl) => {
            const response = await feedRequest(baseUrl, "?cursor=not-a-cursor");
            const body = await response.json();

            assert.equal(response.status, 400);
            assert.deepEqual(body, { error: "Invalid feed cursor" });
        });
    });
});

describe("parseFeedQuery", () => {
    it("should reject a limit that is an array when repeated in the query", () => {
        assert.equal("error" in parseFeedQuery({ limit: ["5", "6"] }), true);
    });
});
