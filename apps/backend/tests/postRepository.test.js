const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const {
    MAX_POST_IMAGES,
    createPostRepository,
    isWithinPostEditWindow
} = require("../src/repositories/postRepository");

const POST_ID = "11111111-1111-4111-8111-111111111111";
const USER_ID = "22222222-2222-4222-8222-222222222222";
const VIEWER_ID = "66666666-6666-4666-8666-666666666666";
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
        updated_at: null,
        Videogames: null,
        Communities: null,
        User: { username: "sam", display_name: "Sam", profile_photo_url: "/uploads/sam.png" },
        PostImages: [],
        _count: { Reaction: 0, Comment: 0 },
        ...overrides
    };
}

function createFakePrisma({
    videogame = { id_videogame: VIDEOGAME_ID },
    existingPost = null,
    updatedPost = null,
    postRows = []
} = {}) {
    const createArgs = [];
    const updateArgs = [];
    const findFirstArgs = [];
    const findManyArgs = [];
    const deleteManyArgs = [];
    const prisma = {
        videogames: {
            async findFirst() {
                return videogame;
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
                return existingPost;
            },
            async findMany(args) {
                findManyArgs.push(args);
                return postRows;
            }
        },
        async $transaction(callback) {
            return callback({
                postImages: {
                    async deleteMany(args) {
                        deleteManyArgs.push(args);
                        return { count: 0 };
                    }
                },
                post: {
                    async create(args) {
                        createArgs.push(args);
                        return buildPostRow();
                    },
                    async update(args) {
                        updateArgs.push(args);
                        return updatedPost ?? buildPostRow();
                    }
                }
            });
        }
    };
    return { prisma, createArgs, updateArgs, findFirstArgs, findManyArgs, deleteManyArgs };
}

function buildExistingPost(overrides = {}) {
    return {
        id_user: USER_ID,
        content: "First post",
        image_url: null,
        created_at: new Date(Date.now() - 60 * 1000),
        updated_at: null,
        PostImages: [],
        ...overrides
    };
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

describe("postRepository.findPostsByUserId", () => {
    it("should restrict the author to visible accounts when the viewer is signed in", async () => {
        const { prisma, findManyArgs } = createFakePrisma();
        const repository = createPostRepository(prisma);

        await repository.findPostsByUserId(USER_ID, VIEWER_ID);

        assert.deepEqual(findManyArgs[0].where.User.OR, [
            { is_private: false },
            { id_user: VIEWER_ID },
            { Follows_Follows_id_followedToUser: { some: { id_follower: VIEWER_ID } } }
        ]);
    });

    it("should keep only public accounts when there is no viewer", async () => {
        const { prisma, findManyArgs } = createFakePrisma();
        const repository = createPostRepository(prisma);

        await repository.findPostsByUserId(USER_ID, null);

        assert.equal(findManyArgs[0].where.User.is_private, false);
    });

    it("should exclude accounts blocked in either direction when the viewer is signed in",
        async () => {
            const { prisma, findManyArgs } = createFakePrisma();
            const repository = createPostRepository(prisma);

            await repository.findPostsByUserId(USER_ID, VIEWER_ID);

            assert.deepEqual(findManyArgs[0].where.User.Blocks_Blocks_id_blockedToUser, {
                none: { id_blocker: VIEWER_ID }
            });
        });

    it("should keep posts outside communities or in public communities when listing by user",
        async () => {
            const { prisma, findManyArgs } = createFakePrisma();
            const repository = createPostRepository(prisma);

            await repository.findPostsByUserId(USER_ID, VIEWER_ID);

            assert.deepEqual(findManyArgs[0].where.OR, [
                { id_community: null },
                { Communities: { status: "ACTIVE", type: "PUBLIC" } }
            ]);
        });

    it("should list the posts newest first when the account has posts", async () => {
        const { prisma, findManyArgs } = createFakePrisma();
        const repository = createPostRepository(prisma);

        await repository.findPostsByUserId(USER_ID, VIEWER_ID);

        assert.deepEqual(findManyArgs[0].orderBy, { created_at: "desc" });
    });

    it("should map the posts when the account has posts", async () => {
        const { prisma } = createFakePrisma({ postRows: [buildPostRow()] });
        const repository = createPostRepository(prisma);

        const posts = await repository.findPostsByUserId(USER_ID, VIEWER_ID);

        assert.equal(posts[0].author_username, "sam");
    });
});

describe("isWithinPostEditWindow", () => {
    it("should return true when the last edit is exactly fifteen minutes old", () => {
        const now = new Date("2026-12-06T12:00:00.000Z");
        const lastEditAt = new Date("2026-12-06T11:45:00.000Z");

        assert.equal(isWithinPostEditWindow(lastEditAt, now), true);
    });

    it("should return false when the last edit is older than fifteen minutes", () => {
        const now = new Date("2026-12-06T12:00:01.000Z");
        const lastEditAt = new Date("2026-12-06T11:45:00.000Z");

        assert.equal(isWithinPostEditWindow(lastEditAt, now), false);
    });
});

describe("postRepository.updatePost", () => {
    function createUpdatePayload(overrides = {}) {
        return {
            postId: POST_ID,
            userId: USER_ID,
            ...overrides
        };
    }

    it("should update content and spoiler when the author edits within the window", async () => {
        const { prisma, updateArgs } = createFakePrisma({
            existingPost: buildExistingPost()
        });
        const repository = createPostRepository(prisma);

        const result = await repository.updatePost(createUpdatePayload({
            content: "  Edited text  ",
            isSpoiler: true
        }));

        assert.equal(result.outcome, "updated");
        assert.equal(updateArgs[0].data.content, "Edited text");
        assert.equal(updateArgs[0].data.is_spoiler, true);
    });

    it("should replace images when the payload includes image URLs", async () => {
        const firstImageUrl = `/uploads/posts/${POST_ID}-20261206T120000123Z-aa11bb22.png`;
        const secondImageUrl = `/uploads/posts/${POST_ID}-20261206T120001123Z-cc33dd44.png`;
        const { prisma, updateArgs, deleteManyArgs } = createFakePrisma({
            existingPost: buildExistingPost({
                image_url: "/uploads/posts/old.jpg",
                PostImages: [{ image_url: "/uploads/posts/old.jpg" }]
            })
        });
        const repository = createPostRepository(prisma);

        const result = await repository.updatePost(createUpdatePayload({
            imageUrls: [firstImageUrl, secondImageUrl]
        }));

        assert.equal(result.outcome, "updated");
        assert.deepEqual(deleteManyArgs[0], { where: { id_post: POST_ID } });
        assert.equal(updateArgs[0].data.image_url, firstImageUrl);
        assert.equal(updateArgs[0].data.PostImages.create.length, 2);
        assert.equal(updateArgs[0].data.PostImages.create[1].position, 1);
    });

    it("should reject images that belong to another post", async () => {
        const { prisma, updateArgs } = createFakePrisma({
            existingPost: buildExistingPost()
        });
        const repository = createPostRepository(prisma);

        const result = await repository.updatePost(createUpdatePayload({
            imageUrls: [IMAGE_URLS[0]]
        }));

        assert.deepEqual(result, { outcome: "invalidImage" });
        assert.equal(updateArgs.length, 0);
    });

    it("should accept a newly uploaded image whose path uses the post id", async () => {
        const newImageUrl = `/uploads/posts/${POST_ID}-20261206T120000123Z-aa11bb22.png`;
        const { prisma, updateArgs } = createFakePrisma({
            existingPost: buildExistingPost()
        });
        const repository = createPostRepository(prisma);

        const result = await repository.updatePost(createUpdatePayload({
            imageUrls: [newImageUrl]
        }));

        assert.equal(result.outcome, "updated");
        assert.equal(updateArgs[0].data.image_url, newImageUrl);
    });

    it("should keep an existing legacy image when the payload resends it", async () => {
        const legacyImageUrl = "/uploads/posts/legacy.jpg";
        const { prisma, updateArgs } = createFakePrisma({
            existingPost: buildExistingPost({
                content: "Text",
                image_url: legacyImageUrl,
                PostImages: [{ image_url: legacyImageUrl }]
            })
        });
        const repository = createPostRepository(prisma);

        const result = await repository.updatePost(createUpdatePayload({
            imageUrls: [legacyImageUrl]
        }));

        assert.equal(result.outcome, "updated");
        assert.equal(updateArgs[0].data.image_url, legacyImageUrl);
    });

    it("should remove every image when the payload sends an empty list", async () => {
        const { prisma, updateArgs, deleteManyArgs } = createFakePrisma({
            existingPost: buildExistingPost({
                content: "Text",
                image_url: "/uploads/posts/old.jpg",
                PostImages: [{ image_url: "/uploads/posts/old.jpg" }]
            })
        });
        const repository = createPostRepository(prisma);

        const result = await repository.updatePost(createUpdatePayload({ imageUrls: [] }));

        assert.equal(result.outcome, "updated");
        assert.deepEqual(deleteManyArgs[0], { where: { id_post: POST_ID } });
        assert.equal(updateArgs[0].data.image_url, null);
        assert.equal("PostImages" in updateArgs[0].data, false);
    });

    it("should keep content when only the spoiler flag changes", async () => {
        const { prisma, updateArgs } = createFakePrisma({
            existingPost: buildExistingPost()
        });
        const repository = createPostRepository(prisma);

        await repository.updatePost(createUpdatePayload({ isSpoiler: true }));

        assert.equal("content" in updateArgs[0].data, false);
        assert.equal(updateArgs[0].data.is_spoiler, true);
    });

    it("should return notFound when the post belongs to another account", async () => {
        const { prisma, updateArgs } = createFakePrisma({
            existingPost: buildExistingPost({ id_user: "99999999-9999-4999-8999-999999999999" })
        });
        const repository = createPostRepository(prisma);

        const result = await repository.updatePost(createUpdatePayload());

        assert.deepEqual(result, { outcome: "notFound" });
        assert.equal(updateArgs.length, 0);
    });

    it("should return notFound when the post does not exist", async () => {
        const { prisma } = createFakePrisma({ existingPost: null });
        const repository = createPostRepository(prisma);

        const result = await repository.updatePost(createUpdatePayload());

        assert.deepEqual(result, { outcome: "notFound" });
    });

    it("should return expired when the last edit is older than fifteen minutes", async () => {
        const { prisma, updateArgs } = createFakePrisma({
            existingPost: buildExistingPost({
                created_at: new Date(Date.now() - 20 * 60 * 1000),
                updated_at: new Date(Date.now() - 16 * 60 * 1000)
            })
        });
        const repository = createPostRepository(prisma);

        const result = await repository.updatePost(createUpdatePayload({ content: "Late" }));

        assert.deepEqual(result, { outcome: "expired" });
        assert.equal(updateArgs.length, 0);
    });

    it("should allow the edit when a previous edit reset the window", async () => {
        const { prisma, updateArgs } = createFakePrisma({
            existingPost: buildExistingPost({
                created_at: new Date(Date.now() - 60 * 60 * 1000),
                updated_at: new Date(Date.now() - 60 * 1000)
            })
        });
        const repository = createPostRepository(prisma);

        const result = await repository.updatePost(createUpdatePayload({ content: "Again" }));

        assert.equal(result.outcome, "updated");
        assert.equal(updateArgs.length, 1);
    });

    it("should return empty when content is blank and no images remain", async () => {
        const { prisma, updateArgs } = createFakePrisma({
            existingPost: buildExistingPost({
                content: "Text",
                image_url: "/uploads/posts/old.jpg",
                PostImages: [{ image_url: "/uploads/posts/old.jpg" }]
            })
        });
        const repository = createPostRepository(prisma);

        const result = await repository.updatePost(createUpdatePayload({
            content: "   ",
            imageUrls: []
        }));

        assert.deepEqual(result, { outcome: "empty" });
        assert.equal(updateArgs.length, 0);
    });

    it("should accept blank content when the post keeps an image", async () => {
        const { prisma, updateArgs } = createFakePrisma({
            existingPost: buildExistingPost({
                content: "Text",
                image_url: "/uploads/posts/old.jpg"
            })
        });
        const repository = createPostRepository(prisma);

        const result = await repository.updatePost(createUpdatePayload({ content: "" }));

        assert.equal(result.outcome, "updated");
        assert.equal(updateArgs[0].data.content, null);
    });

    it("should map updated_at when the updated post is returned", async () => {
        const updatedAt = new Date("2026-12-06T12:05:00.000Z");
        const { prisma } = createFakePrisma({
            existingPost: buildExistingPost(),
            updatedPost: buildPostRow({ updated_at: updatedAt })
        });
        const repository = createPostRepository(prisma);

        const result = await repository.updatePost(createUpdatePayload({ content: "Edited" }));

        assert.equal(result.post.updated_at, updatedAt);
    });
});
