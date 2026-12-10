const crypto = require("node:crypto");

const MENTION_REGEX = /(?:^|[\s(])@([a-zA-Z0-9_]{1,12})\b/g;
const MAX_MENTIONS_PER_ITEM = 10;

/**
 * Extracts unique mentioned usernames (up to 10) from post or comment text.
 *
 * @param {string} text - Post or comment text.
 * @returns {Array<string>} Unique lowercase usernames.
 */
function extractMentionUsernames(text) {
    if (typeof text !== "string" || text.trim() === "") {
        return [];
    }

    const found = new Set();
    for (const match of text.matchAll(MENTION_REGEX)) {
        found.add(match[1].toLowerCase());
        if (found.size >= MAX_MENTIONS_PER_ITEM) {
            break;
        }
    }
    return Array.from(found);
}

/**
 * Maps a SocialNotifications Prisma row into the API response shape.
 *
 * @param {object} row - Prisma SocialNotifications row with actor relation.
 * @returns {object} Public notification payload.
 */
function mapNotification(row) {
    const actor = row.User_SocialNotifications_id_actorToUser;
    return {
        id_notification: row.id_notification,
        type: row.type,
        id_post: row.id_post,
        id_comment: row.id_comment,
        created_at: row.created_at,
        read_at: row.read_at,
        actor: actor
            ? {
                id_user: actor.id_user,
                username: actor.username,
                display_name: actor.display_name,
                avatar_url: actor.profile_photo_url
            }
            : null
    };
}

/**
 * Maps a UserNotifications (moderation/system) Prisma row into the unified API shape.
 *
 * @param {object} row - Prisma UserNotifications row.
 * @returns {object} Public notification payload.
 */
function mapUserNotification(row) {
    return {
        id_notification: row.id_notification,
        type: row.type,
        id_post: null,
        id_comment: null,
        id_report: row.id_report ?? null,
        created_at: row.created_at,
        read_at: row.read_at,
        actor: null
    };
}

/**
 * Creates the notifications repository for followers, comments, reactions, and mentions
 * (RF-115, RF-116, CU-37, CU-38).
 *
 * @param {import("@prisma/client").PrismaClient} prisma - Prisma client instance.
 * @returns {object} Notifications repository operations.
 */
function createNotificationsRepository(prisma) {
    async function hasBlockOrMute(recipientId, actorId) {
        const [block, mute] = await Promise.all([
            prisma.blocks.findFirst({
                where: {
                    OR: [
                        { id_blocker: recipientId, id_blocked: actorId },
                        { id_blocker: actorId, id_blocked: recipientId }
                    ]
                },
                select: { id_blocker: true }
            }),
            prisma.mutes.findUnique({
                where: {
                    id_muter_id_muted: {
                        id_muter: recipientId,
                        id_muted: actorId
                    }
                },
                select: { id_muter: true }
            })
        ]);

        return Boolean(block || mute);
    }

    /**
     * Persists a social notification unless self-triggered, blocked, or muted.
     *
     * @param {{
     *   recipientId: string,
     *   actorId: string,
     *   type: "NEW_FOLLOWER" | "NEW_COMMENT" | "NEW_REACTION" | "MENTION",
     *   postId?: string|null,
     *   commentId?: string|null
     * }} params - Notification details.
     * @returns {Promise<object|null>} Created row or null when skipped.
     */
    async function createNotification({
        recipientId,
        actorId,
        type,
        postId = null,
        commentId = null
    }) {
        if (!recipientId || !actorId || recipientId.toLowerCase() === actorId.toLowerCase()) {
            return null;
        }
        if (await hasBlockOrMute(recipientId, actorId)) {
            return null;
        }

        return prisma.socialNotifications.create({
            data: {
                id_notification: crypto.randomUUID(),
                id_user: recipientId,
                id_actor: actorId,
                type,
                id_post: postId,
                id_comment: commentId
            }
        });
    }

    /**
     * Parses @username mentions and creates MENTION notifications for active users.
     *
     * @param {{
     *   actorId: string,
     *   text: string,
     *   postId?: string|null,
     *   commentId?: string|null,
     *   excludeUserIds?: Array<string>
     * }} params - Mention context.
     * @returns {Promise<number>} Count of created mention notifications.
     */
    async function notifyMentions({
        actorId,
        text,
        postId = null,
        commentId = null,
        excludeUserIds = []
    }) {
        const usernames = extractMentionUsernames(text);
        if (usernames.length === 0 || !actorId) {
            return 0;
        }

        const excluded = new Set(
            [actorId, ...excludeUserIds]
                .filter(Boolean)
                .map((id) => id.toLowerCase())
        );

        const mentionedUsers = await prisma.user.findMany({
            where: {
                account_status: "ACTIVE",
                OR: usernames.map((username) => ({
                    username: {
                        equals: username,
                        mode: "insensitive"
                    }
                }))
            },
            select: { id_user: true }
        });

        let createdCount = 0;
        for (const user of mentionedUsers) {
            if (excluded.has(user.id_user.toLowerCase())) {
                continue;
            }
            const created = await createNotification({
                recipientId: user.id_user,
                actorId,
                type: "MENTION",
                postId,
                commentId
            });
            if (created) {
                createdCount += 1;
            }
        }
        return createdCount;
    }

    /**
     * Finds the owner user UUID of an active post.
     *
     * @param {string} postId - Post UUID.
     * @returns {Promise<string|null>} Post owner UUID or null.
     */
    async function findPostOwnerId(postId) {
        const post = await prisma.post.findFirst({
            where: { id_post: postId, status: "ACTIVE" },
            select: { id_user: true }
        });
        return post?.id_user ?? null;
    }

    /**
     * Toggles a user's reaction on an active post and notifies the author when added.
     *
     * @param {string} postId - Post UUID.
     * @param {string} userId - Acting user UUID.
     * @returns {Promise<{ reacted: boolean, reactionCount: number }|null>}
     */
    async function togglePostReaction(postId, userId) {
        const post = await prisma.post.findFirst({
            where: { id_post: postId, status: "ACTIVE" },
            select: { id_post: true, id_user: true }
        });
        if (!post) {
            return null;
        }

        const key = {
            id_user_id_post: {
                id_user: userId,
                id_post: postId
            }
        };
        const existing = await prisma.reaction.findUnique({
            where: key,
            select: { id_post: true }
        });

        let reacted = false;
        if (existing) {
            await prisma.reaction.delete({ where: key });
        } else {
            await prisma.reaction.create({
                data: {
                    id_user: userId,
                    id_post: postId
                }
            });
            reacted = true;
            await createNotification({
                recipientId: post.id_user,
                actorId: userId,
                type: "NEW_REACTION",
                postId
            });
        }

        const reactionCount = await prisma.reaction.count({
            where: { id_post: postId }
        });

        return { reacted, reactionCount };
    }

    /**
     * Lists notifications for the viewer, excluding blocked/muted/inactive actors.
     *
     * @param {string} viewerId - Signed-in user UUID.
     * @param {{ limit?: number, offset?: number }} [pagination] - Pagination bounds.
     * @returns {Promise<{ notifications: Array<object>, unreadCount: number }>}
     */
    async function listNotifications(viewerId, { limit = 30, offset = 0 } = {}) {
        const visibilityWhere = {
            id_user: viewerId,
            User_SocialNotifications_id_actorToUser: {
                account_status: "ACTIVE",
                Blocks_Blocks_id_blockedToUser: {
                    none: { id_blocker: viewerId }
                },
                Blocks_Blocks_id_blockerToUser: {
                    none: { id_blocked: viewerId }
                },
                Mutes_Mutes_id_mutedToUser: {
                    none: { id_muter: viewerId }
                }
            }
        };

        const fetchWindow = offset + limit;
        const hasUserNotifications = Boolean(prisma.userNotifications);
        const [socialRows, socialUnreadCount, userRows, userUnreadCount] = await Promise.all([
            prisma.socialNotifications.findMany({
                where: visibilityWhere,
                orderBy: { created_at: "desc" },
                take: hasUserNotifications ? fetchWindow : limit,
                skip: hasUserNotifications ? 0 : offset,
                select: {
                    id_notification: true,
                    type: true,
                    id_post: true,
                    id_comment: true,
                    created_at: true,
                    read_at: true,
                    User_SocialNotifications_id_actorToUser: {
                        select: {
                            id_user: true,
                            username: true,
                            display_name: true,
                            profile_photo_url: true
                        }
                    }
                }
            }),
            prisma.socialNotifications.count({
                where: {
                    ...visibilityWhere,
                    read_at: null
                }
            }),
            hasUserNotifications
                ? prisma.userNotifications.findMany({
                    where: { id_user: viewerId },
                    orderBy: { created_at: "desc" },
                    take: fetchWindow,
                    select: {
                        id_notification: true,
                        id_report: true,
                        type: true,
                        created_at: true,
                        read_at: true
                    }
                })
                : Promise.resolve([]),
            hasUserNotifications
                ? prisma.userNotifications.count({
                    where: {
                        id_user: viewerId,
                        read_at: null
                    }
                })
                : Promise.resolve(0)
        ]);

        const merged = hasUserNotifications
            ? [
                ...socialRows.map(mapNotification),
                ...userRows.map(mapUserNotification)
            ]
                .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
                .slice(offset, offset + limit)
            : socialRows.map(mapNotification);

        return {
            notifications: merged,
            unreadCount: socialUnreadCount + userUnreadCount
        };
    }

    /**
     * Marks a single notification owned by the viewer as read (RF-116, CU-38).
     *
     * @param {string} notificationId - Notification UUID.
     * @param {string} viewerId - Signed-in user UUID.
     * @returns {Promise<object|null>} Updated notification or null if not found.
     */
    async function markAsRead(notificationId, viewerId) {
        const existing = await prisma.socialNotifications.findFirst({
            where: {
                id_notification: notificationId,
                id_user: viewerId
            },
            select: {
                id_notification: true,
                read_at: true
            }
        });
        if (!existing) {
            if (!prisma.userNotifications) {
                return null;
            }
            const existingUserNotif = await prisma.userNotifications.findFirst({
                where: {
                    id_notification: notificationId,
                    id_user: viewerId
                },
                select: {
                    id_notification: true,
                    read_at: true
                }
            });
            if (!existingUserNotif) {
                return null;
            }
            const updatedUserNotif = await prisma.userNotifications.update({
                where: { id_notification: notificationId },
                data: { read_at: existingUserNotif.read_at ?? new Date() },
                select: {
                    id_notification: true,
                    id_report: true,
                    type: true,
                    created_at: true,
                    read_at: true
                }
            });
            return mapUserNotification(updatedUserNotif);
        }

        const updated = await prisma.socialNotifications.update({
            where: { id_notification: notificationId },
            data: { read_at: existing.read_at ?? new Date() },
            select: {
                id_notification: true,
                type: true,
                id_post: true,
                id_comment: true,
                created_at: true,
                read_at: true,
                User_SocialNotifications_id_actorToUser: {
                    select: {
                        id_user: true,
                        username: true,
                        display_name: true,
                        profile_photo_url: true
                    }
                }
            }
        });

        return mapNotification(updated);
    }

    /**
     * Marks all unread notifications for the viewer as read.
     *
     * @param {string} viewerId - Signed-in user UUID.
     * @returns {Promise<{ updatedCount: number }>}
     */
    async function markAllAsRead(viewerId) {
        const now = new Date();
        const [socialResult, userResult] = await Promise.all([
            prisma.socialNotifications.updateMany({
                where: {
                    id_user: viewerId,
                    read_at: null
                },
                data: {
                    read_at: now
                }
            }),
            prisma.userNotifications
                ? prisma.userNotifications.updateMany({
                    where: {
                        id_user: viewerId,
                        read_at: null
                    },
                    data: {
                        read_at: now
                    }
                })
                : Promise.resolve({ count: 0 })
        ]);
        return { updatedCount: socialResult.count + userResult.count };
    }

    return {
        createNotification,
        notifyMentions,
        findPostOwnerId,
        togglePostReaction,
        listNotifications,
        markAsRead,
        markAllAsRead
    };
}

module.exports = {
    extractMentionUsernames,
    createNotificationsRepository
};
