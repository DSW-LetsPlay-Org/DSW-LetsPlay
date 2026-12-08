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
            offset: 0,
            filters: {
                genres: [],
                platforms: [],
                accountVisibility: "all",
                communityVisibility: "all"
            }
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

    it("should accept genre and platform filters when the query is valid", () => {
        const parsed = parseSearchQuery({
            q: "coop",
            genre: "  RPG  ",
            platform: "PC"
        });

        assert.deepEqual(parsed.value.filters, {
            genres: ["RPG"],
            platforms: ["PC"],
            accountVisibility: "all",
            communityVisibility: "all"
        });
    });

    it("should accept repeated genre parameters without duplicates", () => {
        const parsed = parseSearchQuery({
            q: "coop",
            genre: ["RPG", "Action", "RPG"]
        });

        assert.deepEqual(parsed.value.filters.genres, ["RPG", "Action"]);
    });

    it("should allow a filter-only search when q is absent", () => {
        const parsed = parseSearchQuery({ accountVisibility: "private" });

        assert.equal(parsed.value.query, "");
        assert.equal(parsed.value.filters.accountVisibility, "private");
    });

    it("should normalize visibility values to lowercase", () => {
        const parsed = parseSearchQuery({
            communityVisibility: "PUBLIC"
        });

        assert.equal(parsed.value.filters.communityVisibility, "public");
    });

    it("should reject a request without q or filters", () => {
        assert.ok(parseSearchQuery({}).error);
    });

    it("should reject a one-character q even when a filter is present", () => {
        assert.ok(parseSearchQuery({ q: " a ", genre: "RPG" }).error);
    });

    it("should accept at most ten genre values", () => {
        const parsed = parseSearchQuery({
            q: "coop",
            genre: Array.from({ length: 10 }, (_, index) => `Genre ${index}`)
        });

        assert.equal(parsed.value.filters.genres.length, 10);
        assert.ok(parseSearchQuery({
            q: "coop",
            genre: Array.from({ length: 11 }, (_, index) => `Genre ${index}`)
        }).error);
    });

    it("should reject an overlong genre filter", () => {
        assert.ok(parseSearchQuery({ q: "coop", genre: "a".repeat(101) }).error);
    });

    it("should reject an unknown account visibility", () => {
        assert.ok(parseSearchQuery({ q: "coop", accountVisibility: "followers" }).error);
    });

    it("should reject an unknown community visibility", () => {
        assert.ok(parseSearchQuery({ q: "coop", communityVisibility: "members" }).error);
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
                offset: 0,
                filters: {
                    genres: [],
                    platforms: [],
                    accountVisibility: "all",
                    communityVisibility: "all"
                }
            });
        });
    });

    it("should pass the parsed filters to the repository", async () => {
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
            const response = await searchRequest(
                baseUrl,
                "?genre=RPG&genre=Action&platform=PC&accountVisibility=private"
                    + "&communityVisibility=public"
            );

            assert.equal(response.status, 200);
            assert.deepEqual(calls[0].filters, {
                genres: ["RPG", "Action"],
                platforms: ["PC"],
                accountVisibility: "private",
                communityVisibility: "public"
            });
        });
    });

    it("should return an empty query when searching only with filters", async () => {
        await withServer(createMockSearchRepository(), VALID_SESSION_REPOSITORY,
            async (baseUrl) => {
                const response = await searchRequest(baseUrl, "?accountVisibility=private");
                const body = await response.json();

                assert.equal(response.status, 200);
                assert.equal(body.query, "");
            });
    });
});
