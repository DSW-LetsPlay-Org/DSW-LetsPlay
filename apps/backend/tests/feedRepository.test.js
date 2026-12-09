const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { createFeedRepository, parseFeedCursor } = require("../src/repositories/feedRepository");

const VIEWER_ID = "22222222-2222-4222-8222-222222222222";
const FOLLOWED_ID = "33333333-3333-4333-8333-333333333333";
const COMMUNITY_ID = "44444444-4444-4444-8444-444444444444";
const POST_ID = "55555555-5555-4555-8555-555555555555";
const CURSOR_POST_ID = "66666666-6666-4666-8666-666666666666";
const CREATED_AT = new Date("2026-12-06T10:00:00.000Z");

function buildPostRow(overrides = {}) {
    return {
        id_post: POST_ID,
        id_videogame: null,
        id_community: null,
        content: "Feed post",
        image_url: null,
        is_spoiler: false,
        created_at: CREATED_AT,
        updated_at: null,
        Videogames: null,
        Communities: null,
        User: { username: "sam", display_name: "Sam", profile_photo_url: null },
        PostImages: [],
        _count: { Reaction: 0, Comment: 0 },
        ...overrides
    };
}

function createFakePrisma({
    follows = [],
    memberships = [],
    preference = null,
    preferredMatch = null,
    rows = []
} = {}) {
    const findManyArgs = [];
    const findFirstArgs = [];
    const prisma = {
        follows: {
            async findMany() {
                return follows;
            }
        },
        communityMembers: {
            async findMany() {
                return memberships;
            }
        },
        gamerPreference: {
            async findUnique() {
                return preference;
            }
        },
        report: {
            async findMany() {
                return [];
            }
        },
        post: {
            async findFirst(args) {
                findFirstArgs.push(args);
                return preferredMatch;
            },
            async findMany(args) {
                findManyArgs.push(args);
                return rows;
            }
        }
    };
    return { prisma, findManyArgs, findFirstArgs };
}

describe("feedRepository.findFeedPage", () => {
    it("should select posts from followed accounts when the viewer follows someone", async () => {
        const { prisma, findManyArgs } = createFakePrisma({
            follows: [{ id_followed: FOLLOWED_ID }]
        });
        const repository = createFeedRepository(prisma);

        await repository.findFeedPage({ viewerId: VIEWER_ID, limit: 20 });

        const scope = findManyArgs[0].where.AND[0];
        assert.deepEqual(scope.AND[0].OR[0], { id_user: { in: [FOLLOWED_ID] } });
    });

    it("should mark posts from joined communities when the viewer is a member", async () => {
        const { prisma } = createFakePrisma({
            memberships: [{ id_community: COMMUNITY_ID }],
            rows: [buildPostRow({ id_community: COMMUNITY_ID })]
        });
        const repository = createFeedRepository(prisma);

        const page = await repository.findFeedPage({ viewerId: VIEWER_ID, limit: 20 });

        assert.equal(page.posts[0].is_community_member, true);
    });

    it("should filter by survey preferences when the viewer has no follows or communities", async () => {
        const { prisma, findManyArgs } = createFakePrisma({
            preference: { favorite_genres: ["RPG"], active_platforms: ["PC"] },
            preferredMatch: { id_post: POST_ID }
        });
        const repository = createFeedRepository(prisma);

        await repository.findFeedPage({ viewerId: VIEWER_ID, limit: 20 });

        const scope = findManyArgs[0].where.AND[0];
        assert.ok(scope.AND.some((clause) => "Videogames" in clause));
    });

    it("should show general public posts when no post matches the survey preferences", async () => {
        const { prisma, findManyArgs } = createFakePrisma({
            preference: { favorite_genres: ["RPG"], active_platforms: ["PC"] },
            preferredMatch: null
        });
        const repository = createFeedRepository(prisma);

        await repository.findFeedPage({ viewerId: VIEWER_ID, limit: 20 });

        const scope = findManyArgs[0].where.AND[0];
        assert.equal("Videogames" in scope, false);
    });

    it("should return a next cursor when more posts exist than the page size", async () => {
        const rows = [
            buildPostRow({ id_post: POST_ID }),
            buildPostRow({ id_post: CURSOR_POST_ID }),
            buildPostRow({ id_post: "77777777-7777-4777-8777-777777777777" })
        ];
        const { prisma, findManyArgs } = createFakePrisma({
            memberships: [{ id_community: COMMUNITY_ID }],
            rows
        });
        const repository = createFeedRepository(prisma);

        const page = await repository.findFeedPage({ viewerId: VIEWER_ID, limit: 2 });

        assert.equal(findManyArgs[0].take, 3);
        assert.equal(page.posts.length, 2);
        assert.equal(page.nextCursor, `${CREATED_AT.toISOString()}|${CURSOR_POST_ID}`);
    });

    it("should return a null next cursor when the page holds the last posts", async () => {
        const { prisma } = createFakePrisma({ rows: [buildPostRow()] });
        const repository = createFeedRepository(prisma);

        const page = await repository.findFeedPage({ viewerId: VIEWER_ID, limit: 20 });

        assert.equal(page.nextCursor, null);
    });

    it("should only return posts older than the cursor when a cursor is provided", async () => {
        const cursor = `${CREATED_AT.toISOString()}|${CURSOR_POST_ID}`;
        const { prisma, findManyArgs } = createFakePrisma({ rows: [] });
        const repository = createFeedRepository(prisma);

        await repository.findFeedPage({ viewerId: VIEWER_ID, limit: 20, cursor });

        const cursorClause = findManyArgs[0].where.AND[1];
        assert.deepEqual(cursorClause.OR[0], { created_at: { lt: CREATED_AT } });
    });
});

describe("parseFeedCursor", () => {
    it("should return null when the cursor is malformed", () => {
        assert.equal(parseFeedCursor("2026-12-06T10:00:00.000Z|not-a-uuid"), null);
    });

    it("should return the decoded position when the cursor is valid", () => {
        const position = parseFeedCursor(`${CREATED_AT.toISOString()}|${CURSOR_POST_ID}`);

        assert.deepEqual(position, { createdAt: CREATED_AT, idPost: CURSOR_POST_ID });
    });
});
