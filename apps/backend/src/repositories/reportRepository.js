const crypto = require("node:crypto");
const { AUTO_MOD_PREFIX } = require("../moderation/contentModerator");

// Temporary demo user until authentication is implemented.
const DEMO_USER_ID = "10000000-0000-4000-8000-000000000001";
const DEFAULT_REMOVAL_COMMENT = "Content removed by moderator";
const RECORD_NOT_FOUND_CODE = "P2025";
const UNIQUE_VIOLATION_CODE = "P2002";
const UNRESOLVED_REPORT_STATUSES = ["PENDING", "IN_REVIEW"];
const AUTO_MOD_PREFIX_REGEX = /^(?:\[AUTO-MOD\]\s*)+/i;
const REMOVAL_GRACE_PERIOD_HOURS = 24;
const MILLISECONDS_PER_HOUR = 60 * 60 * 1000;
const APPEAL_NOT_FOUND_ERROR = "APPEAL_NOT_FOUND";
const APPEAL_REPORT_CLOSED_ERROR = "REPORT_CLOSED";
const APPEAL_ALREADY_EXISTS_ERROR = "APPEAL_EXISTS";

const CREATED_REPORT_SELECT = {
    id_report: true,
    id_reporter: true,
    content_type: true,
    id_reported_content: true,
    reason: true,
    description: true,
    status: true,
    id_reviewed_by: true,
    created_at: true,
    reviewed_at: true
};

const UPDATED_REPORT_SELECT = {
    id_report: true,
    id_reporter: true,
    content_type: true,
    id_reported_content: true,
    reason: true,
    description: true,
    evidence_url: true,
    status: true,
    id_reviewed_by: true,
    review_comment: true,
    created_at: true,
    reviewed_at: true,
    removal_scheduled_at: true
};

const APPEAL_SELECT = {
    id_appeal: true,
    id_report: true,
    appeal_type: true,
    message: true,
    status: true,
    review_comment: true,
    created_at: true,
    reviewed_at: true
};

const RECEIVED_REPORT_SELECT = {
    id_report: true,
    content_type: true,
    id_reported_content: true,
    reason: true,
    description: true,
    status: true,
    review_comment: true,
    created_at: true,
    reviewed_at: true,
    removal_scheduled_at: true,
    ReportAppeals: { select: APPEAL_SELECT }
};

const REPORT_LIST_SELECT = {
    ...UPDATED_REPORT_SELECT,
    User_Report_id_reporterToUser: { select: { username: true, display_name: true } },
    User_Report_id_reviewed_byToUser: { select: { username: true, display_name: true } }
};

const REPORTED_USER_SELECT = {
    id_user: true,
    username: true,
    display_name: true,
    description: true,
    account_status: true
};

const PRIORITY_REPORT_SELECT = {
    id_report: true,
    id_reporter: true,
    content_type: true,
    id_reported_content: true,
    description: true,
    created_at: true
};

function resolveUserReportContent(user) {
    if (!user) {
        return {
            content_author: null,
            reported_content_preview: null,
            reported_content_status: null
        };
    }

    const trimmedDescription = typeof user.description === "string"
        ? user.description.trim()
        : "";

    return {
        content_author: user.display_name
            ? `${user.display_name} (@${user.username})`
            : `@${user.username}`,
        reported_content_preview: trimmedDescription || `@${user.username}`,
        reported_content_status: user.account_status
    };
}

/**
 * Resolves the reported content preview and status for a report, following the
 * content type. LFG posts share the POST content type.
 *
 * @param {{ content_type: string, id_reported_content: string }} report - Report row.
 * @param {{ posts: Map, lfgPosts: Map, comments: Map, users?: Map }} contentById -
 * Reported content indexed by id.
 * @returns {{
 *   content_author?: string|null,
 *   reported_content_preview: string|null,
 *   reported_content_status: string|null
 * }} Preview text, status, and optional author of the reported content.
 */
function resolveReportedContent(report, contentById) {
    if (report.content_type === "POST") {
        const post = contentById.posts.get(report.id_reported_content);
        const lfgPost = contentById.lfgPosts.get(report.id_reported_content);
        return {
            reported_content_preview: post?.content ?? lfgPost?.description ?? null,
            reported_content_status: post?.status ?? lfgPost?.status ?? null
        };
    }

    if (report.content_type === "COMMENT") {
        const comment = contentById.comments.get(report.id_reported_content);
        return {
            reported_content_preview: comment?.content ?? null,
            reported_content_status: comment ? "ACTIVE" : null
        };
    }

    if (report.content_type === "USER") {
        return resolveUserReportContent(contentById.users?.get(report.id_reported_content));
    }

    return { reported_content_preview: null, reported_content_status: null };
}

/**
 * Checks whether a report row was created by the automated moderation filter.
 *
 * @param {{ description?: string }} report - Report row.
 * @returns {boolean} True when the description carries the "[AUTO-MOD]" prefix.
 */
function isAutoModeratedReport(report) {
    return typeof report.description === "string"
        && report.description.startsWith(AUTO_MOD_PREFIX);
}

/**
 * Removes the automated moderation prefix from a report description.
 *
 * @param {string} description - Raw report description.
 * @returns {string} Description without the "[AUTO-MOD]" prefix.
 */
function stripAutoModPrefix(description) {
    return description.replace(AUTO_MOD_PREFIX_REGEX, "").trim();
}

/**
 * Maps a report row to the view shared by the reporter-facing and moderation endpoints.
 *
 * @param {object} report - Report row with reporter identity already removed.
 * @param {{ posts: Map, lfgPosts: Map, comments: Map, users?: Map }} contentById - Content index.
 * @returns {object} Report view with reported content preview and automated flag.
 */
function toReportView(report, contentById) {
    return {
        id_report: report.id_report,
        content_type: report.content_type,
        id_reported_content: report.id_reported_content,
        reason: report.reason,
        description: stripAutoModPrefix(report.description),
        status: report.status,
        review_comment: report.review_comment,
        created_at: report.created_at,
        reviewed_at: report.reviewed_at,
        removal_scheduled_at: report.removal_scheduled_at,
        is_auto_moderated: isAutoModeratedReport(report),
        ...resolveReportedContent(report, contentById)
    };
}

/**
 * Resolves the author account of a reported post, including LFG posts.
 *
 * @param {string} contentId - Reported content identifier.
 * @param {{ posts: Map, lfgPosts: Map }} contentById - Reported content indexed by id.
 * @returns {string|null} Author account id or null when the post no longer exists.
 */
function resolvePostAuthorId(contentId, contentById) {
    const post = contentById.posts.get(contentId);
    const lfgPost = contentById.lfgPosts.get(contentId);
    return post?.id_user ?? lfgPost?.id_user ?? null;
}

/**
 * Resolves the account a report is attributed to: the reported account itself or the
 * author of the reported post or comment.
 *
 * @param {{ content_type: string, id_reported_content: string }} report - Report row.
 * @param {{ posts: Map, lfgPosts: Map, comments: Map }} contentById - Content indexed by id.
 * @returns {string|null} Account id or null when the author cannot be resolved.
 */
function resolveReportAccountId(report, contentById) {
    if (report.content_type === "USER") {
        return report.id_reported_content;
    }
    if (report.content_type === "POST") {
        return resolvePostAuthorId(report.id_reported_content, contentById);
    }
    if (report.content_type === "COMMENT") {
        return contentById.comments.get(report.id_reported_content)?.id_user ?? null;
    }
    return null;
}

/**
 * Resolves the grouping key of a report for the requested priority content type.
 *
 * @param {{ content_type: string, id_reported_content: string }} report - Report row.
 * @param {"POST"|"USER"} contentType - Priority ranking content type.
 * @param {{ posts: Map, lfgPosts: Map, comments: Map }} contentById - Content indexed by id.
 * @returns {string|null} Grouping key or null when the report is out of scope.
 */
function resolvePriorityGroupKey(report, contentType, contentById) {
    if (contentType === "POST") {
        return report.content_type === "POST" ? report.id_reported_content : null;
    }
    return resolveReportAccountId(report, contentById);
}

/**
 * Creates the accumulator of a priority group from its first report.
 *
 * @param {string} key - Grouping key.
 * @param {{
 *   id_report: string,
 *   id_reporter: string,
 *   description: string,
 *   created_at: string
 * }} report - First report row of the group.
 * @returns {object} Priority group accumulator.
 */
function createPriorityGroup(key, report) {
    const isAutoModerated = isAutoModeratedReport(report);
    return {
        key,
        reportIds: [report.id_report],
        reporters: new Set(isAutoModerated ? [] : [report.id_reporter]),
        reportCount: 1,
        autoModCount: isAutoModerated ? 1 : 0,
        lastReportedAt: report.created_at
    };
}

/**
 * Adds a report to an existing priority group accumulator.
 *
 * @param {object} group - Priority group accumulator.
 * @param {{
 *   id_report: string,
 *   id_reporter: string,
 *   description: string,
 *   created_at: string
 * }} report - Report row to accumulate.
 * @returns {void}
 */
function addReportToPriorityGroup(group, report) {
    const isAutoModerated = isAutoModeratedReport(report);
    group.reportIds.push(report.id_report);
    group.reportCount += 1;
    group.autoModCount += isAutoModerated ? 1 : 0;
    if (!isAutoModerated) {
        group.reporters.add(report.id_reporter);
    }
    if (Date.parse(report.created_at) > Date.parse(group.lastReportedAt)) {
        group.lastReportedAt = report.created_at;
    }
}

/**
 * Groups unresolved reports by reported post or by attributed account.
 *
 * @param {object[]} reports - Unresolved report rows.
 * @param {"POST"|"USER"} contentType - Priority ranking content type.
 * @param {{ posts: Map, lfgPosts: Map, comments: Map }} contentById - Content indexed by id.
 * @returns {Map<string, object>} Priority groups indexed by grouping key.
 */
function buildPriorityGroups(reports, contentType, contentById) {
    const groups = new Map();
    reports.forEach((report) => {
        const key = resolvePriorityGroupKey(report, contentType, contentById);
        if (!key) {
            return;
        }
        const existingGroup = groups.get(key);
        if (existingGroup) {
            addReportToPriorityGroup(existingGroup, report);
            return;
        }
        groups.set(key, createPriorityGroup(key, report));
    });
    return groups;
}

/**
 * Compares two priority groups by distinct reporters, then total reports, then recency.
 *
 * @param {object} first - Priority group accumulator.
 * @param {object} second - Priority group accumulator.
 * @returns {number} Negative when the first group must rank before the second one.
 */
function comparePriorityGroups(first, second) {
    const byReporters = second.reporters.size - first.reporters.size;
    if (byReporters !== 0) {
        return byReporters;
    }
    const byReportCount = second.reportCount - first.reportCount;
    if (byReportCount !== 0) {
        return byReportCount;
    }
    const byRecency = Date.parse(second.lastReportedAt) - Date.parse(first.lastReportedAt);
    if (byRecency !== 0) {
        return byRecency;
    }
    return first.key.localeCompare(second.key);
}

/**
 * Filters and sorts priority groups by the requested threshold and limit.
 *
 * @param {Map<string, object>} groups - Priority groups indexed by grouping key.
 * @param {{ minReporters: number, limit: number }} ranking - Ranking thresholds.
 * @returns {object[]} Ranked priority group accumulators.
 */
function rankPriorityGroups(groups, { minReporters, limit }) {
    return [...groups.values()]
        .filter((group) => group.reporters.size >= minReporters)
        .sort(comparePriorityGroups)
        .slice(0, limit);
}

/**
 * Maps a priority group accumulator to the API representation of the ranking.
 *
 * @param {object} group - Priority group accumulator.
 * @param {"POST"|"USER"} contentType - Priority ranking content type.
 * @param {{ posts: Map, lfgPosts: Map }} contentById - Reported content indexed by id.
 * @param {Map<string, object>} accountsById - Accounts indexed by id.
 * @returns {object} Priority ranking item.
 */
function toPriorityItem(group, contentType, contentById, accountsById) {
    const content = contentType === "USER"
        ? resolveUserReportContent(accountsById.get(group.key))
        : resolveReportedContent(
            { content_type: "POST", id_reported_content: group.key },
            contentById
        );

    return {
        content_type: contentType,
        id_reported_content: group.key,
        report_count: group.reportCount,
        distinct_reporter_count: group.reporters.size,
        auto_mod_count: group.autoModCount,
        last_reported_at: group.lastReportedAt,
        report_ids: group.reportIds,
        ...content
    };
}

/**
 * Replaces the content and images of a post with a review placeholder.
 *
 * @param {object} post - Public post shape.
 * @returns {object} Censored post without content or images.
 */
function censorPost(post) {
    return {
        ...post,
        content: null,
        image_url: null,
        image_urls: [],
        is_under_review: true
    };
}

/**
 * Hides the content of posts that are under review: an unresolved report, a pending appeal,
 * or a scheduled removal that has not been applied yet.
 *
 * @param {import("@prisma/client").PrismaClient} prisma - Prisma client instance.
 * @param {Array<{ id_post: string }>} posts - Public posts to check.
 * @returns {Promise<Array<object>>} Posts with `is_under_review`; censored posts lose content and images.
 * @throws {Error} When the database query fails.
 */
async function applyReviewCensorship(prisma, posts) {
    if (posts.length === 0) {
        return posts;
    }
    const reviewedReports = await prisma.report.findMany({
        where: {
            content_type: "POST",
            id_reported_content: { in: posts.map((post) => post.id_post) },
            OR: [
                { status: { in: UNRESOLVED_REPORT_STATUSES } },
                { removal_scheduled_at: { not: null } },
                { ReportAppeals: { is: { status: "PENDING" } } }
            ]
        },
        select: { id_reported_content: true }
    });
    const underReviewIds = new Set(reviewedReports.map((report) => report.id_reported_content));

    return posts.map((post) => (
        underReviewIds.has(post.id_post)
            ? censorPost(post)
            : { ...post, is_under_review: false }
    ));
}

/**
 * Creates a reusable repository for persisting and moderating content reports.
 *
 * @param {import("@prisma/client").PrismaClient} prisma - Prisma client instance.
 * @returns {{
 *   createReport: Function,
 *   findReports: Function,
 *   findPriorityReports: Function,
 *   updateReportStatus: Function,
 *   removeReportedContentAndAttend: Function
 * }} Report repository methods.
 */
function createReportRepository(prisma) {
    function findActivePost(id) {
        return prisma.post.findFirst({
            where: { id_post: id, status: "ACTIVE" },
            select: { id_post: true }
        });
    }

    function findOpenLfgPost(id) {
        return prisma.lfgPost.findFirst({
            where: { id_lfg: id, status: "OPEN" },
            select: { id_lfg: true }
        });
    }

    function findComment(id) {
        return prisma.comment.findFirst({
            where: { id_comment: id },
            select: { id_comment: true }
        });
    }

    function findActiveUser(id) {
        return prisma.user.findFirst({
            where: { id_user: id, account_status: "ACTIVE" },
            select: { id_user: true }
        });
    }

    const CONTENT_EXISTENCE_CHECKS = {
        // LFG posts share the "POST" report content type so they can be reported without altering the DB enum.
        POST: [findActivePost, findOpenLfgPost],
        COMMENT: [findComment],
        USER: [findActiveUser]
    };

    async function contentExists(contentType, reportedContentId) {
        const checks = CONTENT_EXISTENCE_CHECKS[contentType];
        if (!checks) {
            return true;
        }

        const found = await Promise.all(checks.map((check) => check(reportedContentId)));
        return found.some(Boolean);
    }

    async function findReportedContentById(reports) {
        const idsOfType = (type) => reports
            .filter((report) => report.content_type === type)
            .map((report) => report.id_reported_content);
        const postIds = idsOfType("POST");
        const userIds = idsOfType("USER");

        const [posts, lfgPosts, comments, users] = await Promise.all([
            prisma.post.findMany({
                where: { id_post: { in: postIds } },
                select: { id_post: true, id_user: true, content: true, status: true }
            }),
            prisma.lfgPost.findMany({
                where: { id_lfg: { in: postIds } },
                select: { id_lfg: true, id_user: true, description: true, status: true }
            }),
            prisma.comment.findMany({
                where: { id_comment: { in: idsOfType("COMMENT") } },
                select: { id_comment: true, id_user: true, content: true }
            }),
            userIds.length > 0
                ? prisma.user.findMany({
                    where: { id_user: { in: userIds } },
                    select: REPORTED_USER_SELECT
                })
                : Promise.resolve([])
        ]);

        return {
            posts: new Map(posts.map((post) => [post.id_post, post])),
            lfgPosts: new Map(lfgPosts.map((lfgPost) => [lfgPost.id_lfg, lfgPost])),
            comments: new Map(comments.map((comment) => [comment.id_comment, comment])),
            users: new Map(users.map((user) => [user.id_user, user]))
        };
    }

    async function removeReportedContent(tx, report) {
        if (report.content_type === "POST") {
            const { count } = await tx.post.updateMany({
                where: { id_post: report.id_reported_content },
                data: { status: "DELETED" }
            });
            if (count === 0) {
                await tx.lfgPost.updateMany({
                    where: { id_lfg: report.id_reported_content },
                    data: { status: "CANCELLED" }
                });
            }
        } else if (report.content_type === "COMMENT") {
            await tx.comment.deleteMany({ where: { id_comment: report.id_reported_content } });
        }
    }

    /**
     * Creates a pending report after verifying referenced post, LFG post, comment, or active user.
     *
     * @param {{
     *   reporterId?: string,
     *   contentType: "POST" | "COMMENT" | "USER" | "COMMUNITY",
     *   reportedContentId: string,
     *   reason: "TOXICITY" | "INAPPROPRIATE" | "SPAM" | "SPOILER" | "PIRACY" | "OTHER",
     *   description: string
     * }} params - Report creation payload.
     * @returns {Promise<object|null>} Created report row or null if the target content does not exist.
     */
    async function createReport({ reporterId, contentType, reportedContentId, reason, description }) {
        const exists = await contentExists(contentType, reportedContentId);
        if (!exists) {
            return null;
        }

        // Replace DEMO_USER_ID with the authenticated user id once auth is implemented.
        return prisma.report.create({
            data: {
                id_report: crypto.randomUUID(),
                id_reporter: reporterId || DEMO_USER_ID,
                content_type: contentType,
                id_reported_content: reportedContentId,
                reason,
                description,
                status: "PENDING"
            },
            select: CREATED_REPORT_SELECT
        });
    }

    /**
     * Lists moderation reports ordered by creation date descending with reporter, reviewer, and target content info.
     *
     * @param {{ status?: "PENDING" | "IN_REVIEW" | "ATTENDED" | "CLOSED" }} [filters] - Optional status filter.
     * @returns {Promise<object[]>} Matching report rows.
     */
    async function findReports({ status, contentType } = {}) {
        const where = {
            ...(status ? { status } : {}),
            ...(contentType ? { content_type: contentType } : {})
        };
        const reports = await prisma.report.findMany({
            where: Object.keys(where).length > 0 ? where : undefined,
            select: REPORT_LIST_SELECT,
            orderBy: { created_at: "desc" }
        });
        const contentById = await findReportedContentById(reports);

        return reports.map(({ User_Report_id_reporterToUser, User_Report_id_reviewed_byToUser, ...report }) => ({
            ...report,
            reporter_username: User_Report_id_reporterToUser.username,
            reporter_display_name: User_Report_id_reporterToUser.display_name,
            reviewer_username: User_Report_id_reviewed_byToUser?.username ?? null,
            reviewer_display_name: User_Report_id_reviewed_byToUser?.display_name ?? null,
            ...resolveReportedContent(report, contentById)
        }));
    }

    /**
     * Loads the accounts of a priority ranking, including authors that were never reported.
     *
     * @param {string[]} accountIds - Account identifiers of the ranked groups.
     * @returns {Promise<Map<string, object>>} Accounts indexed by id.
     */
    async function findAccountsById(accountIds) {
        if (accountIds.length === 0) {
            return new Map();
        }
        const users = await prisma.user.findMany({
            where: { id_user: { in: accountIds } },
            select: REPORTED_USER_SELECT
        });
        return new Map(users.map((user) => [user.id_user, user]));
    }

    /**
     * Ranks the most reported posts or accounts among unresolved reports, ordering by the
     * number of distinct human reporters so a single account cannot inflate the ranking.
     *
     * @param {{
     *   contentType: "POST" | "USER",
     *   minReporters: number,
     *   limit: number
     * }} params - Priority ranking parameters.
     * @returns {Promise<object[]>} Ranked priority items with their unresolved report ids.
     * @throws {Error} When the database query fails.
     * @example
     * const items = await reportRepository.findPriorityReports({
     *     contentType: "USER",
     *     minReporters: 2,
     *     limit: 10
     * });
     */
    async function findPriorityReports({ contentType, minReporters, limit }) {
        const reports = await prisma.report.findMany({
            where: { status: { in: UNRESOLVED_REPORT_STATUSES } },
            select: PRIORITY_REPORT_SELECT
        });
        const contentById = await findReportedContentById(reports);
        const groups = buildPriorityGroups(reports, contentType, contentById);
        const rankedGroups = rankPriorityGroups(groups, { minReporters, limit });
        const accountsById = contentType === "USER"
            ? await findAccountsById(rankedGroups.map((group) => group.key))
            : new Map();

        return rankedGroups.map((group) => (
            toPriorityItem(group, contentType, contentById, accountsById)
        ));
    }

    /**
     * Updates a report status and review metadata while satisfying chk_report_status_review.
     *
     * @param {{
     *   reportId: string,
     *   status: "IN_REVIEW" | "ATTENDED" | "CLOSED",
     *   reviewComment?: string,
     *   reviewerId?: string
     * }} params - Status update payload.
     * @returns {Promise<object|null>} Updated report row or null if the report does not exist.
     */
    async function updateReportStatus({ reportId, status, reviewComment, reviewerId }) {
        const resolvedReviewComment = typeof reviewComment === "string" && reviewComment.trim().length > 0
            ? reviewComment.trim()
            : undefined;

        try {
            return await prisma.report.update({
                where: { id_report: reportId },
                data: {
                    status,
                    review_comment: resolvedReviewComment,
                    id_reviewed_by: reviewerId || DEMO_USER_ID,
                    reviewed_at: new Date()
                },
                select: UPDATED_REPORT_SELECT
            });
        } catch (error) {
            if (error.code === RECORD_NOT_FOUND_CODE) {
                return null;
            }
            throw error;
        }
    }

    /**
     * Builds the filter that matches reports whose reported content belongs to an account.
     *
     * @param {string} userId - Account identifier.
     * @returns {Promise<object>} Prisma `where` clause for the account's reports.
     */
    async function findOwnedReportWhere(userId) {
        const [posts, lfgPosts, comments] = await Promise.all([
            prisma.post.findMany({ where: { id_user: userId }, select: { id_post: true } }),
            prisma.lfgPost.findMany({ where: { id_user: userId }, select: { id_lfg: true } }),
            prisma.comment.findMany({ where: { id_user: userId }, select: { id_comment: true } })
        ]);
        const postIds = [...posts.map((post) => post.id_post), ...lfgPosts.map((lfg) => lfg.id_lfg)];

        return {
            OR: [
                { content_type: "POST", id_reported_content: { in: postIds } },
                { content_type: "COMMENT", id_reported_content: { in: comments.map((comment) => comment.id_comment) } },
                { content_type: "USER", id_reported_content: userId }
            ]
        };
    }

    /**
     * Executes the content removals whose grace period ended. Runs lazily when the account
     * reads its reports, so no background job is needed.
     *
     * @param {string} userId - Account whose scheduled removals may be due.
     * @returns {Promise<void>}
     */
    async function applyDueRemovals(userId) {
        const ownedWhere = await findOwnedReportWhere(userId);
        const dueReports = await prisma.report.findMany({
            where: { AND: [ownedWhere, { removal_scheduled_at: { lte: new Date() } }] },
            select: { id_report: true, content_type: true, id_reported_content: true }
        });
        if (dueReports.length === 0) {
            return;
        }

        await prisma.$transaction(async (tx) => {
            for (const report of dueReports) {
                await removeReportedContent(tx, report);
                await tx.report.update({
                    where: { id_report: report.id_report },
                    data: { removal_scheduled_at: null }
                });
            }
        });
    }

    /**
     * Lists the reports received by an account, without the reporter identity.
     *
     * @param {string} userId - Account identifier.
     * @returns {Promise<object[]>} Reports ordered by creation date descending.
     * @throws {Error} When the database query fails.
     */
    async function findReceivedReports(userId) {
        await applyDueRemovals(userId);
        const ownedWhere = await findOwnedReportWhere(userId);
        const reports = await prisma.report.findMany({
            where: ownedWhere,
            select: RECEIVED_REPORT_SELECT,
            orderBy: { created_at: "desc" }
        });
        const contentById = await findReportedContentById(reports);

        return reports.map((report) => ({
            ...toReportView(report, contentById),
            appeal: report.ReportAppeals ?? null
        }));
    }

    /**
     * Loads one report received by an account. Returns null when the report belongs to another account.
     *
     * @param {string} userId - Account identifier.
     * @param {string} reportId - Report identifier.
     * @returns {Promise<object|null>} Report view or null when it is not the account's.
     */
    async function findReceivedReport(userId, reportId) {
        await applyDueRemovals(userId);
        const ownedWhere = await findOwnedReportWhere(userId);
        const report = await prisma.report.findFirst({
            where: { AND: [{ id_report: reportId }, ownedWhere] },
            select: RECEIVED_REPORT_SELECT
        });
        if (!report) {
            return null;
        }
        const contentById = await findReportedContentById([report]);

        return { ...toReportView(report, contentById), appeal: report.ReportAppeals ?? null };
    }

    /**
     * Creates the single appeal of a received report and cancels its scheduled removal.
     *
     * @param {{
     *   userId: string,
     *   reportId: string,
     *   appealType: "UNJUST" | "MISTAKE",
     *   message: string
     * }} params - Appeal payload.
     * @returns {Promise<{ appeal?: object, error?: string }>} Created appeal or the error code.
     * @throws {Error} When the database query fails for a reason other than a duplicate appeal.
     */
    async function createReportAppeal({ userId, reportId, appealType, message }) {
        const report = await findReceivedReport(userId, reportId);
        if (!report) {
            return { error: APPEAL_NOT_FOUND_ERROR };
        }
        if (report.status === "CLOSED") {
            return { error: APPEAL_REPORT_CLOSED_ERROR };
        }
        if (report.appeal) {
            return { error: APPEAL_ALREADY_EXISTS_ERROR };
        }

        try {
            const appeal = await prisma.$transaction(async (tx) => {
                const created = await tx.reportAppeals.create({
                    data: {
                        id_appeal: crypto.randomUUID(),
                        id_report: reportId,
                        id_user: userId,
                        appeal_type: appealType,
                        message
                    },
                    select: APPEAL_SELECT
                });
                await tx.report.update({
                    where: { id_report: reportId },
                    data: { removal_scheduled_at: null }
                });
                return created;
            });
            return { appeal };
        } catch (error) {
            if (error.code === UNIQUE_VIOLATION_CODE) {
                return { error: APPEAL_ALREADY_EXISTS_ERROR };
            }
            throw error;
        }
    }

    /**
     * Lists appeals for moderation, oldest first, optionally filtered by status.
     *
     * @param {{ status?: "PENDING" | "ACCEPTED" | "REJECTED" }} [filters] - Optional status filter.
     * @returns {Promise<object[]>} Appeal rows with the reported content summary.
     */
    async function findModerationAppeals({ status } = {}) {
        const appeals = await prisma.reportAppeals.findMany({
            where: status ? { status } : undefined,
            select: {
                id_appeal: true,
                id_report: true,
                appeal_type: true,
                message: true,
                status: true,
                review_comment: true,
                created_at: true,
                reviewed_at: true,
                Report: {
                    select: {
                        content_type: true,
                        id_reported_content: true,
                        reason: true,
                        description: true,
                        status: true,
                        removal_scheduled_at: true
                    }
                },
                User_ReportAppeals_id_userToUser: { select: { username: true, display_name: true } }
            },
            orderBy: { created_at: "asc" }
        });
        const contentById = await findReportedContentById(appeals.map((appeal) => appeal.Report));

        return appeals.map(({ Report: report, User_ReportAppeals_id_userToUser: appellant, ...appeal }) => ({
            ...appeal,
            appellant_username: appellant.username,
            appellant_display_name: appellant.display_name,
            report: toReportView(report, contentById)
        }));
    }

    /**
     * Accepts or rejects a pending appeal. Only pending appeals can be reviewed.
     *
     * @param {{
     *   appealId: string,
     *   status: "ACCEPTED" | "REJECTED",
     *   reviewComment?: string,
     *   reviewerId?: string
     * }} params - Appeal review payload.
     * @returns {Promise<object|null>} Reviewed appeal or null when it is missing or already reviewed.
     */
    async function reviewReportAppeal({ appealId, status, reviewComment, reviewerId }) {
        const { count } = await prisma.reportAppeals.updateMany({
            where: { id_appeal: appealId, status: "PENDING" },
            data: {
                status,
                review_comment: reviewComment || null,
                id_reviewed_by: reviewerId || DEMO_USER_ID,
                reviewed_at: new Date()
            }
        });
        if (count === 0) {
            return null;
        }
        return prisma.reportAppeals.findUnique({
            where: { id_appeal: appealId },
            select: APPEAL_SELECT
        });
    }

    /**
     * Finds the account that authored the reported post or comment, if it still exists.
     *
     * @param {object} tx - Prisma transaction client.
     * @param {{ content_type: string, id_reported_content: string }} report - Report row.
     * @returns {Promise<string|null>} Author identifier or null when there is no author to notify.
     */
    async function findContentOwnerId(tx, report) {
        if (report.content_type === "COMMENT") {
            const comment = await tx.comment.findUnique({
                where: { id_comment: report.id_reported_content },
                select: { id_user: true }
            });
            return comment?.id_user ?? null;
        }
        if (report.content_type !== "POST") {
            return null;
        }
        const post = await tx.post.findUnique({
            where: { id_post: report.id_reported_content },
            select: { id_user: true }
        });
        if (post) {
            return post.id_user;
        }
        const lfgPost = await tx.lfgPost.findUnique({
            where: { id_lfg: report.id_reported_content },
            select: { id_user: true }
        });
        return lfgPost?.id_user ?? null;
    }

    /**
     * Schedules the removal of a post or comment after notifying its author. Content with no
     * author (accounts) is removed immediately, as before.
     *
     * @param {object} tx - Prisma transaction client.
     * @param {{
     *   id_report: string,
     *   content_type: string,
     *   id_reported_content: string,
     *   removal_scheduled_at: Date|null
     * }} report - Report row being attended.
     * @returns {Promise<Date|null>} Scheduled removal date, or null when removed immediately.
     */
    async function scheduleContentRemoval(tx, report) {
        const ownerId = await findContentOwnerId(tx, report);
        if (!ownerId) {
            await removeReportedContent(tx, report);
            return null;
        }
        if (!report.removal_scheduled_at) {
            await tx.userNotifications.create({
                data: {
                    id_notification: crypto.randomUUID(),
                    id_user: ownerId,
                    id_report: report.id_report,
                    type: "REMOVAL_SCHEDULED"
                }
            });
        }
        return new Date(Date.now() + REMOVAL_GRACE_PERIOD_HOURS * MILLISECONDS_PER_HOUR);
    }

    /**
     * Schedules the removal of reported content, notifies its author, and marks the report as ATTENDED.
     * The author can appeal within the grace period; the removal runs lazily once it ends.
     *
     * @param {{
     *   reportId: string,
     *   reviewComment?: string,
     *   reviewerId?: string
     * }} params - Content removal payload.
     * @returns {Promise<object|null>} Updated report row or null if the report does not exist.
     */
    async function removeReportedContentAndAttend({ reportId, reviewComment, reviewerId }) {
        const resolvedReviewerId = reviewerId || DEMO_USER_ID;
        const resolvedReviewComment = typeof reviewComment === "string" ? reviewComment.trim() : "";

        return prisma.$transaction(async (tx) => {
            const report = await tx.report.findUnique({
                where: { id_report: reportId },
                select: {
                    id_report: true,
                    content_type: true,
                    id_reported_content: true,
                    review_comment: true,
                    removal_scheduled_at: true
                }
            });
            if (!report) {
                return null;
            }

            const removalScheduledAt = await scheduleContentRemoval(tx, report);

            return tx.report.update({
                where: { id_report: reportId },
                data: {
                    status: "ATTENDED",
                    id_reviewed_by: resolvedReviewerId,
                    reviewed_at: new Date(),
                    review_comment: resolvedReviewComment || (report.review_comment ?? DEFAULT_REMOVAL_COMMENT),
                    removal_scheduled_at: removalScheduledAt ?? undefined
                },
                select: UPDATED_REPORT_SELECT
            });
        });
    }

    /**
     * Computes moderation workload and action counters for the moderation dashboard.
     *
     * @returns {Promise<{
     *   pending: number,
     *   inReview: number,
     *   attended: number,
     *   closed: number,
     *   scheduledRemovals: number,
     *   pendingAppeals: number
     * }>} Summary counts.
     */
    async function getModerationSummary() {
        const [grouped, scheduledRemovals, pendingAppeals] = await Promise.all([
            prisma.report.groupBy({
                by: ["status"],
                _count: { id_report: true }
            }),
            prisma.report.count({
                where: { removal_scheduled_at: { not: null } }
            }),
            prisma.reportAppeals.count({
                where: { status: "PENDING" }
            })
        ]);

        const counts = {
            pending: 0,
            inReview: 0,
            attended: 0,
            closed: 0,
            scheduledRemovals,
            pendingAppeals
        };

        for (const row of grouped) {
            const total = row._count?.id_report ?? 0;
            if (row.status === "PENDING") counts.pending = total;
            else if (row.status === "IN_REVIEW") counts.inReview = total;
            else if (row.status === "ATTENDED") counts.attended = total;
            else if (row.status === "CLOSED") counts.closed = total;
        }

        return counts;
    }

    /**
     * Cancels a scheduled removal or restores previously removed content and closes the report.
     *
     * @param {{
     *   reportId: string,
     *   reviewComment?: string,
     *   reviewerId?: string
     * }} params - Restore payload.
     * @returns {Promise<object|null>} Updated report row or null if missing.
     */
    async function restoreReportedContentAndClose({ reportId, reviewComment, reviewerId }) {
        const resolvedReviewerId = reviewerId || DEMO_USER_ID;
        const resolvedReviewComment = typeof reviewComment === "string" ? reviewComment.trim() : "";

        return prisma.$transaction(async (tx) => {
            const report = await tx.report.findUnique({
                where: { id_report: reportId },
                select: {
                    id_report: true,
                    content_type: true,
                    id_reported_content: true,
                    review_comment: true
                }
            });
            if (!report) {
                return null;
            }

            if (report.content_type === "POST") {
                await tx.post.updateMany({
                    where: { id_post: report.id_reported_content },
                    data: { status: "ACTIVE" }
                });
                await tx.lfgPost.updateMany({
                    where: { id_lfg: report.id_reported_content },
                    data: { status: "OPEN" }
                });
            } else if (report.content_type === "COMMENT") {
                await tx.comment.updateMany({
                    where: { id_comment: report.id_reported_content },
                    data: { status: "ACTIVE" }
                });
            }

            return tx.report.update({
                where: { id_report: reportId },
                data: {
                    status: "CLOSED",
                    removal_scheduled_at: null,
                    id_reviewed_by: resolvedReviewerId,
                    reviewed_at: new Date(),
                    review_comment: resolvedReviewComment || (report.review_comment ?? null)
                },
                select: UPDATED_REPORT_SELECT
            });
        });
    }

    /**
     * Lists non-deleted users for moderation role management and temporary sanctions.
     *
     * @param {{ query?: string, limit?: number }} [params] - Search filter and limit.
     * @returns {Promise<Array<object>>} User summaries with role and suspension status.
     */
    async function listModerationUsers({ query = "", limit = 30 } = {}) {
        const trimmed = typeof query === "string" ? query.trim() : "";
        const where = {
            account_status: { in: ["ACTIVE", "SUSPENDED"] }
        };
        if (trimmed) {
            where.OR = [
                { username: { contains: trimmed, mode: "insensitive" } },
                { display_name: { contains: trimmed, mode: "insensitive" } }
            ];
        }

        return prisma.user.findMany({
            where,
            orderBy: [
                { role: "desc" },
                { username: "asc" }
            ],
            take: limit,
            select: {
                id_user: true,
                username: true,
                display_name: true,
                profile_photo_url: true,
                role: true,
                account_status: true,
                suspended_until: true
            }
        });
    }

    /**
     * Updates a user's persisted platform role (USER, MODERATOR, ADMIN).
     *
     * @param {{ targetUserId: string, nextRole: string, actorId: string, actorRole?: string }} params
     * @returns {Promise<{ user: object }|{ error: string }|null>}
     */
    async function updateUserRole({ targetUserId, nextRole, actorId, actorRole }) {
        if (targetUserId === actorId && nextRole === "USER") {
            return { error: "CANNOT_DEMOTE_SELF" };
        }

        const existing = await prisma.user.findFirst({
            where: {
                id_user: targetUserId,
                account_status: { in: ["ACTIVE", "SUSPENDED"] }
            },
            select: { id_user: true, role: true }
        });
        if (!existing) {
            return null;
        }
        if ((existing.role === "ADMIN" || nextRole === "ADMIN") && actorRole && actorRole !== "ADMIN") {
            return { error: "ADMIN_REQUIRED" };
        }

        const updated = await prisma.user.update({
            where: { id_user: targetUserId },
            data: {
                role: nextRole,
                updated_at: new Date()
            },
            select: {
                id_user: true,
                username: true,
                display_name: true,
                profile_photo_url: true,
                role: true,
                account_status: true,
                suspended_until: true
            }
        });
        return { user: updated };
    }

    /**
     * Temporarily suspends a user account for N days and invalidates active sessions (DEF-MOD-02).
     *
     * @param {{
     *   targetUserId: string,
     *   durationDays: number,
     *   reportId?: string,
     *   reviewerId: string,
     *   reviewComment?: string
     * }} params - Temporary suspension payload.
     * @returns {Promise<{ user: object }|{ error: string }|null>}
     */
    async function suspendUser({ targetUserId, durationDays, reportId, reviewerId, reviewComment }) {
        if (targetUserId === reviewerId) {
            return { error: "CANNOT_SUSPEND_SELF" };
        }

        const existing = await prisma.user.findFirst({
            where: {
                id_user: targetUserId,
                account_status: { in: ["ACTIVE", "SUSPENDED"] }
            },
            select: { id_user: true }
        });
        if (!existing) {
            return null;
        }

        const suspendedUntil = new Date(Date.now() + durationDays * 24 * MILLISECONDS_PER_HOUR);
        const resolvedReviewComment = typeof reviewComment === "string" ? reviewComment.trim() : "";

        const user = await prisma.$transaction(async (tx) => {
            const updatedUser = await tx.user.update({
                where: { id_user: targetUserId },
                data: {
                    account_status: "SUSPENDED",
                    suspended_until: suspendedUntil,
                    updated_at: new Date()
                },
                select: {
                    id_user: true,
                    username: true,
                    display_name: true,
                    profile_photo_url: true,
                    role: true,
                    account_status: true,
                    suspended_until: true
                }
            });

            await tx.activeSessions.deleteMany({
                where: { id_user: targetUserId }
            });

            if (reportId) {
                await tx.report.updateMany({
                    where: { id_report: reportId },
                    data: {
                        status: "ATTENDED",
                        id_reviewed_by: reviewerId,
                        reviewed_at: new Date(),
                        review_comment: resolvedReviewComment || `Suspended for ${durationDays} days`
                    }
                });
            }

            return updatedUser;
        });

        return { user };
    }

    /**
     * Lifts a temporary suspension on a user account.
     *
     * @param {{ targetUserId: string }} params - Target user identifier.
     * @returns {Promise<{ user: object }|null>}
     */
    async function unsuspendUser({ targetUserId }) {
        const existing = await prisma.user.findFirst({
            where: {
                id_user: targetUserId,
                account_status: "SUSPENDED"
            },
            select: { id_user: true }
        });
        if (!existing) {
            return null;
        }

        const user = await prisma.user.update({
            where: { id_user: targetUserId },
            data: {
                account_status: "ACTIVE",
                suspended_until: null,
                updated_at: new Date()
            },
            select: {
                id_user: true,
                username: true,
                display_name: true,
                profile_photo_url: true,
                role: true,
                account_status: true,
                suspended_until: true
            }
        });
        return { user };
    }

    return {
        createReport,
        findReports,
        findPriorityReports,
        getModerationSummary,
        updateReportStatus,
        removeReportedContentAndAttend,
        restoreReportedContentAndClose,
        findReceivedReports,
        findReceivedReport,
        createReportAppeal,
        findModerationAppeals,
        reviewReportAppeal,
        listModerationUsers,
        updateUserRole,
        suspendUser,
        unsuspendUser
    };
}

module.exports = {
    DEMO_USER_ID,
    applyReviewCensorship,
    createReportRepository
};
