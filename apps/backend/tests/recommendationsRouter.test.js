const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { createApp } = require("../src/app");
const { createRecommendationsRepository } = require("../src/repositories/recommendationsRepository");

const VIEWER_ID = "11111111-1111-4111-8111-111111111111";
const USER_2 = "22222222-2222-4222-8222-222222222222";
const USER_3 = "33333333-3333-4333-8333-333333333333";
const GAME_1 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const GAME_2 = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const GAME_3 = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const SESSION_COOKIE = "letsplay_session=valid-token";

async function withRecommendationsServer(recommendationsRepository, callback) {
    const app = createApp({
        videogameRepository: { async findPublicVideogames() { return []; } },
        authRepository: {
            async findActiveSessionUser(tokenHash) {
                return tokenHash ? { id_user: VIEWER_ID } : null;
            }
        },
        recommendationsRepository
    });
    const server = await new Promise((resolve) => {
        const instance = app.listen(0, "127.0.0.1", () => resolve(instance));
    });
    try {
        await callback(`http://127.0.0.1:${server.address().port}`);
    } finally {
        await new Promise((resolve, reject) => {
            server.close((error) => (error ? reject(error) : resolve()));
        });
    }
}

describe("recommendationsRouter", () => {
    it("should require an active session on GET /api/recommendations", async () => {
        const repo = { async getRecommendations() { return { videogames: [], users: [] }; } };
        await withRecommendationsServer(repo, async (baseUrl) => {
            const res = await fetch(`${baseUrl}/api/recommendations`);
            assert.equal(res.status, 401);
        });
    });

    it("should return videogame and user recommendations for the signed-in account", async () => {
        const repo = {
            async getRecommendations(userId) {
                assert.equal(userId, VIEWER_ID);
                return {
                    videogames: [{ id_videogame: GAME_3, name: "Hades", score: 3 }],
                    users: [{ id_user: USER_2, username: "ally", sharedGamesCount: 2 }]
                };
            }
        };
        await withRecommendationsServer(repo, async (baseUrl) => {
            const res = await fetch(`${baseUrl}/api/recommendations`, {
                headers: { Cookie: SESSION_COOKIE }
            });
            assert.equal(res.status, 200);
            const body = await res.json();
            assert.equal(body.videogames.length, 1);
            assert.equal(body.users.length, 1);
        });
    });
});

describe("recommendationsRepository", () => {
    it("should exclude library games, score by genre/platform, and rank 2+ shared games users first", async () => {
        let capturedUserWhere = null;
        let capturedGameWhere = null;

        const repo = createRecommendationsRepository({
            gamerPreference: {
                async findUnique() {
                    return {
                        favorite_genres: ["RPG", "Indie"],
                        active_platforms: ["PC"]
                    };
                }
            },
            userVideogames: {
                async findMany() {
                    return [{ id_videogame: GAME_1 }, { id_videogame: GAME_2 }];
                }
            },
            follows: {
                async findMany() {
                    return [{ id_followed: USER_3 }];
                }
            },
            videogames: {
                async findMany({ where }) {
                    capturedGameWhere = where;
                    return [
                        {
                            id_videogame: GAME_3,
                            name: "Hades",
                            description: "Roguelike",
                            genre: "Indie",
                            platform: "PC, Nintendo Switch",
                            cover_url: null
                        },
                        {
                            id_videogame: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
                            name: "FIFA",
                            description: "Sports",
                            genre: "Sports",
                            platform: "PlayStation 5",
                            cover_url: null
                        }
                    ];
                }
            },
            user: {
                async findMany({ where }) {
                    capturedUserWhere = where;
                    return [
                        {
                            id_user: USER_2,
                            username: "coop_master",
                            display_name: "Coop Master",
                            profile_photo_url: null,
                            is_private: false,
                            GamerPreference: {
                                favorite_genres: ["RPG"],
                                active_platforms: ["PC"]
                            },
                            UserVideogames: [
                                { Videogames: { id_videogame: GAME_1, name: "Elden Ring" } },
                                { Videogames: { id_videogame: GAME_2, name: "Hollow Knight" } }
                            ]
                        },
                        {
                            id_user: "44444444-4444-4444-8444-444444444444",
                            username: "casual_pc",
                            display_name: "Casual PC",
                            profile_photo_url: null,
                            is_private: false,
                            GamerPreference: {
                                favorite_genres: ["Strategy"],
                                active_platforms: ["PC"]
                            },
                            UserVideogames: []
                        }
                    ];
                }
            }
        });

        const result = await repo.getRecommendations(VIEWER_ID);

        assert.deepEqual(capturedGameWhere.id_videogame.notIn, [GAME_1, GAME_2]);
        assert.deepEqual(capturedUserWhere.id_user.notIn, [VIEWER_ID, USER_3]);
        assert.equal(result.videogames.length, 1);
        assert.equal(result.videogames[0].name, "Hades");
        assert.equal(result.users.length, 2);
        assert.equal(result.users[0].username, "coop_master");
        assert.equal(result.users[0].sharedGamesCount, 2);
        assert.equal(result.users[1].username, "casual_pc");
    });
});
