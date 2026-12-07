const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { createApp } = require("../src/app");
const { createProfileRepository } = require("../src/repositories/profileRepository");

const VIEWER_ID = "11111111-1111-4111-8111-111111111111";
const GAME_1 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const GAME_2 = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const SESSION_COOKIE = "letsplay_session=valid-token";
const DEFAULT_ORIGIN = "http://localhost:5173";

function createMockProfileRepository(overrides = {}) {
    const calls = { update: [] };
    return {
        calls,
        async findProfileByUserId(userId) {
            if (overrides.missingUser) {
                return null;
            }
            return {
                id_user: userId,
                username: "gamer1",
                visibleName: "Gamer One",
                bio: "Playing RPGs",
                avatarUrl: "/uploads/avatar.png",
                videogames: [{ id_videogame: GAME_1, name: "Elden Ring" }],
                selectedVideogames: [GAME_1],
                isCompleted: true
            };
        },
        async updateProfile(userId, data) {
            calls.update.push({ userId, data });
            if (overrides.invalidVideogames) {
                return { error: "INVALID_VIDEOGAMES" };
            }
            if (overrides.missingUser) {
                return null;
            }
            return {
                id_user: userId,
                username: "gamer1",
                ...data,
                videogames: data.selectedVideogames.map((id) => ({ id_videogame: id, name: "Game" })),
                isCompleted: true
            };
        }
    };
}

async function withProfileServer(profileRepository, callback) {
    const app = createApp({
        videogameRepository: { async findPublicVideogames() { return []; } },
        authRepository: {
            async findActiveSessionUser(tokenHash) {
                return tokenHash ? { id_user: VIEWER_ID } : null;
            }
        },
        profileRepository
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

function request(baseUrl, path, options = {}) {
    return fetch(`${baseUrl}${path}`, {
        ...options,
        headers: {
            Cookie: SESSION_COOKIE,
            Origin: DEFAULT_ORIGIN,
            "Content-Type": "application/json",
            ...options.headers
        }
    });
}

describe("profileRouter", () => {
    it("should require an active session to read or update the profile", async () => {
        await withProfileServer(createMockProfileRepository(), async (baseUrl) => {
            const getRes = await fetch(`${baseUrl}/api/me/profile`);
            const putRes = await fetch(`${baseUrl}/api/me/profile`, {
                method: "PUT",
                headers: { Origin: DEFAULT_ORIGIN, "Content-Type": "application/json" },
                body: JSON.stringify({})
            });
            assert.equal(getRes.status, 401);
            assert.equal(putRes.status, 401);
        });
    });

    it("should return the signed-in account profile on GET /api/me/profile", async () => {
        await withProfileServer(createMockProfileRepository(), async (baseUrl) => {
            const res = await request(baseUrl, "/api/me/profile");
            assert.equal(res.status, 200);
            const body = await res.json();
            assert.equal(body.profile.visibleName, "Gamer One");
            assert.deepEqual(body.profile.selectedVideogames, [GAME_1]);
        });
    });

    it("should reject invalid profile payloads with 400", async () => {
        await withProfileServer(createMockProfileRepository(), async (baseUrl) => {
            const emptyName = await request(baseUrl, "/api/me/profile", {
                method: "PUT",
                body: JSON.stringify({ visibleName: "   ", bio: "", avatarUrl: "", selectedVideogames: [GAME_1] })
            });
            assert.equal(emptyName.status, 400);

            const noGames = await request(baseUrl, "/api/me/profile", {
                method: "PUT",
                body: JSON.stringify({ visibleName: "Leo", bio: "", avatarUrl: "", selectedVideogames: [] })
            });
            assert.equal(noGames.status, 400);

            const tooManyGames = await request(baseUrl, "/api/me/profile", {
                method: "PUT",
                body: JSON.stringify({
                    visibleName: "Leo",
                    selectedVideogames: [
                        GAME_1,
                        GAME_2,
                        "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
                        "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
                        "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",
                        "ffffffff-ffff-4fff-8fff-ffffffffffff"
                    ]
                })
            });
            assert.equal(tooManyGames.status, 400);

            const badAvatar = await request(baseUrl, "/api/me/profile", {
                method: "PUT",
                body: JSON.stringify({
                    visibleName: "Leo",
                    avatarUrl: "/uploads/../etc/passwd",
                    selectedVideogames: [GAME_1]
                })
            });
            assert.equal(badAvatar.status, 400);

            const longBio = await request(baseUrl, "/api/me/profile", {
                method: "PUT",
                body: JSON.stringify({
                    visibleName: "Leo",
                    bio: "a".repeat(501),
                    selectedVideogames: [GAME_1]
                })
            });
            assert.equal(longBio.status, 400);
        });
    });

    it("should return 400 when selected videogames are not active in the catalog", async () => {
        await withProfileServer(createMockProfileRepository({ invalidVideogames: true }), async (baseUrl) => {
            const res = await request(baseUrl, "/api/me/profile", {
                method: "PUT",
                body: JSON.stringify({
                    visibleName: "Leo",
                    bio: "Co-op fan",
                    avatarUrl: "/uploads/pic.png",
                    selectedVideogames: [GAME_1]
                })
            });
            assert.equal(res.status, 400);
        });
    });

    it("should save valid profile with /uploads avatar and deduplicated videogame IDs", async () => {
        const repo = createMockProfileRepository();
        await withProfileServer(repo, async (baseUrl) => {
            const res = await request(baseUrl, "/api/me/profile", {
                method: "PUT",
                body: JSON.stringify({
                    visibleName: "  Leo  ",
                    bio: "  Loves souls games  ",
                    avatarUrl: "/uploads/1234.png",
                    selectedVideogames: [GAME_1, GAME_1, GAME_2]
                })
            });
            assert.equal(res.status, 200);
            const body = await res.json();
            assert.equal(body.profile.visibleName, "Leo");
            assert.equal(body.profile.bio, "Loves souls games");
            assert.equal(body.profile.avatarUrl, "/uploads/1234.png");
            assert.deepEqual(repo.calls.update[0].data.selectedVideogames, [GAME_1, GAME_2]);
        });
    });
});

describe("profileRepository", () => {
    it("should map User and UserVideogames in findProfileByUserId", async () => {
        const repo = createProfileRepository({
            user: {
                async findUnique() {
                    return {
                        id_user: VIEWER_ID,
                        username: "leo",
                        display_name: "Leo",
                        description: null,
                        profile_photo_url: null,
                        UserVideogames: [
                            { Videogames: { id_videogame: GAME_1, name: "Elden Ring", genre: "RPG", platform: "PC", cover_url: null } }
                        ]
                    };
                }
            }
        });
        const profile = await repo.findProfileByUserId(VIEWER_ID);
        assert.equal(profile.visibleName, "Leo");
        assert.equal(profile.bio, "");
        assert.equal(profile.avatarUrl, "");
        assert.equal(profile.isCompleted, true);
        assert.deepEqual(profile.selectedVideogames, [GAME_1]);
    });

    it("should update User and replace UserVideogames atomically", async () => {
        const ops = [];
        const tx = {
            user: {
                async findUnique({ select }) {
                    if (select.display_name) {
                        return {
                            id_user: VIEWER_ID,
                            username: "leo",
                            display_name: "Leo",
                            description: "Bio",
                            profile_photo_url: "/uploads/a.png",
                            UserVideogames: [
                                { Videogames: { id_videogame: GAME_1, name: "Elden Ring", genre: "RPG", platform: "PC", cover_url: null } }
                            ]
                        };
                    }
                    return { id_user: VIEWER_ID };
                },
                async update(args) {
                    ops.push(["user.update", args.data]);
                    return { id_user: VIEWER_ID };
                }
            },
            videogames: {
                async findMany() {
                    return [{ id_videogame: GAME_1 }];
                }
            },
            userVideogames: {
                async deleteMany(args) {
                    ops.push(["userVideogames.deleteMany", args]);
                },
                async createMany(args) {
                    ops.push(["userVideogames.createMany", args]);
                }
            }
        };
        const repo = createProfileRepository({
            async $transaction(fn) {
                return fn(tx);
            }
        });

        const updated = await repo.updateProfile(VIEWER_ID, {
            visibleName: "Leo",
            bio: "Bio",
            avatarUrl: "/uploads/a.png",
            selectedVideogames: [GAME_1]
        });

        assert.equal(updated.avatarUrl, "/uploads/a.png");
        assert.equal(ops.length, 3);
        assert.equal(ops[0][0], "user.update");
        assert.equal(ops[1][0], "userVideogames.deleteMany");
        assert.equal(ops[2][0], "userVideogames.createMany");
    });
});
