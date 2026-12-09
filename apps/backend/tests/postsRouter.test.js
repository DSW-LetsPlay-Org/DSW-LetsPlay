const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { createApp } = require("../src/app");
const {
    AUTO_MOD_PREFIX,
    INAPPROPRIATE_CONTENT_ERROR_KEY,
    INAPPROPRIATE_CONTENT_MESSAGE
} = require("../src/moderation/contentModerator");

const SAMPLE_POST_ID = "44444444-4444-4444-8444-444444444444";
const SAMPLE_USER_ID = "22222222-2222-4222-8222-222222222222";
const SAMPLE_GAME_ID = "55555555-5555-4555-8555-555555555555";
const SAMPLE_IMAGE_URL = `/uploads/posts/${SAMPLE_POST_ID}-20261130T153000123Z-a1b2c3d4.png`;
const VALID_SESSION_REPOSITORY = {
    async findActiveSessionUser() {
        return { id_user: SAMPLE_USER_ID };
    }
};

function createMockVideogameRepository() {
    return {
        async findPublicVideogames() {
            return [];
        },
        async findPublicVideogameFilters() {
            return { genres: [], platforms: [] };
        },
        async findPublicVideogameById() {
            return null;
        },
        async findRelatedCommunitiesByVideogameId() {
            return [];
        },
        async findPublicPostsByVideogameId() {
            return [];
        },
        async findCommentsByPostId() {
            return [];
        }
    };
}

function createMockPostRepository(overrides = {}) {
    return {
        async createPost() {
            return { id_post: SAMPLE_POST_ID, image_urls: [] };
        },
        async findPostsByUserId() {
            return [];
        },
        async updatePost() {
            return { outcome: "updated", post: { id_post: SAMPLE_POST_ID } };
        },
        ...overrides
    };
}

function createMockReportRepository(overrides = {}) {
    const reports = [];
    return {
        reports,
        async createReport(payload) {
            reports.push(payload);
            return { id_report: "report-id" };
        },
        async findReports() {
            return [];
        },
        async updateReportStatus() {
            return null;
        },
        async removeReportedContentAndAttend() {
            return null;
        },
        ...overrides
    };
}

async function withServer(postRepository, callback, authRepository) {
    return withAppServer({ postRepository, authRepository }, callback);
}

async function withAppServer({ postRepository, authRepository, reportRepository }, callback) {
    const app = createApp({
        videogameRepository: createMockVideogameRepository(),
        postRepository,
        authRepository,
        reportRepository
    });
    const server = await new Promise((resolve) => {
        const instance = app.listen(0, "127.0.0.1", () => resolve(instance));
    });

    const address = server.address();
    const baseUrl = `http://127.0.0.1:${address.port}`;

    try {
        await callback(baseUrl);
    } finally {
        await new Promise((resolve, reject) => {
            server.close((err) => (err ? reject(err) : resolve()));
        });
    }
}

function postRequest(baseUrl, body) {
    return fetch(`${baseUrl}/api/posts`, {
        method: "POST",
        headers: {
            Cookie: "letsplay_session=valid-token",
            "Content-Type": "application/json"
        },
        body: JSON.stringify(body)
    });
}

function patchRequest(baseUrl, postId, body) {
    return fetch(`${baseUrl}/api/posts/${postId}`, {
        method: "PATCH",
        headers: {
            Cookie: "letsplay_session=valid-token",
            "Content-Type": "application/json"
        },
        body: JSON.stringify(body)
    });
}

describe("postsRouter", () => {
    it("should require a session when creating a post", async () => {
        await withServer(createMockPostRepository(), async (baseUrl) => {
            const response = await fetch(`${baseUrl}/api/posts`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ idPost: SAMPLE_POST_ID, content: "Hello" })
            });
            assert.equal(response.status, 401);
        }, {
            async findActiveSessionUser() {
                return null;
            }
        });
    });

    it("should create a post with the session account when the payload is valid", async () => {
        let submittedPost;
        await withServer(createMockPostRepository({
            async createPost(payload) {
                submittedPost = payload;
                return { id_post: payload.idPost, content: payload.content };
            }
        }), async (baseUrl) => {
            const response = await postRequest(baseUrl, {
                idPost: SAMPLE_POST_ID,
                content: "  Hello world  ",
                imageUrls: [SAMPLE_IMAGE_URL],
                isSpoiler: true,
                userId: SAMPLE_USER_ID
            });
            const body = await response.json();

            assert.equal(response.status, 201);
            assert.equal(submittedPost.userId, SAMPLE_USER_ID);
            assert.equal(submittedPost.content, "Hello world");
            assert.deepEqual(submittedPost.imageUrls, [SAMPLE_IMAGE_URL]);
            assert.equal(submittedPost.isSpoiler, true);
            assert.equal(body.post.id_post, SAMPLE_POST_ID);
        }, VALID_SESSION_REPOSITORY);
    });

    it("should accept exactly three images when the payload is valid", async () => {
        const threeImages = [
            SAMPLE_IMAGE_URL,
            `/uploads/posts/${SAMPLE_POST_ID}-20261130T153001123Z-b1c2d3e4.jpg`,
            `/uploads/posts/${SAMPLE_POST_ID}-20261130T153002123Z-c1d2e3f4.webp`
        ];
        await withServer(createMockPostRepository(), async (baseUrl) => {
            const response = await postRequest(baseUrl, {
                idPost: SAMPLE_POST_ID,
                imageUrls: threeImages
            });
            assert.equal(response.status, 201);
        }, VALID_SESSION_REPOSITORY);
    });

    it("should reject an empty post when it has no content and no images", async () => {
        await withServer(createMockPostRepository(), async (baseUrl) => {
            const response = await postRequest(baseUrl, {
                idPost: SAMPLE_POST_ID,
                content: "   "
            });
            const body = await response.json();

            assert.equal(response.status, 400);
            assert.deepEqual(body, { error: "Post content or image is required" });
        }, VALID_SESSION_REPOSITORY);
    });

    it("should reject more than three images", async () => {
        const fourImages = Array.from({ length: 4 }, (_, index) =>
            `/uploads/posts/${SAMPLE_POST_ID}-20261130T15300${index}123Z-a1b2c3d4.png`
        );
        await withServer(createMockPostRepository(), async (baseUrl) => {
            const response = await postRequest(baseUrl, {
                idPost: SAMPLE_POST_ID,
                imageUrls: fourImages
            });
            const body = await response.json();

            assert.equal(response.status, 400);
            assert.deepEqual(body, { error: "A post can include up to 3 images" });
        }, VALID_SESSION_REPOSITORY);
    });

    it("should reject an image that belongs to another post", async () => {
        await withServer(createMockPostRepository(), async (baseUrl) => {
            const response = await postRequest(baseUrl, {
                idPost: SAMPLE_POST_ID,
                imageUrls: [SAMPLE_IMAGE_URL.replace(SAMPLE_POST_ID, SAMPLE_USER_ID)]
            });
            const body = await response.json();

            assert.equal(response.status, 400);
            assert.deepEqual(body, { error: "Invalid post image" });
        }, VALID_SESSION_REPOSITORY);
    });

    it("should reject content longer than 2000 characters", async () => {
        await withServer(createMockPostRepository(), async (baseUrl) => {
            const response = await postRequest(baseUrl, {
                idPost: SAMPLE_POST_ID,
                content: "a".repeat(2001)
            });
            assert.equal(response.status, 400);
        }, VALID_SESSION_REPOSITORY);
    });

    it("should return 404 when the associated videogame is not found", async () => {
        await withServer(createMockPostRepository({
            async createPost() {
                return null;
            }
        }), async (baseUrl) => {
            const response = await postRequest(baseUrl, {
                idPost: SAMPLE_POST_ID,
                content: "Hello",
                videogameId: SAMPLE_GAME_ID
            });
            const body = await response.json();

            assert.equal(response.status, 404);
            assert.deepEqual(body, { error: "Videogame not found" });
        }, VALID_SESSION_REPOSITORY);
    });

    it("should return 409 when the post id already exists", async () => {
        await withServer(createMockPostRepository({
            async createPost() {
                const error = new Error("Unique constraint failed");
                error.code = "P2002";
                throw error;
            }
        }), async (baseUrl) => {
            const response = await postRequest(baseUrl, {
                idPost: SAMPLE_POST_ID,
                content: "Hello"
            });
            assert.equal(response.status, 409);
        }, VALID_SESSION_REPOSITORY);
    });

    it("should return the posts of an account when the user id is valid", async () => {
        const expectedPosts = [{ id_post: SAMPLE_POST_ID, content: "Hello" }];
        await withServer(createMockPostRepository({
            async findPostsByUserId(userId, viewerId) {
                assert.equal(userId, SAMPLE_USER_ID);
                assert.equal(viewerId, SAMPLE_USER_ID);
                return expectedPosts;
            }
        }), async (baseUrl) => {
            const response = await fetch(`${baseUrl}/api/posts/user/${SAMPLE_USER_ID}`, {
                headers: { Cookie: "letsplay_session=valid-token" }
            });
            const body = await response.json();

            assert.equal(response.status, 200);
            assert.deepEqual(body, { posts: expectedPosts });
        }, VALID_SESSION_REPOSITORY);
    });

    it("should require a session when listing the posts of an account", async () => {
        await withServer(createMockPostRepository(), async (baseUrl) => {
            const response = await fetch(`${baseUrl}/api/posts/user/${SAMPLE_USER_ID}`);

            assert.equal(response.status, 401);
        }, {
            async findActiveSessionUser() {
                return null;
            }
        });
    });

    it("should reject an invalid user id when listing posts", async () => {
        await withServer(createMockPostRepository(), async (baseUrl) => {
            const response = await fetch(`${baseUrl}/api/posts/user/not-a-uuid`, {
                headers: { Cookie: "letsplay_session=valid-token" }
            });
            const body = await response.json();

            assert.equal(response.status, 400);
            assert.deepEqual(body, { error: "Invalid user id" });
        }, VALID_SESSION_REPOSITORY);
    });

    it("should require a session when updating a post", async () => {
        await withServer(createMockPostRepository(), async (baseUrl) => {
            const response = await fetch(`${baseUrl}/api/posts/${SAMPLE_POST_ID}`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ content: "Edited" })
            });
            assert.equal(response.status, 401);
        }, {
            async findActiveSessionUser() {
                return null;
            }
        });
    });

    it("should update a post when the payload is valid", async () => {
        let submittedPayload;
        const updatedPost = { id_post: SAMPLE_POST_ID, content: "Edited" };
        await withServer(createMockPostRepository({
            async updatePost(payload) {
                submittedPayload = payload;
                return { outcome: "updated", post: updatedPost };
            }
        }), async (baseUrl) => {
            const response = await patchRequest(baseUrl, SAMPLE_POST_ID, {
                content: "  Edited  ",
                isSpoiler: true,
                imageUrls: [SAMPLE_IMAGE_URL]
            });
            const body = await response.json();

            assert.equal(response.status, 200);
            assert.equal(submittedPayload.userId, SAMPLE_USER_ID);
            assert.equal(submittedPayload.content, "Edited");
            assert.equal(submittedPayload.isSpoiler, true);
            assert.deepEqual(submittedPayload.imageUrls, [SAMPLE_IMAGE_URL]);
            assert.deepEqual(body, { post: updatedPost });
        }, VALID_SESSION_REPOSITORY);
    });

    it("should reject an invalid post id when updating", async () => {
        await withServer(createMockPostRepository(), async (baseUrl) => {
            const response = await patchRequest(baseUrl, "not-a-uuid", { content: "Edited" });
            const body = await response.json();

            assert.equal(response.status, 400);
            assert.deepEqual(body, { error: "Invalid post id" });
        }, VALID_SESSION_REPOSITORY);
    });

    it("should reject an update without editable fields", async () => {
        await withServer(createMockPostRepository(), async (baseUrl) => {
            const response = await patchRequest(baseUrl, SAMPLE_POST_ID, {});
            const body = await response.json();

            assert.equal(response.status, 400);
            assert.deepEqual(body, { error: "At least one field is required" });
        }, VALID_SESSION_REPOSITORY);
    });

    it("should reject content longer than 2000 characters when updating", async () => {
        await withServer(createMockPostRepository(), async (baseUrl) => {
            const response = await patchRequest(baseUrl, SAMPLE_POST_ID, {
                content: "a".repeat(2001)
            });
            assert.equal(response.status, 400);
        }, VALID_SESSION_REPOSITORY);
    });

    it("should reject a non-boolean spoiler flag when updating", async () => {
        await withServer(createMockPostRepository(), async (baseUrl) => {
            const response = await patchRequest(baseUrl, SAMPLE_POST_ID, {
                isSpoiler: "yes"
            });
            const body = await response.json();

            assert.equal(response.status, 400);
            assert.deepEqual(body, { error: "Invalid spoiler flag" });
        }, VALID_SESSION_REPOSITORY);
    });

    it("should reject more than three images when updating", async () => {
        const fourImages = Array.from({ length: 4 }, (_, index) =>
            `/uploads/posts/${SAMPLE_POST_ID}-20261130T15300${index}123Z-a1b2c3d4.png`
        );
        await withServer(createMockPostRepository(), async (baseUrl) => {
            const response = await patchRequest(baseUrl, SAMPLE_POST_ID, {
                imageUrls: fourImages
            });
            const body = await response.json();

            assert.equal(response.status, 400);
            assert.deepEqual(body, { error: "A post can include up to 3 images" });
        }, VALID_SESSION_REPOSITORY);
    });

    it("should return 400 when the repository rejects an image from another post", async () => {
        await withServer(createMockPostRepository({
            async updatePost() {
                return { outcome: "invalidImage" };
            }
        }), async (baseUrl) => {
            const response = await patchRequest(baseUrl, SAMPLE_POST_ID, {
                imageUrls: [SAMPLE_IMAGE_URL.replace(SAMPLE_POST_ID, SAMPLE_USER_ID)]
            });
            const body = await response.json();

            assert.equal(response.status, 400);
            assert.deepEqual(body, { error: "Invalid post image" });
        }, VALID_SESSION_REPOSITORY);
    });

    it("should accept an empty image list when updating", async () => {
        let submittedPayload;
        await withServer(createMockPostRepository({
            async updatePost(payload) {
                submittedPayload = payload;
                return { outcome: "updated", post: { id_post: SAMPLE_POST_ID } };
            }
        }), async (baseUrl) => {
            const response = await patchRequest(baseUrl, SAMPLE_POST_ID, {
                imageUrls: []
            });

            assert.equal(response.status, 200);
            assert.deepEqual(submittedPayload.imageUrls, []);
        }, VALID_SESSION_REPOSITORY);
    });

    it("should return 404 when the post is not owned by the session account", async () => {
        await withServer(createMockPostRepository({
            async updatePost() {
                return { outcome: "notFound" };
            }
        }), async (baseUrl) => {
            const response = await patchRequest(baseUrl, SAMPLE_POST_ID, { content: "Edited" });
            const body = await response.json();

            assert.equal(response.status, 404);
            assert.deepEqual(body, { error: "Post not found" });
        }, VALID_SESSION_REPOSITORY);
    });

    it("should return 403 when the edit window has expired", async () => {
        await withServer(createMockPostRepository({
            async updatePost() {
                return { outcome: "expired" };
            }
        }), async (baseUrl) => {
            const response = await patchRequest(baseUrl, SAMPLE_POST_ID, { content: "Edited" });
            const body = await response.json();

            assert.equal(response.status, 403);
            assert.deepEqual(body, { error: "Post edit window has expired" });
        }, VALID_SESSION_REPOSITORY);
    });

    it("should return 400 when the update leaves the post empty", async () => {
        await withServer(createMockPostRepository({
            async updatePost() {
                return { outcome: "empty" };
            }
        }), async (baseUrl) => {
            const response = await patchRequest(baseUrl, SAMPLE_POST_ID, {
                content: "",
                imageUrls: []
            });
            const body = await response.json();

            assert.equal(response.status, 400);
            assert.deepEqual(body, { error: "Post content or image is required" });
        }, VALID_SESSION_REPOSITORY);
    });

    it("should return 404 when the post disappears before the update", async () => {
        await withServer(createMockPostRepository({
            async updatePost() {
                const error = new Error("Record not found");
                error.code = "P2025";
                throw error;
            }
        }), async (baseUrl) => {
            const response = await patchRequest(baseUrl, SAMPLE_POST_ID, { content: "Edited" });

            assert.equal(response.status, 404);
        }, VALID_SESSION_REPOSITORY);
    });

    it("should reject a post when its text is blocked by moderation", async () => {
        const postRepository = {
            ...createMockPostRepository(),
            async createPost() {
                assert.fail("no post must be stored when the content is blocked");
            }
        };
        const dependencies = { postRepository, authRepository: VALID_SESSION_REPOSITORY };
        await withAppServer(dependencies, async (baseUrl) => {
            const response = await postRequest(baseUrl, {
                idPost: SAMPLE_POST_ID,
                content: "hablamos de pedofilia"
            });
            const body = await response.json();

            assert.equal(response.status, 400);
            assert.deepEqual(body, {
                error: INAPPROPRIATE_CONTENT_MESSAGE,
                errorKey: INAPPROPRIATE_CONTENT_ERROR_KEY
            });
        });
    });

    it("should create an automatic report when the post text is flagged", async () => {
        const reportRepository = createMockReportRepository();
        await withAppServer({
            postRepository: createMockPostRepository(),
            authRepository: VALID_SESSION_REPOSITORY,
            reportRepository
        }, async (baseUrl) => {
            const response = await postRequest(baseUrl, {
                idPost: SAMPLE_POST_ID,
                content: "eres un idiota"
            });

            assert.equal(response.status, 201);
            assert.equal(reportRepository.reports.length, 1);
            assert.equal(reportRepository.reports[0].contentType, "POST");
            assert.equal(reportRepository.reports[0].reportedContentId, SAMPLE_POST_ID);
            assert.ok(reportRepository.reports[0].description.startsWith(AUTO_MOD_PREFIX));
        });
    });

    it("should keep creating the post when the automatic report fails", async () => {
        const reportRepository = createMockReportRepository({
            async createReport() {
                throw new Error("Report storage is unavailable");
            }
        });
        await withAppServer({
            postRepository: createMockPostRepository(),
            authRepository: VALID_SESSION_REPOSITORY,
            reportRepository
        }, async (baseUrl) => {
            const response = await postRequest(baseUrl, {
                idPost: SAMPLE_POST_ID,
                content: "eres un idiota"
            });

            assert.equal(response.status, 201);
        });
    });

    it("should reject an update when its text is blocked by moderation", async () => {
        const postRepository = {
            ...createMockPostRepository(),
            async updatePost() {
                assert.fail("no post must be updated when the content is blocked");
            }
        };
        const dependencies = { postRepository, authRepository: VALID_SESSION_REPOSITORY };
        await withAppServer(dependencies, async (baseUrl) => {
            const response = await patchRequest(baseUrl, SAMPLE_POST_ID, {
                content: "hablamos de pedofilia"
            });
            const body = await response.json();

            assert.equal(response.status, 400);
            assert.deepEqual(body, {
                error: INAPPROPRIATE_CONTENT_MESSAGE,
                errorKey: INAPPROPRIATE_CONTENT_ERROR_KEY
            });
        });
    });

    it("should create an automatic report when the update text is flagged", async () => {
        const reportRepository = createMockReportRepository();
        await withAppServer({
            postRepository: createMockPostRepository(),
            authRepository: VALID_SESSION_REPOSITORY,
            reportRepository
        }, async (baseUrl) => {
            const response = await patchRequest(baseUrl, SAMPLE_POST_ID, {
                content: "eres un idiota"
            });

            assert.equal(response.status, 200);
            assert.equal(reportRepository.reports.length, 1);
            assert.equal(reportRepository.reports[0].reportedContentId, SAMPLE_POST_ID);
        });
    });

    it("should not analyze the text when the update only changes images", async () => {
        const reportRepository = createMockReportRepository();
        await withAppServer({
            postRepository: createMockPostRepository(),
            authRepository: VALID_SESSION_REPOSITORY,
            reportRepository
        }, async (baseUrl) => {
            const response = await patchRequest(baseUrl, SAMPLE_POST_ID, {
                imageUrls: [SAMPLE_IMAGE_URL]
            });

            assert.equal(response.status, 200);
            assert.deepEqual(reportRepository.reports, []);
        });
    });
});
