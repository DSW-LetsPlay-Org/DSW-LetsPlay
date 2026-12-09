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
