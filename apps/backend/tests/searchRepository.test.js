const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const {
    createSearchRepository,
    escapeLikePattern
} = require("../src/repositories/searchRepository");

const VIEWER_ID = "22222222-2222-4222-8222-222222222222";
const AUTHOR_ID = "33333333-3333-4333-8333-333333333333";
const COMMUNITY_ID = "44444444-4444-4444-8444-444444444444";
const POST_ID = "55555555-5555-4555-8555-555555555555";
const GAME_ID = "66666666-6666-4666-8666-666666666666";
const CREATED_AT = new Date("2026-12-06T10:00:00.000Z");

function buildUserRow(overrides = {}) {
    return {
        id_user: AUTHOR_ID,
        username: "sam",
        display_name: "Sam",
        description: "Coop fan",
        profile_photo_url: "/uploads/sam.png",
        is_private: false,
        Follows_Follows_id_followedToUser: [],
        FollowRequests_FollowRequests_id_followedToUser: [],
        ...overrides
    };
}

function buildPostRow(overrides = {}) {
    return {
        id_post: POST_ID,
        id_videogame: null,
        id_community: COMMUNITY_ID,
        content: "Looking for coop partners",
        image_url: null,
        is_spoiler: false,
        created_at: CREATED_AT,
        updated_at: null,
        Videogames: null,
        Communities: { name: "CoopGames" },
        User: { username: "sam", display_name: "Sam", profile_photo_url: null },
        PostImages: [],
        _count: { Reaction: 2, Comment: 1 },
        ...overrides
    };
}

function createFakePrisma({
    memberships = [],
    users = [],
    games = [],
    communities = [],
    posts = [],
    counts = {}
} = {}) {
    const calls = {
        userFindMany: [],
        gameFindMany: [],
        communityFindMany: [],
        postFindMany: [],
        count: []
    };
    const prisma = {
        communityMembers: {
            async findMany() {
                return memberships;
            }
        },
        user: {
            async count(args) {
                calls.count.push({ model: "user", args });
                return counts.users ?? 0;
            },
            async findMany(args) {
                calls.userFindMany.push(args);
                return users;
            }
        },
        videogames: {
            async count(args) {
                calls.count.push({ model: "videogames", args });
                return counts.games ?? 0;
            },
            async findMany(args) {
                calls.gameFindMany.push(args);
                return games;
            }
        },
        communities: {
            async count(args) {
                calls.count.push({ model: "communities", args });
                return counts.communities ?? 0;
            },
            async findMany(args) {
                calls.communityFindMany.push(args);
                return communities;
            }
        },
        report: {
            async findMany() {
                return [];
            }
        },
        post: {
            async count(args) {
                calls.count.push({ model: "post", args });
                return counts.posts ?? 0;
            },
            async findMany(args) {
                calls.postFindMany.push(args);
                return posts;
            }
        }
    };
    return { prisma, calls };
}

describe("escapeLikePattern", () => {
    it("should escape wildcard characters when the query includes them", () => {
        assert.equal(escapeLikePattern("100%_\\"), "100\\%\\_\\\\");
    });
});

describe("searchRepository.search", () => {
    it("should return one preview per group and the counts when the type is all", async () => {
        const { prisma } = createFakePrisma({
            users: [buildUserRow()],
            games: [{ id_videogame: GAME_ID, name: "Coop Quest" }],
            communities: [{
                id_community: COMMUNITY_ID,
                name: "CoopGames",
                type: "PUBLIC",
                _count: { CommunityMembers: 8 }
            }],
            posts: [buildPostRow()],
            counts: { users: 1, games: 1, communities: 1, posts: 1 }
        });
        const repository = createSearchRepository(prisma);

        const result = await repository.search({
            viewerId: VIEWER_ID,
            query: "coop",
            type: "all",
            limit: 3,
            offset: 0
        });

        assert.deepEqual(result.counts, { users: 1, games: 1, communities: 1, posts: 1 });
        assert.equal(result.users.length, 1);
        assert.equal(result.games.length, 1);
        assert.equal(result.communities.length, 1);
        assert.equal(result.posts.length, 1);
    });

    it("should keep private accounts visible when building the user filter", async () => {
        const { prisma, calls } = createFakePrisma();
        const repository = createSearchRepository(prisma);

        await repository.search({
            viewerId: VIEWER_ID,
            query: "sam",
            type: "users",
            limit: 10,
            offset: 0
        });

        const where = calls.userFindMany[0].where;
        assert.equal(where.account_status, "ACTIVE");
        assert.equal(where.is_private, undefined);
        assert.ok(where.OR.some((clause) => clause.is_private === false));
    });

    it("should hide the description of private accounts when mapping results", async () => {
        const { prisma } = createFakePrisma({
            users: [buildUserRow({ is_private: true })]
        });
        const repository = createSearchRepository(prisma);

        const result = await repository.search({
            viewerId: VIEWER_ID,
            query: "sam",
            type: "users",
            limit: 10,
            offset: 0
        });

        assert.equal(result.users[0].description, null);
        assert.equal(result.users[0].is_private, true);
    });

    it("should expose the connection state when the viewer follows the account", async () => {
        const { prisma } = createFakePrisma({
            users: [buildUserRow({
                Follows_Follows_id_followedToUser: [{ id_follower: VIEWER_ID }]
            })]
        });
        const repository = createSearchRepository(prisma);

        const result = await repository.search({
            viewerId: VIEWER_ID,
            query: "sam",
            type: "users",
            limit: 10,
            offset: 0
        });

        assert.equal(result.users[0].connection_state, "following");
    });

    it("should include joined private communities when filtering posts", async () => {
        const { prisma, calls } = createFakePrisma({
            memberships: [{ id_community: COMMUNITY_ID }],
            posts: [buildPostRow()]
        });
        const repository = createSearchRepository(prisma);

        const result = await repository.search({
            viewerId: VIEWER_ID,
            query: "coop",
            type: "posts",
            limit: 10,
            offset: 0
        });

        const communityConditions = calls.postFindMany[0].where.AND[1].OR;
        assert.deepEqual(communityConditions[2], { id_community: { in: [COMMUNITY_ID] } });
        assert.equal(result.posts[0].is_community_member, true);
    });

    it("should escape wildcards when the query is passed to Prisma", async () => {
        const { prisma, calls } = createFakePrisma();
        const repository = createSearchRepository(prisma);

        await repository.search({
            viewerId: VIEWER_ID,
            query: "100%",
            type: "games",
            limit: 10,
            offset: 0
        });

        assert.equal(calls.gameFindMany[0].where.OR[0].name.contains, "100\\%");
    });

    it("should apply the offset only to the requested group", async () => {
        const { prisma, calls } = createFakePrisma();
        const repository = createSearchRepository(prisma);

        await repository.search({
            viewerId: VIEWER_ID,
            query: "coop",
            type: "posts",
            limit: 5,
            offset: 10
        });

        assert.equal(calls.postFindMany[0].skip, 10);
        assert.equal(calls.postFindMany[0].take, 5);
    });

    it("should match private communities only by name when searching communities", async () => {
        const { prisma, calls } = createFakePrisma();
        const repository = createSearchRepository(prisma);

        await repository.search({
            viewerId: VIEWER_ID,
            query: "coop",
            type: "communities",
            limit: 10,
            offset: 0
        });

        const where = calls.communityFindMany[0].where;
        assert.equal(where.status, "ACTIVE");
        assert.deepEqual(where.OR[1].type, "PUBLIC");
    });

    it("should filter public accounts when accountVisibility is public", async () => {
        const { prisma, calls } = createFakePrisma();
        const repository = createSearchRepository(prisma);

        await repository.search({
            viewerId: VIEWER_ID,
            query: "sam",
            type: "users",
            limit: 10,
            offset: 0,
            filters: { accountVisibility: "public" }
        });

        const where = calls.userFindMany[0].where;
        assert.equal(where.is_private, false);
        assert.equal(where.account_status, "ACTIVE");
        assert.ok(where.Blocks_Blocks_id_blockerToUser);
        assert.ok(where.Blocks_Blocks_id_blockedToUser);
    });

    it("should filter private accounts when accountVisibility is private", async () => {
        const { prisma, calls } = createFakePrisma();
        const repository = createSearchRepository(prisma);

        await repository.search({
            viewerId: VIEWER_ID,
            query: "sam",
            type: "users",
            limit: 10,
            offset: 0,
            filters: { accountVisibility: "private" }
        });

        assert.equal(calls.userFindMany[0].where.is_private, true);
    });

    it("should filter games by genre and platform when both are provided", async () => {
        const { prisma, calls } = createFakePrisma();
        const repository = createSearchRepository(prisma);

        await repository.search({
            viewerId: VIEWER_ID,
            query: "quest",
            type: "games",
            limit: 10,
            offset: 0,
            filters: { genres: ["RPG"], platforms: ["PC"] }
        });

        const where = calls.gameFindMany[0].where;
        assert.equal(where.status, "ACTIVE");
        assert.equal(where.AND.length, 3);
        assert.deepEqual(where.AND[1].OR[0].genre, { equals: "RPG", mode: "insensitive" });
        assert.deepEqual(where.AND[2].OR[0].platform, { equals: "PC", mode: "insensitive" });
    });

    it("should match games with any of the selected genres", async () => {
        const { prisma, calls } = createFakePrisma();
        const repository = createSearchRepository(prisma);

        await repository.search({
            viewerId: VIEWER_ID,
            query: "",
            type: "games",
            limit: 10,
            offset: 0,
            filters: { genres: ["RPG", "Action"], platforms: [] }
        });

        const where = calls.gameFindMany[0].where;
        assert.equal(where.OR, undefined);
        assert.equal(where.AND.length, 1);
        assert.deepEqual(where.AND[0].OR, [
            { genre: { equals: "RPG", mode: "insensitive" } },
            { genre: { equals: "Action", mode: "insensitive" } }
        ]);
    });

    it("should filter communities by type when communityVisibility is provided", async () => {
        const { prisma, calls } = createFakePrisma();
        const repository = createSearchRepository(prisma);

        await repository.search({
            viewerId: VIEWER_ID,
            query: "coop",
            type: "communities",
            limit: 10,
            offset: 0,
            filters: { communityVisibility: "private" }
        });

        assert.equal(calls.communityFindMany[0].where.type, "PRIVATE");
    });

    it("should apply filters to the counts of every group", async () => {
        const { prisma, calls } = createFakePrisma();
        const repository = createSearchRepository(prisma);

        await repository.search({
            viewerId: VIEWER_ID,
            query: "coop",
            type: "all",
            limit: 10,
            offset: 0,
            filters: {
                genres: ["RPG"],
                platforms: ["PC"],
                accountVisibility: "private",
                communityVisibility: "public"
            }
        });

        assert.equal(calls.count[0].args.where.is_private, true);
        assert.deepEqual(
            calls.count[1].args.where.AND[1].OR[0].genre,
            { equals: "RPG", mode: "insensitive" }
        );
        assert.deepEqual(
            calls.count[1].args.where.AND[2].OR[0].platform,
            { equals: "PC", mode: "insensitive" }
        );
        assert.equal(calls.count[2].args.where.type, "PUBLIC");
    });

    it("should escape wildcard characters in genre filters", async () => {
        const { prisma, calls } = createFakePrisma();
        const repository = createSearchRepository(prisma);

        await repository.search({
            viewerId: VIEWER_ID,
            query: "coop",
            type: "games",
            limit: 10,
            offset: 0,
            filters: { genres: ["100%_\\"], platforms: [] }
        });

        assert.equal(
            calls.gameFindMany[0].where.AND[1].OR[0].genre.equals,
            "100\\%\\_\\\\"
        );
    });

    it("should omit text conditions when searching only with filters", async () => {
        const { prisma, calls } = createFakePrisma();
        const repository = createSearchRepository(prisma);

        await repository.search({
            viewerId: VIEWER_ID,
            query: "",
            type: "all",
            limit: 10,
            offset: 0,
            filters: { genres: ["RPG"], platforms: [] }
        });

        assert.equal(calls.userFindMany.length, 0);
        assert.equal(calls.communityFindMany.length, 0);
        assert.equal(calls.postFindMany.length, 0);
        assert.equal(calls.gameFindMany.length, 1);
        assert.equal(calls.gameFindMany[0].where.OR, undefined);
        assert.equal(calls.gameFindMany[0].where.AND[0].OR[0].genre.equals, "RPG");
    });

    it("should only query groups with an active filter when q is empty", async () => {
        const { prisma, calls } = createFakePrisma();
        const repository = createSearchRepository(prisma);

        await repository.search({
            viewerId: VIEWER_ID,
            query: "",
            type: "all",
            limit: 10,
            offset: 0,
            filters: { accountVisibility: "private", communityVisibility: "all" }
        });

        assert.equal(calls.gameFindMany.length, 0);
        assert.equal(calls.communityFindMany.length, 0);
        assert.equal(calls.postFindMany.length, 0);
        assert.equal(calls.userFindMany.length, 1);
        assert.equal(calls.userFindMany[0].where.is_private, true);
        assert.deepEqual(calls.count.map((entry) => entry.model), ["user"]);
    });
});
