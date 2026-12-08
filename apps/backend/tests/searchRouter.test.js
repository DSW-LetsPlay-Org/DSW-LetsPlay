const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { createApp } = require("../src/app");
const { parseSearchQuery } = require("../src/routes/searchRouter");

const SAMPLE_USER_ID = "22222222-2222-4222-8222-222222222222";
const VALID_SESSION_REPOSITORY = {
    async findActiveSessionUser() {
        return { id_user: SAMPLE_USER_ID };
    }
};

function createMockSearchRepository(overrides = {}) {
    return {
        async search() {
            return {
                counts: { users: 0, games: 0, communities: 0, posts: 0 },
                users: [],
                games: [],
                communities: [],
                posts: []
            };
        },
        ...overrides
    };
}

async function withServer(searchRepository, authRepository, callback) {
    const app = createApp({
        videogameRepository: {},
        searchRepository,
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

function searchRequest(baseUrl, query = "") {
    return fetch(`${baseUrl}/api/search${query}`, {
        headers: { Cookie: "letsplay_session=valid-token" }
    });
}

describe("parseSearchQuery", () => {
    it("should trim the query and apply defaults when only q is sent", () => {
        const parsed = parseSearchQuery({ q: "  coop  " });

        assert.deepEqual(parsed.value, {
            query: "coop",
            type: "all",
            limit: 10,
            offset: 0
        });
    });

    it("should reject queries shorter than two characters", () => {
        assert.ok(parseSearchQuery({ q: " a " }).error);
    });

    it("should reject repeated q parameters", () => {
        assert.ok(parseSearchQuery({ q: ["coop", "sam"] }).error);
    });

    it("should reject an unknown type", () => {
        assert.ok(parseSearchQuery({ q: "coop", type: "videos" }).error);
    });

    it("should reject a limit above the maximum", () => {
        assert.ok(parseSearchQuery({ q: "coop", limit: "21" }).error);
    });

    it("should reject an offset when searching every group", () => {
        assert.ok(parseSearchQuery({ q: "coop", type: "all", offset: "10" }).error);
    });
});

describe("searchRouter", () => {
    it("should require a session when searching", async () => {
        await withServer(createMockSearchRepository(), {
            async findActiveSessionUser() {
                return null;
            }
        }, async (baseUrl) => {
            const response = await fetch(`${baseUrl}/api/search?q=coop`);
            assert.equal(response.status, 401);
        });
    });

    it("should reject an invalid query when the session is valid", async () => {
        await withServer(createMockSearchRepository(), VALID_SESSION_REPOSITORY,
            async (baseUrl) => {
                const response = await searchRequest(baseUrl, "?q=a");
                assert.equal(response.status, 400);
            });
    });

    it("should pass the viewer and the parsed query to the repository", async () => {
        const calls = [];
        const repository = createMockSearchRepository({
            async search(params) {
                calls.push(params);
                return {
                    counts: { users: 1, games: 0, communities: 0, posts: 0 },
                    users: [],
                    games: [],
                    communities: [],
                    posts: []
                };
            }
        });

        await withServer(repository, VALID_SESSION_REPOSITORY, async (baseUrl) => {
            const response = await searchRequest(baseUrl, "?q=coop&type=users&limit=5");
            const body = await response.json();

            assert.equal(response.status, 200);
            assert.equal(body.query, "coop");
            assert.equal(body.type, "users");
            assert.equal(body.counts.users, 1);
            assert.deepEqual(calls[0], {
                viewerId: SAMPLE_USER_ID,
                query: "coop",
                type: "users",
                limit: 5,
                offset: 0
            });
        });
    });
});
