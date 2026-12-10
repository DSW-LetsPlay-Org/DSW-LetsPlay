const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { createApp } = require("../src/app");
const { createPostRepository } = require("../src/repositories/postRepository");

const VIEWER_ID = "11111111-1111-4111-8111-111111111111";
const COMMUNITY_ID = "20000000-0000-4000-8000-000000000001";
const GAME_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const UNLINKED_GAME_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const POST_ID = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const SESSION_COOKIE = "letsplay_session=valid-token";
const DEFAULT_ORIGIN = "http://localhost:5173";

function createMockCommunitiesRepository(overrides = {}) {
    return {
        async listCommunities() {
            return [
                {
                    id_community: COMMUNITY_ID,
                    name: "CoopGames",
                    type: "PUBLIC",
                    member_count: 5,
                    is_member: true,
                    videogames: [{ id_videogame: GAME_ID, name: "Elden Ring" }]
                }
            ];
        },
        async findCommunityById() {
            if (overrides.missing) {
                return null;
            }
            return {
                community: {
                    id_community: COMMUNITY_ID,
                    name: "CoopGames",
                    type: "PUBLIC",
                    member_count: 5,
                    is_member: true,
                    videogames: [{ id_videogame: GAME_ID, name: "Elden Ring" }]
                },
                isPrivateRestricted: Boolean(overrides.privateRestricted)
            };
        },
        async listCommunityPosts() {
            if (overrides.missing) {
                return null;
            }
            return {
                isPrivateRestricted: Boolean(overrides.privateRestricted),
                posts: overrides.privateRestricted
                    ? []
                    : [{ id_post: POST_ID, id_community: COMMUNITY_ID, content: "GGs!" }]
            };
        },
        async joinPublicCommunity() {
            if (overrides.privateCommunity) {
                return { error: "PRIVATE_COMMUNITY" };
            }
            return {
                community: {
                    id_community: COMMUNITY_ID,
                    name: "CoopGames",
                    is_member: true,
                    member_count: 6
                }
            };
        }
    };
}

async function withServer({ communitiesRepository, postRepository }, callback) {
    const app = createApp({
        videogameRepository: { async findPublicVideogames() { return []; } },
        authRepository: {
            async findActiveSessionUser(tokenHash) {
                return tokenHash ? { id_user: VIEWER_ID } : null;
            }
        },
        communitiesRepository,
        postRepository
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

describe("communitiesRouter", () => {
    it("should require an active session on /api/communities", async () => {
        await withServer({ communitiesRepository: createMockCommunitiesRepository() }, async (baseUrl) => {
            const res = await fetch(`${baseUrl}/api/communities`);
            assert.equal(res.status, 401);
        });
    });

    it("should list communities, community detail, posts, and join public community", async () => {
        await withServer({ communitiesRepository: createMockCommunitiesRepository() }, async (baseUrl) => {
            const listRes = await fetch(`${baseUrl}/api/communities`, {
                headers: { Cookie: SESSION_COOKIE }
            });
            assert.equal(listRes.status, 200);
            const listBody = await listRes.json();
            assert.equal(listBody.communities.length, 1);

            const detailRes = await fetch(`${baseUrl}/api/communities/${COMMUNITY_ID}`, {
                headers: { Cookie: SESSION_COOKIE }
            });
            assert.equal(detailRes.status, 200);

            const postsRes = await fetch(`${baseUrl}/api/communities/${COMMUNITY_ID}/posts`, {
                headers: { Cookie: SESSION_COOKIE }
            });
            assert.equal(postsRes.status, 200);
            const postsBody = await postsRes.json();
            assert.equal(postsBody.posts.length, 1);

            const joinRes = await fetch(`${baseUrl}/api/communities/${COMMUNITY_ID}/join`, {
                method: "POST",
                headers: { Cookie: SESSION_COOKIE, Origin: DEFAULT_ORIGIN }
            });
            assert.equal(joinRes.status, 200);
        });
    });

    it("should return 403 when joining a private community", async () => {
        await withServer(
            { communitiesRepository: createMockCommunitiesRepository({ privateCommunity: true }) },
            async (baseUrl) => {
                const res = await fetch(`${baseUrl}/api/communities/${COMMUNITY_ID}/join`, {
                    method: "POST",
                    headers: { Cookie: SESSION_COOKIE, Origin: DEFAULT_ORIGIN }
                });
                assert.equal(res.status, 403);
            }
        );
    });
});

describe("community posts validation (RF-86, RF-87, RN-14)", () => {
    it("should reject community post without videogameId with 400", async () => {
        const postRepository = { async createPost() { throw new Error("should not reach repo"); } };
        await withServer({ postRepository }, async (baseUrl) => {
            const res = await fetch(`${baseUrl}/api/posts`, {
                method: "POST",
                headers: {
                    Cookie: SESSION_COOKIE,
                    Origin: DEFAULT_ORIGIN,
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({
                    idPost: POST_ID,
                    content: "Post without game",
                    communityId: COMMUNITY_ID
                })
            });
            assert.equal(res.status, 400);
        });
    });

    it("should reject non-members (403) and unlinked videogames (400) in postRepository", async () => {
        const nonMemberRepo = createPostRepository({
            communities: { async findFirst() { return { id_community: COMMUNITY_ID }; } },
            communityMembers: { async findUnique() { return null; } }
        });
        const nonMemberResult = await nonMemberRepo.createPost({
            idPost: POST_ID,
            userId: VIEWER_ID,
            content: "Hello",
            imageUrls: [],
            isSpoiler: false,
            videogameId: GAME_ID,
            communityId: COMMUNITY_ID
        });
        assert.equal(nonMemberResult.error, "COMMUNITY_MEMBERSHIP_REQUIRED");

        const unlinkedRepo = createPostRepository({
            communities: { async findFirst() { return { id_community: COMMUNITY_ID }; } },
            communityMembers: { async findUnique() { return { id_community: COMMUNITY_ID }; } },
            communityVideogames: { async findUnique() { return null; } }
        });
        const unlinkedResult = await unlinkedRepo.createPost({
            idPost: POST_ID,
            userId: VIEWER_ID,
            content: "Hello",
            imageUrls: [],
            isSpoiler: false,
            videogameId: UNLINKED_GAME_ID,
            communityId: COMMUNITY_ID
        });
        assert.equal(unlinkedResult.error, "VIDEOGAME_NOT_IN_COMMUNITY");

        await withServer({ postRepository: unlinkedRepo }, async (baseUrl) => {
            const res = await fetch(`${baseUrl}/api/posts`, {
                method: "POST",
                headers: {
                    Cookie: SESSION_COOKIE,
                    Origin: DEFAULT_ORIGIN,
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({
                    idPost: POST_ID,
                    content: "Hello",
                    videogameId: UNLINKED_GAME_ID,
                    communityId: COMMUNITY_ID
                })
            });
            assert.equal(res.status, 400);
            const body = await res.json();
            assert.equal(body.errorKey, "VIDEOGAME_NOT_IN_COMMUNITY");
        });
    });
});

describe("communities creation, rules update, and deletion", () => {
    it("POST /api/communities creates a community with 1-5 videogames and returns 201", async () => {
        let receivedPayload = null;
        const repo = createMockCommunitiesRepository();
        repo.createCommunity = async (_creatorId, payload) => {
            receivedPayload = payload;
            return {
                community: {
                    id_community: COMMUNITY_ID,
                    name: payload.name,
                    description: payload.description,
                    type: payload.type,
                    rules: payload.rules,
                    is_member: true,
                    is_admin: true,
                    videogames: payload.videogameIds.map((id) => ({ id_videogame: id, name: "Elden Ring" }))
                }
            };
        };

        await withServer({ communitiesRepository: repo }, async (baseUrl) => {
            const res = await fetch(`${baseUrl}/api/communities`, {
                method: "POST",
                headers: {
                    Cookie: SESSION_COOKIE,
                    Origin: DEFAULT_ORIGIN,
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({
                    name: "Souls Runners",
                    description: "Boss rush & co-op runs",
                    type: "PUBLIC",
                    rules: "1. No spoilers. 2. Be kind.",
                    videogameIds: [GAME_ID]
                })
            });
            assert.equal(res.status, 201);
            const body = await res.json();
            assert.equal(body.community.name, "Souls Runners");
            assert.equal(body.community.is_admin, true);
            assert.equal(receivedPayload.rules, "1. No spoilers. 2. Be kind.");
        });
    });

    it("POST /api/communities enforces 1-5 videogames (RF-84) and valid fields (RF-43)", async () => {
        const repo = createMockCommunitiesRepository();
        await withServer({ communitiesRepository: repo }, async (baseUrl) => {
            const emptyGames = await fetch(`${baseUrl}/api/communities`, {
                method: "POST",
                headers: {
                    Cookie: SESSION_COOKIE,
                    Origin: DEFAULT_ORIGIN,
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({
                    name: "No Games",
                    description: "Missing videogames",
                    type: "PUBLIC",
                    videogameIds: []
                })
            });
            assert.equal(emptyGames.status, 400);

            const tooManyGames = await fetch(`${baseUrl}/api/communities`, {
                method: "POST",
                headers: {
                    Cookie: SESSION_COOKIE,
                    Origin: DEFAULT_ORIGIN,
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({
                    name: "Too Many",
                    description: "Six games",
                    type: "PRIVATE",
                    videogameIds: [
                        "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1",
                        "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2",
                        "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3",
                        "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa4",
                        "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa5",
                        "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa6"
                    ]
                })
            });
            assert.equal(tooManyGames.status, 400);
        });
    });

    it("PUT /api/communities/:id updates rules for admin (200) and blocks non-admin (403 RF-56)", async () => {
        const repo = createMockCommunitiesRepository();
        repo.updateCommunity = async (communityId, actorId, payload) => {
            if (actorId !== VIEWER_ID) {
                return { error: "FORBIDDEN" };
            }
            return {
                community: {
                    id_community: communityId,
                    name: payload.name,
                    description: payload.description,
                    type: payload.type,
                    rules: payload.rules,
                    is_member: true,
                    is_admin: true,
                    videogames: [{ id_videogame: GAME_ID, name: "Elden Ring" }]
                }
            };
        };

        await withServer({ communitiesRepository: repo }, async (baseUrl) => {
            const okRes = await fetch(`${baseUrl}/api/communities/${COMMUNITY_ID}`, {
                method: "PUT",
                headers: {
                    Cookie: SESSION_COOKIE,
                    Origin: DEFAULT_ORIGIN,
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({
                    name: "Updated Coop",
                    description: "Updated desc",
                    type: "PRIVATE",
                    rules: "Updated rules only",
                    videogameIds: [GAME_ID]
                })
            });
            assert.equal(okRes.status, 200);
            const okBody = await okRes.json();
            assert.equal(okBody.community.rules, "Updated rules only");
            assert.equal(okBody.community.type, "PRIVATE");

            repo.updateCommunity = async () => ({ error: "FORBIDDEN" });
            const forbiddenRes = await fetch(`${baseUrl}/api/communities/${COMMUNITY_ID}`, {
                method: "PUT",
                headers: {
                    Cookie: SESSION_COOKIE,
                    Origin: DEFAULT_ORIGIN,
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({
                    name: "Hack",
                    description: "Not admin",
                    type: "PUBLIC",
                    videogameIds: [GAME_ID]
                })
            });
            assert.equal(forbiddenRes.status, 403);
        });
    });

    it("DELETE /api/communities/:id deletes for admin (200) and blocks non-admin (403)", async () => {
        const repo = createMockCommunitiesRepository();
        repo.deleteCommunity = async () => ({ deleted: true });

        await withServer({ communitiesRepository: repo }, async (baseUrl) => {
            const okRes = await fetch(`${baseUrl}/api/communities/${COMMUNITY_ID}`, {
                method: "DELETE",
                headers: {
                    Cookie: SESSION_COOKIE,
                    Origin: DEFAULT_ORIGIN
                }
            });
            assert.equal(okRes.status, 200);
            const okBody = await okRes.json();
            assert.equal(okBody.deleted, true);

            repo.deleteCommunity = async () => ({ error: "FORBIDDEN" });
            const forbiddenRes = await fetch(`${baseUrl}/api/communities/${COMMUNITY_ID}`, {
                method: "DELETE",
                headers: {
                    Cookie: SESSION_COOKIE,
                    Origin: DEFAULT_ORIGIN
                }
            });
            assert.equal(forbiddenRes.status, 403);
        });
    });

    it("supports private community join request submission, listing, and resolution (CU-11, CU-12)", async () => {
        const REQUEST_ID = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
        const repo = createMockCommunitiesRepository();
        repo.requestJoinPrivateCommunity = async () => ({
            request: {
                id_request: REQUEST_ID,
                id_community: COMMUNITY_ID,
                id_user: VIEWER_ID,
                status: "PENDING"
            }
        });
        repo.listJoinRequests = async () => ({
            requests: [
                {
                    id_request: REQUEST_ID,
                    id_community: COMMUNITY_ID,
                    id_user: VIEWER_ID,
                    status: "PENDING"
                }
            ]
        });
        repo.resolveJoinRequest = async (_cId, rId, _aId, action) => ({
            request: {
                id_request: rId,
                status: action === "accept" ? "ACCEPTED" : "REJECTED"
            }
        });
        repo.cancelJoinRequest = async () => ({ cancelled: true });

        await withServer({ communitiesRepository: repo }, async (baseUrl) => {
            const reqRes = await fetch(`${baseUrl}/api/communities/${COMMUNITY_ID}/requests`, {
                method: "POST",
                headers: {
                    Cookie: SESSION_COOKIE,
                    Origin: DEFAULT_ORIGIN,
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({ message: "Looking for squadmates" })
            });
            assert.equal(reqRes.status, 201);
            const reqBody = await reqRes.json();
            assert.equal(reqBody.request.status, "PENDING");

            const listRes = await fetch(`${baseUrl}/api/communities/${COMMUNITY_ID}/requests`, {
                headers: { Cookie: SESSION_COOKIE }
            });
            assert.equal(listRes.status, 200);
            const listBody = await listRes.json();
            assert.equal(listBody.requests.length, 1);

            const acceptRes = await fetch(`${baseUrl}/api/communities/${COMMUNITY_ID}/requests/${REQUEST_ID}`, {
                method: "PATCH",
                headers: {
                    Cookie: SESSION_COOKIE,
                    Origin: DEFAULT_ORIGIN,
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({ action: "accept" })
            });
            assert.equal(acceptRes.status, 200);
            const acceptBody = await acceptRes.json();
            assert.equal(acceptBody.request.status, "ACCEPTED");

            const cancelRes = await fetch(`${baseUrl}/api/communities/${COMMUNITY_ID}/requests`, {
                method: "DELETE",
                headers: {
                    Cookie: SESSION_COOKIE,
                    Origin: DEFAULT_ORIGIN
                }
            });
            assert.equal(cancelRes.status, 200);
            const cancelBody = await cancelRes.json();
            assert.equal(cancelBody.cancelled, true);
        });
    });
});
