const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { createApp } = require("../src/app");
const { createUserReviewsRepository } = require("../src/repositories/userReviewsRepository");

const VIEWER_ID = "11111111-1111-4111-8111-111111111111";
const TARGET_ID = "22222222-2222-4222-8222-222222222222";
const REVIEW_ID = "33333333-3333-4333-8333-333333333333";
const SESSION_COOKIE = "letsplay_session=valid-token";
const DEFAULT_ORIGIN = "http://localhost:5173";

function createMockUserReviewsRepository(overrides = {}) {
    const calls = { upsert: [], del: [] };
    return {
        calls,
        async getUserStats() {
            if (overrides.missingUser) {
                return null;
            }
            if (overrides.privateRestricted) {
                return { isPrivateRestricted: true, stats: null };
            }
            return {
                isPrivateRestricted: false,
                stats: {
                    postsCount: 4,
                    commentsCount: 7,
                    reactionsReceived: 15,
                    followersCount: 12,
                    followingCount: 9,
                    videogamesCount: 3,
                    communitiesCount: 2,
                    averageRating: 4.5,
                    reviewsCount: 2
                }
            };
        },
        async listUserReviews() {
            if (overrides.missingUser) {
                return null;
            }
            return {
                isPrivateRestricted: false,
                summary: { averageRating: 4.5, totalReviews: 1 },
                reviews: [
                    {
                        id_review: REVIEW_ID,
                        rating: 5,
                        comment: "Great teammate!",
                        created_at: "2026-12-08T12:00:00.000Z",
                        updated_at: null,
                        reviewer: {
                            id_user: VIEWER_ID,
                            username: "viewer",
                            display_name: "Viewer",
                            profile_photo_url: null
                        }
                    }
                ],
                myReview: null
            };
        },
        async upsertUserReview(reviewerId, targetUserId, input) {
            calls.upsert.push({ reviewerId, targetUserId, input });
            if (overrides.missingUser) {
                return null;
            }
            return {
                review: {
                    id_review: REVIEW_ID,
                    rating: input.rating,
                    comment: input.comment || "",
                    created_at: "2026-12-08T12:00:00.000Z",
                    updated_at: null,
                    reviewer: {
                        id_user: reviewerId,
                        username: "viewer",
                        display_name: "Viewer",
                        profile_photo_url: null
                    }
                },
                summary: { averageRating: input.rating, totalReviews: 1 }
            };
        },
        async deleteUserReview(reviewerId, targetUserId) {
            calls.del.push({ reviewerId, targetUserId });
            if (overrides.missingReview) {
                return null;
            }
            return { deleted: true, summary: { averageRating: null, totalReviews: 0 } };
        }
    };
}

async function withReviewsServer(userReviewsRepository, callback) {
    const app = createApp({
        videogameRepository: { async findPublicVideogames() { return []; } },
        authRepository: {
            async findActiveSessionUser(tokenHash) {
                return tokenHash ? { id_user: VIEWER_ID } : null;
            }
        },
        userReviewsRepository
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

describe("userReviewsRouter", () => {
    it("should require an active session for stats and reviews endpoints", async () => {
        await withReviewsServer(createMockUserReviewsRepository(), async (baseUrl) => {
            const statsRes = await fetch(`${baseUrl}/api/users/${TARGET_ID}/stats`);
            const reviewsRes = await fetch(`${baseUrl}/api/users/${TARGET_ID}/reviews`);
            assert.equal(statsRes.status, 401);
            assert.equal(reviewsRes.status, 401);
        });
    });

    it("should return 200 with user stats and respect private restriction", async () => {
        await withReviewsServer(createMockUserReviewsRepository(), async (baseUrl) => {
            const res = await request(baseUrl, `/api/users/${TARGET_ID}/stats`);
            assert.equal(res.status, 200);
            const body = await res.json();
            assert.equal(body.isPrivateRestricted, false);
            assert.equal(body.stats.postsCount, 4);
            assert.equal(body.stats.averageRating, 4.5);
        });

        await withReviewsServer(
            createMockUserReviewsRepository({ privateRestricted: true }),
            async (baseUrl) => {
                const res = await request(baseUrl, `/api/users/${TARGET_ID}/stats`);
                assert.equal(res.status, 200);
                const body = await res.json();
                assert.equal(body.isPrivateRestricted, true);
                assert.equal(body.stats, null);
            }
        );
    });

    it("should reject self-review, invalid ratings, and comments over 500 chars", async () => {
        await withReviewsServer(createMockUserReviewsRepository(), async (baseUrl) => {
            const selfRes = await request(baseUrl, `/api/users/${VIEWER_ID}/reviews`, {
                method: "PUT",
                body: JSON.stringify({ rating: 5, comment: "Nice" })
            });
            assert.equal(selfRes.status, 400);

            const zeroRes = await request(baseUrl, `/api/users/${TARGET_ID}/reviews`, {
                method: "PUT",
                body: JSON.stringify({ rating: 0, comment: "Bad" })
            });
            assert.equal(zeroRes.status, 400);

            const sixRes = await request(baseUrl, `/api/users/${TARGET_ID}/reviews`, {
                method: "PUT",
                body: JSON.stringify({ rating: 6, comment: "Too high" })
            });
            assert.equal(sixRes.status, 400);

            const longRes = await request(baseUrl, `/api/users/${TARGET_ID}/reviews`, {
                method: "PUT",
                body: JSON.stringify({ rating: 4, comment: "a".repeat(501) })
            });
            assert.equal(longRes.status, 400);
        });
    });

    it("should block severe inappropriate content in review comments", async () => {
        await withReviewsServer(createMockUserReviewsRepository(), async (baseUrl) => {
            const res = await request(baseUrl, `/api/users/${TARGET_ID}/reviews`, {
                method: "PUT",
                body: JSON.stringify({ rating: 1, comment: "pedofilia" })
            });
            assert.equal(res.status, 400);
            const body = await res.json();
            assert.equal(body.errorKey, "inappropriateContent");
        });
    });

    it("should upsert and delete reviews cleanly", async () => {
        const repo = createMockUserReviewsRepository();
        await withReviewsServer(repo, async (baseUrl) => {
            const putRes = await request(baseUrl, `/api/users/${TARGET_ID}/reviews`, {
                method: "PUT",
                body: JSON.stringify({ rating: 5, comment: "  Awesome support player!  " })
            });
            assert.equal(putRes.status, 200);
            const putBody = await putRes.json();
            assert.equal(putBody.review.rating, 5);
            assert.equal(putBody.review.comment, "Awesome support player!");

            const delRes = await request(baseUrl, `/api/users/${TARGET_ID}/reviews`, {
                method: "DELETE"
            });
            assert.equal(delRes.status, 200);
            const delBody = await delRes.json();
            assert.equal(delBody.deleted, true);
        });
    });
});

describe("userReviewsRepository", () => {
    it("should aggregate user statistics and round averageRating to 1 decimal", async () => {
        const repo = createUserReviewsRepository({
            user: {
                async findFirst() {
                    return { id_user: TARGET_ID, is_private: false };
                }
            },
            post: { async count() { return 3; } },
            comment: { async count() { return 8; } },
            reaction: { async count() { return 12; } },
            follows: { async count() { return 5; } },
            userVideogames: { async count() { return 2; } },
            communityMembers: { async count() { return 1; } },
            userReview: {
                async aggregate() {
                    return { _avg: { rating: 4.3333 }, _count: { id_review: 3 } };
                }
            }
        });

        const result = await repo.getUserStats(TARGET_ID, VIEWER_ID);
        assert.equal(result.isPrivateRestricted, false);
        assert.equal(result.stats.postsCount, 3);
        assert.equal(result.stats.averageRating, 4.3);
        assert.equal(result.stats.reviewsCount, 3);
    });

    it("should return null on deleteUserReview when P2025 is thrown", async () => {
        const repo = createUserReviewsRepository({
            userReview: {
                async delete() {
                    const err = new Error("Not found");
                    err.code = "P2025";
                    throw err;
                }
            }
        });

        const result = await repo.deleteUserReview(VIEWER_ID, TARGET_ID);
        assert.equal(result, null);
    });
});
