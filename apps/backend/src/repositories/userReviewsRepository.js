const crypto = require("node:crypto");
const { buildNotBlockedFilter, buildVisibleAccountFilter } = require("./visibilityFilters");

const RECORD_NOT_FOUND_CODE = "P2025";

const REVIEW_INCLUDE = {
    User_UserReview_id_reviewerToUser: {
        select: {
            id_user: true,
            username: true,
            display_name: true,
            profile_photo_url: true
        }
    }
};

/**
 * Maps a Prisma UserReview row to the API response shape.
 *
 * @param {object|null} row - UserReview row with reviewer relation.
 * @returns {object|null} Mapped review or null.
 */
function mapReview(row) {
    if (!row) {
        return null;
    }

    const reviewer = row.User_UserReview_id_reviewerToUser;
    return {
        id_review: row.id_review,
        rating: row.rating,
        comment: row.comment || "",
        created_at: row.created_at,
        updated_at: row.updated_at,
        reviewer: reviewer
            ? {
                id_user: reviewer.id_user,
                username: reviewer.username,
                display_name: reviewer.display_name,
                profile_photo_url: reviewer.profile_photo_url
            }
            : null
    };
}

/**
 * Computes rounded average rating (1 decimal) and total count from Prisma aggregate.
 *
 * @param {{ _avg: { rating: number|null }, _count: { id_review: number } }} agg - Prisma aggregate result.
 * @returns {{ averageRating: number|null, totalReviews: number }} Rating summary.
 */
function formatSummary(agg) {
    const totalReviews = agg?._count?.id_review ?? 0;
    const rawAvg = agg?._avg?.rating;
    const averageRating = totalReviews > 0 && typeof rawAvg === "number"
        ? Math.round(rawAvg * 10) / 10
        : null;
    return { averageRating, totalReviews };
}

/**
 * Creates the repository for user ratings, reviews, and basic profile statistics.
 *
 * @param {import("@prisma/client").PrismaClient} prisma - Prisma client instance.
 * @returns {object} Repository operations.
 */
function createUserReviewsRepository(prisma) {
    /**
     * Checks whether viewer can view a target user's profile and whether full
     * stats/reviews are visible (respecting blocks and private accounts).
     *
     * @param {string} targetUserId - Profile owner uuid.
     * @param {string} viewerId - Signed-in viewer uuid.
     * @returns {Promise<{ target: object, canViewDetails: boolean }|null>} Access descriptor or null.
     */
    async function resolveProfileAccess(targetUserId, viewerId) {
        const target = await prisma.user.findFirst({
            where: {
                id_user: targetUserId,
                account_status: "ACTIVE",
                ...buildNotBlockedFilter(viewerId)
            },
            select: {
                id_user: true,
                is_private: true
            }
        });
        if (!target) {
            return null;
        }

        if (!target.is_private || target.id_user.toLowerCase() === viewerId.toLowerCase()) {
            return { target, canViewDetails: true };
        }

        const follow = await prisma.follows.findUnique({
            where: {
                id_follower_id_followed: {
                    id_follower: viewerId,
                    id_followed: target.id_user
                }
            },
            select: { id_follower: true }
        });
        return { target, canViewDetails: follow !== null };
    }

    /**
     * Computes basic activity and reputation statistics for a user profile.
     *
     * @param {string} targetUserId - Profile owner uuid.
     * @param {string} viewerId - Signed-in viewer uuid.
     * @returns {Promise<{ isPrivateRestricted: boolean, stats: object|null }|null>}
     */
    async function getUserStats(targetUserId, viewerId) {
        const access = await resolveProfileAccess(targetUserId, viewerId);
        if (!access) {
            return null;
        }
        if (!access.canViewDetails) {
            return { isPrivateRestricted: true, stats: null };
        }

        const [
            postsCount,
            commentsCount,
            reactionsReceived,
            followersCount,
            followingCount,
            videogamesCount,
            communitiesCount,
            reviewAgg
        ] = await Promise.all([
            prisma.post.count({
                where: { id_user: targetUserId, status: "ACTIVE" }
            }),
            prisma.comment.count({
                where: { id_user: targetUserId }
            }),
            prisma.reaction.count({
                where: { Post: { id_user: targetUserId, status: "ACTIVE" } }
            }),
            prisma.follows.count({
                where: {
                    id_followed: targetUserId,
                    User_Follows_id_followerToUser: buildVisibleAccountFilter(viewerId)
                }
            }),
            prisma.follows.count({
                where: {
                    id_follower: targetUserId,
                    User_Follows_id_followedToUser: buildVisibleAccountFilter(viewerId)
                }
            }),
            prisma.userVideogames.count({
                where: {
                    id_user: targetUserId,
                    Videogames: { status: "ACTIVE" }
                }
            }),
            prisma.communityMembers.count({
                where: {
                    id_user: targetUserId,
                    Communities: { status: "ACTIVE" }
                }
            }),
            prisma.userReview.aggregate({
                where: {
                    id_reviewed_user: targetUserId,
                    User_UserReview_id_reviewerToUser: { account_status: "ACTIVE" }
                },
                _avg: { rating: true },
                _count: { id_review: true }
            })
        ]);

        const reviewSummary = formatSummary(reviewAgg);

        return {
            isPrivateRestricted: false,
            stats: {
                postsCount,
                commentsCount,
                reactionsReceived,
                followersCount,
                followingCount,
                videogamesCount,
                communitiesCount,
                averageRating: reviewSummary.averageRating,
                reviewsCount: reviewSummary.totalReviews
            }
        };
    }

    /**
     * Lists reviews for a user profile along with summary metrics and the viewer's own review.
     *
     * @param {string} targetUserId - Profile owner uuid.
     * @param {string} viewerId - Signed-in viewer uuid.
     * @param {{ limit: number, offset: number }} pagination - Pagination options.
     * @returns {Promise<object|null>} Reviews response or null if profile unavailable.
     */
    async function listUserReviews(targetUserId, viewerId, { limit, offset }) {
        const access = await resolveProfileAccess(targetUserId, viewerId);
        if (!access) {
            return null;
        }
        if (!access.canViewDetails) {
            return {
                isPrivateRestricted: true,
                summary: { averageRating: null, totalReviews: 0 },
                reviews: [],
                myReview: null
            };
        }

        const visibleWhere = {
            id_reviewed_user: targetUserId,
            User_UserReview_id_reviewerToUser: buildVisibleAccountFilter(viewerId)
        };

        const [agg, rows, myRow] = await Promise.all([
            prisma.userReview.aggregate({
                where: visibleWhere,
                _avg: { rating: true },
                _count: { id_review: true }
            }),
            prisma.userReview.findMany({
                where: visibleWhere,
                include: REVIEW_INCLUDE,
                orderBy: { created_at: "desc" },
                take: limit,
                skip: offset
            }),
            targetUserId.toLowerCase() === viewerId.toLowerCase()
                ? Promise.resolve(null)
                : prisma.userReview.findUnique({
                    where: {
                        id_reviewer_id_reviewed_user: {
                            id_reviewer: viewerId,
                            id_reviewed_user: targetUserId
                        }
                    },
                    include: REVIEW_INCLUDE
                })
        ]);

        return {
            isPrivateRestricted: false,
            summary: formatSummary(agg),
            reviews: rows.map(mapReview),
            myReview: mapReview(myRow)
        };
    }

    /**
     * Creates or updates the signed-in user's rating/review for another active, unblocked user.
     *
     * @param {string} reviewerId - Signed-in author uuid.
     * @param {string} targetUserId - Reviewed user uuid.
     * @param {{ rating: number, comment: string|null }} input - Validated review payload.
     * @returns {Promise<{ review: object, summary: object }|null>} Updated review and summary, or null if target unavailable.
     */
    async function upsertUserReview(reviewerId, targetUserId, { rating, comment }) {
        const target = await prisma.user.findFirst({
            where: {
                id_user: targetUserId,
                account_status: "ACTIVE",
                ...buildNotBlockedFilter(reviewerId)
            },
            select: { id_user: true }
        });
        if (!target) {
            return null;
        }

        const saved = await prisma.userReview.upsert({
            where: {
                id_reviewer_id_reviewed_user: {
                    id_reviewer: reviewerId,
                    id_reviewed_user: targetUserId
                }
            },
            create: {
                id_review: crypto.randomUUID(),
                id_reviewer: reviewerId,
                id_reviewed_user: targetUserId,
                rating,
                comment
            },
            update: {
                rating,
                comment
            },
            include: REVIEW_INCLUDE
        });

        const agg = await prisma.userReview.aggregate({
            where: {
                id_reviewed_user: targetUserId,
                User_UserReview_id_reviewerToUser: buildVisibleAccountFilter(reviewerId)
            },
            _avg: { rating: true },
            _count: { id_review: true }
        });

        return {
            review: mapReview(saved),
            summary: formatSummary(agg)
        };
    }

    /**
     * Deletes the signed-in user's review for a target user.
     *
     * @param {string} reviewerId - Signed-in author uuid.
     * @param {string} targetUserId - Reviewed user uuid.
     * @returns {Promise<{ deleted: boolean, summary: object }|null>} Summary or null if review was not found.
     */
    async function deleteUserReview(reviewerId, targetUserId) {
        try {
            await prisma.userReview.delete({
                where: {
                    id_reviewer_id_reviewed_user: {
                        id_reviewer: reviewerId,
                        id_reviewed_user: targetUserId
                    }
                }
            });
        } catch (error) {
            if (error?.code === RECORD_NOT_FOUND_CODE) {
                return null;
            }
            throw error;
        }

        const agg = await prisma.userReview.aggregate({
            where: {
                id_reviewed_user: targetUserId,
                User_UserReview_id_reviewerToUser: buildVisibleAccountFilter(reviewerId)
            },
            _avg: { rating: true },
            _count: { id_review: true }
        });

        return {
            deleted: true,
            summary: formatSummary(agg)
        };
    }

    return {
        getUserStats,
        listUserReviews,
        upsertUserReview,
        deleteUserReview
    };
}

module.exports = {
    createUserReviewsRepository
};
