const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const {
    MAX_POST_IMAGES,
    createPostRepository
} = require("../src/repositories/postRepository");

const POST_ID = "11111111-1111-4111-8111-111111111111";
const USER_ID = "22222222-2222-4222-8222-222222222222";
const VIDEOGAME_ID = "33333333-3333-4333-8333-333333333333";
const IMAGE_URLS = [
    "/uploads/posts/first.jpg",
    "/uploads/posts/second.jpg",
    "/uploads/posts/third.jpg",
    "/uploads/posts/fourth.jpg"
];

function buildPostRow(overrides = {}) {
    return {
        id_post: POST_ID,
        id_videogame: null,
        id_community: null,
        content: "First post",
        image_url: null,
        is_spoiler: false,
        created_at: new Date("2026-12-06T00:00:00.000Z"),
        Videogames: null,
        Communities: null,
        User: { username: "sam", display_name: "Sam", profile_photo_url: "/uploads/sam.png" },
        PostImages: [],
        _count: { Reaction: 0, Comment: 0 },
        ...overrides
    };
}

function createFakePrisma({ videogame = { id_videogame: VIDEOGAME_ID } } = {}) {
    const createArgs = [];
    const prisma = {
        videogames: {
            async findFirst() {
                return videogame;
            }
        },
        async $transaction(callback) {
            return callback({
                post: {
                    async create(args) {
                        createArgs.push(args);
                        return buildPostRow();
                    }
                }
            });
        }
    };
    return { prisma, createArgs };
}

function createPayload(overrides = {}) {
    return {
        idPost: POST_ID,
        userId: USER_ID,
        content: "First post",
        imageUrls: [],
        isSpoiler: false,
        videogameId: null,
        ...overrides
    };
}

describe("postRepository.createPost", () => {
    it("should connect the author relation when creating a post", async () => {
        const { prisma, createArgs } = createFakePrisma();
        const repository = createPostRepository(prisma);

        await repository.createPost(createPayload());

        assert.deepEqual(createArgs[0].data.User, { connect: { id_user: USER_ID } });
    });

    it("should connect the videogame relation when the post has an active videogame",
        async () => {
            const { prisma, createArgs } = createFakePrisma();
            const repository = createPostRepository(prisma);

            await repository.createPost(createPayload({ videogameId: VIDEOGAME_ID }));

            assert.deepEqual(
                createArgs[0].data.Videogames,
                { connect: { id_videogame: VIDEOGAME_ID } }
            );
        });

    it("should omit the videogame relation when the post is general", async () => {
        const { prisma, createArgs } = createFakePrisma();
        const repository = createPostRepository(prisma);

        await repository.createPost(createPayload());

        assert.equal("Videogames" in createArgs[0].data, false);
    });

    it("should keep only the first three images when more are submitted", async () => {
        const { prisma, createArgs } = createFakePrisma();
        const repository = createPostRepository(prisma);

        await repository.createPost(createPayload({ imageUrls: IMAGE_URLS }));

        const { data } = createArgs[0];
        assert.equal(data.PostImages.create.length, MAX_POST_IMAGES);
        assert.equal(data.image_url, IMAGE_URLS[0]);
    });

    it("should return null when the videogame is not active", async () => {
        const { prisma, createArgs } = createFakePrisma({ videogame: null });
        const repository = createPostRepository(prisma);

        const post = await repository.createPost(createPayload({ videogameId: VIDEOGAME_ID }));

        assert.equal(post, null);
        assert.equal(createArgs.length, 0);
    });

    it("should map the created post when the author relation is returned", async () => {
        const { prisma } = createFakePrisma();
        const repository = createPostRepository(prisma);

        const post = await repository.createPost(createPayload());

        assert.equal(post.author_username, "sam");
        assert.equal(post.author_profile_photo_url, "/uploads/sam.png");
    });
});
