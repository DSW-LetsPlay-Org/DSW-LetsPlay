const crypto = require("node:crypto");
const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { createApp } = require("../src/app");
const { INAPPROPRIATE_CONTENT_ERROR_KEY } = require("../src/moderation/contentModerator");

const ALLOWED_ORIGIN = "http://localhost:5173";
const FOREIGN_ORIGIN = "https://evil.example";
const VALID_PASSWORD = "gamer-password-2026";
const NEW_PASSWORD = "updated-password-2026";
const LOGIN_LIMIT_ATTEMPTS = 10;
const BCRYPT_MAX_BYTES = 72;

function pairKey(firstId, secondId) {
    return `${firstId}:${secondId}`;
}

function createStatefulSocialStore() {
    const accounts = [];
    const sessions = new Map();
    const follows = new Set();
    const followRequests = new Map();
    const blocks = new Map();

    const findAccountById = (userId) => accounts.find((acc) => acc.id_user === userId) || null;

    const isBlockedEitherWay = (firstId, secondId) => (
        blocks.has(pairKey(firstId, secondId)) || blocks.has(pairKey(secondId, firstId))
    );

    const toPublicUser = (account) => ({
        id_user: account.id_user,
        username: account.username,
        display_name: account.display_name,
        description: account.description,
        profile_photo_url: account.profile_photo_url,
        is_private: account.is_private
    });

    const authRepository = {
        async findAccountByLogin(identifier) {
            const normalized = identifier.toLowerCase();
            return accounts.find((acc) => (
                acc.username.toLowerCase() === normalized
                || acc.email.toLowerCase() === normalized
            )) || null;
        },
        async findConflictingAccount(username, email) {
            const lowerUser = username.toLowerCase();
            const lowerEmail = email.toLowerCase();
            return accounts.find((acc) => (
                acc.username.toLowerCase() === lowerUser
                || acc.email.toLowerCase() === lowerEmail
            )) || null;
        },
        async createAccountWithSession(account, session) {
            const row = {
                id_user: crypto.randomUUID(),
                username: account.username,
                email: account.email,
                birth_date: account.birthDate,
                gender: account.gender,
                password_hash: account.passwordHash,
                account_status: "ACTIVE",
                display_name: account.username,
                description: `Bio for ${account.username}`,
                profile_photo_url: "",
                is_private: false
            };
            accounts.push(row);
            sessions.set(session.tokenHash, { userId: row.id_user, expiresAt: session.expiresAt });
            return row;
        },
        async createSession(userId, session) {
            sessions.set(session.tokenHash, { userId, expiresAt: session.expiresAt });
        },
        async findActiveSessionUser(tokenHash) {
            const session = sessions.get(tokenHash);
            if (!session || session.expiresAt <= new Date()) {
                return null;
            }
            const account = findAccountById(session.userId);
            return account && account.account_status === "ACTIVE" ? account : null;
        },
        async deleteSession(tokenHash) {
            sessions.delete(tokenHash);
        },
        async updatePassword(userId, passwordHash) {
            const account = findAccountById(userId);
            if (account) {
                account.password_hash = passwordHash;
            }
        }
    };

    const followsRepository = {
        async findVisibleUser(userId, viewerId) {
            const account = findAccountById(userId);
            if (!account || account.account_status !== "ACTIVE") {
                return null;
            }
            if (isBlockedEitherWay(userId, viewerId)) {
                return null;
            }
            return toPublicUser(account);
        },
        async findFollowState(followerId, followedId) {
            return follows.has(pairKey(followerId, followedId));
        },
        async findConnectionState(followerId, followedId) {
            if (follows.has(pairKey(followerId, followedId))) {
                return "following";
            }
            return followRequests.has(pairKey(followerId, followedId)) ? "pending" : "none";
        },
        async findPrivacy(userId) {
            const account = findAccountById(userId);
            return account && account.account_status === "ACTIVE" ? account.is_private : null;
        },
        async updatePrivacy(userId, isPrivate) {
            const account = findAccountById(userId);
            if (!account || account.account_status !== "ACTIVE") {
                return null;
            }
            account.is_private = isPrivate;
            return account.is_private;
        },
        async addFollow(followerId, followedId) {
            const target = findAccountById(followedId);
            if (!target || target.account_status !== "ACTIVE") {
                return null;
            }
            if (followerId === followedId || isBlockedEitherWay(followerId, followedId)) {
                return null;
            }
            const key = pairKey(followerId, followedId);
            if (follows.has(key)) {
                return "following";
            }
            if (followRequests.has(key)) {
                return "pending";
            }
            if (target.is_private) {
                followRequests.set(key, new Date().toISOString());
                return "pending";
            }
            follows.add(key);
            return "following";
        },
        async removeFollow(followerId, followedId) {
            const key = pairKey(followerId, followedId);
            follows.delete(key);
            followRequests.delete(key);
            return true;
        },
        async listIncomingRequests(recipientId, limit, offset) {
            const items = [];
            for (const [key, requestedAt] of followRequests.entries()) {
                const [requesterId, targetId] = key.split(":");
                if (targetId !== recipientId || isBlockedEitherWay(requesterId, recipientId)) {
                    continue;
                }
                const requester = findAccountById(requesterId);
                if (requester && requester.account_status === "ACTIVE") {
                    items.push({
                        id_user: requester.id_user,
                        username: requester.username,
                        display_name: requester.display_name,
                        profile_photo_url: requester.profile_photo_url,
                        requested_at: requestedAt
                    });
                }
            }
            return items.slice(offset, offset + limit);
        },
        async countIncomingRequests(recipientId) {
            const list = await followsRepository.listIncomingRequests(recipientId, 100, 0);
            return list.length;
        },
        async resolveFollowRequest(recipientId, requesterId, action) {
            const key = pairKey(requesterId, recipientId);
            if (!followRequests.has(key)) {
                return false;
            }
            followRequests.delete(key);
            if (action === "accept") {
                if (isBlockedEitherWay(recipientId, requesterId)) {
                    return false;
                }
                follows.add(key);
            }
            return true;
        },
        async findFollowStates(viewerId, userIds) {
            return userIds.filter((id) => follows.has(pairKey(viewerId, id)));
        },
        async findPendingStates(viewerId, userIds) {
            return userIds.filter((id) => followRequests.has(pairKey(viewerId, id)));
        },
        async countFollows(userId, viewerId) {
            let followers = 0;
            let following = 0;
            for (const key of follows) {
                const [followerId, followedId] = key.split(":");
                if (followedId === userId && !isBlockedEitherWay(followerId, viewerId)) {
                    followers += 1;
                }
                if (followerId === userId && !isBlockedEitherWay(followedId, viewerId)) {
                    following += 1;
                }
            }
            return { followers, following };
        },
        async listFollowers(userId, viewerId, limit, offset) {
            const users = [];
            for (const key of follows) {
                const [followerId, followedId] = key.split(":");
                if (followedId === userId && !isBlockedEitherWay(followerId, viewerId)) {
                    const account = findAccountById(followerId);
                    if (account) {
                        users.push(toPublicUser(account));
                    }
                }
            }
            return users.slice(offset, offset + limit);
        },
        async listFollowing(userId, viewerId, limit, offset) {
            const users = [];
            for (const key of follows) {
                const [followerId, followedId] = key.split(":");
                if (followerId === userId && !isBlockedEitherWay(followedId, viewerId)) {
                    const account = findAccountById(followedId);
                    if (account) {
                        users.push(toPublicUser(account));
                    }
                }
            }
            return users.slice(offset, offset + limit);
        }
    };

    const blocksRepository = {
        async blockUser(blockerId, blockedId) {
            const target = findAccountById(blockedId);
            if (!target || target.account_status !== "ACTIVE" || blockerId === blockedId) {
                return null;
            }
            const forward = pairKey(blockerId, blockedId);
            const reverse = pairKey(blockedId, blockerId);
            const alreadyBlocked = blocks.has(forward);
            blocks.set(forward, new Date().toISOString());
            follows.delete(forward);
            follows.delete(reverse);
            followRequests.delete(forward);
            followRequests.delete(reverse);
            return !alreadyBlocked;
        },
        async unblockUser(blockerId, blockedId) {
            return blocks.delete(pairKey(blockerId, blockedId));
        },
        async listBlockedUsers(blockerId, limit, offset) {
            const items = [];
            for (const [key, blockedAt] of blocks.entries()) {
                const [actorId, targetId] = key.split(":");
                if (actorId !== blockerId) {
                    continue;
                }
                const target = findAccountById(targetId);
                if (target && target.account_status === "ACTIVE") {
                    items.push({
                        id_user: target.id_user,
                        username: target.username,
                        display_name: target.display_name,
                        profile_photo_url: target.profile_photo_url,
                        blocked_at: blockedAt
                    });
                }
            }
            return items.slice(offset, offset + limit);
        },
        async countBlockedUsers(blockerId) {
            const list = await blocksRepository.listBlockedUsers(blockerId, 100, 0);
            return list.length;
        },
        async hasBlocked(blockerId, blockedId) {
            return blocks.has(pairKey(blockerId, blockedId));
        }
    };

    return { authRepository, followsRepository, blocksRepository };
}

async function withSocialServer(callback) {
    const store = createStatefulSocialStore();
    const app = createApp({
        videogameRepository: {
            async findPublicVideogames() {
                return [];
            }
        },
        authRepository: store.authRepository,
        followsRepository: store.followsRepository,
        blocksRepository: store.blocksRepository
    });
    const server = await new Promise((resolve) => {
        const instance = app.listen(0, "127.0.0.1", () => resolve(instance));
    });
    const baseUrl = `http://127.0.0.1:${server.address().port}`;

    try {
        await callback(baseUrl);
    } finally {
        await new Promise((resolve, reject) => {
            server.close((err) => (err ? reject(err) : resolve()));
        });
    }
}

function requestJson(baseUrl, path, options = {}) {
    const { method = "GET", body, cookie, origin } = options;
    const headers = {};
    if (body !== undefined) {
        headers["Content-Type"] = "application/json";
    }
    if (cookie) {
        headers.Cookie = cookie;
    }
    if (origin) {
        headers.Origin = origin;
    }
    return fetch(`${baseUrl}${path}`, {
        method,
        headers,
        body: body !== undefined ? JSON.stringify(body) : undefined
    });
}

function extractCookie(response) {
    const rawHeader = response.headers.get("set-cookie") || "";
    return rawHeader.split(";")[0];
}

async function registerUser(baseUrl, overrides = {}) {
    const payload = {
        username: "alpha_one",
        email: "alpha@example.com",
        birthDate: "1998-04-12",
        gender: "NON_BINARY",
        password: VALID_PASSWORD,
        ...overrides
    };
    const response = await requestJson(baseUrl, "/api/auth/register", {
        method: "POST",
        body: payload,
        origin: ALLOWED_ORIGIN
    });
    const body = await response.json();
    return { response, body, cookie: extractCookie(response) };
}

describe("QA 1.5 Auth & Registration Flow", () => {
    it(
        "should validate duplicates, severe usernames, and >72B passwords when registering",
        async () => {
        await withSocialServer(async (baseUrl) => {
            const valid = await registerUser(baseUrl);
            const setCookie = valid.response.headers.get("set-cookie") || "";

            assert.equal(valid.response.status, 201);
            assert.match(setCookie, /letsplay_session=[^;]+/);
            assert.match(setCookie, /HttpOnly/i);
            assert.equal(valid.body.user.username, "alpha_one");
            assert.equal(valid.body.user.password_hash, undefined);

            const duplicate = await registerUser(baseUrl, {
                username: "ALPHA_ONE",
                email: "other@example.com"
            });
            assert.equal(duplicate.response.status, 409);
            assert.deepEqual(duplicate.body, { errorKey: "userExists" });

            const severeUsername = await registerUser(baseUrl, {
                username: "el_pendejo",
                email: "toxic@example.com"
            });
            assert.equal(severeUsername.response.status, 400);
            assert.deepEqual(severeUsername.body, {
                errorKey: INAPPROPRIATE_CONTENT_ERROR_KEY
            });

            const longPassword = await registerUser(baseUrl, {
                username: "long_pass",
                email: "long@example.com",
                password: "x".repeat(BCRYPT_MAX_BYTES + 1)
            });
            assert.equal(longPassword.response.status, 400);
            assert.deepEqual(longPassword.body, { errorKey: "invalidRegistration" });
        });
    });

    it(
        "should enforce login, temporary lockout, session check, and logout when authenticating",
        async () => {
        await withSocialServer(async (baseUrl) => {
            await registerUser(baseUrl, {
                username: "lock_user",
                email: "lock@example.com"
            });

            const loginRes = await requestJson(baseUrl, "/api/auth/login", {
                method: "POST",
                body: { identifier: "lock_user", password: VALID_PASSWORD },
                origin: ALLOWED_ORIGIN
            });
            const loginBody = await loginRes.json();
            const sessionCookie = extractCookie(loginRes);

            assert.equal(loginRes.status, 200);
            assert.equal(loginBody.user.username, "lock_user");
            assert.match(loginRes.headers.get("set-cookie") || "", /HttpOnly/i);

            const sessionRes = await requestJson(baseUrl, "/api/auth/session", {
                cookie: sessionCookie
            });
            assert.equal(sessionRes.status, 200);
            const sessionBody = await sessionRes.json();
            assert.equal(sessionBody.user.email, "lock@example.com");

            const logoutRes = await requestJson(baseUrl, "/api/auth/logout", {
                method: "POST",
                cookie: sessionCookie,
                origin: ALLOWED_ORIGIN
            });
            assert.equal(logoutRes.status, 204);
            assert.match(logoutRes.headers.get("set-cookie") || "", /Max-Age=0/);

            const afterLogoutRes = await requestJson(baseUrl, "/api/auth/session", {
                cookie: sessionCookie
            });
            assert.equal(afterLogoutRes.status, 401);

            for (let attempt = 0; attempt < LOGIN_LIMIT_ATTEMPTS; attempt += 1) {
                const wrongRes = await requestJson(baseUrl, "/api/auth/login", {
                    method: "POST",
                    body: { identifier: "lock@example.com", password: "wrong-password" },
                    origin: ALLOWED_ORIGIN
                });
                assert.equal(wrongRes.status, 401);
            }

            const blockedRes = await requestJson(baseUrl, "/api/auth/login", {
                method: "POST",
                body: { identifier: "lock@example.com", password: VALID_PASSWORD },
                origin: ALLOWED_ORIGIN
            });
            const blockedBody = await blockedRes.json();
            assert.equal(blockedRes.status, 429);
            assert.deepEqual(blockedBody, { errorKey: "tooManyAttempts" });
        });
    });

    it(
        "should validate password recovery and rotate credentials when resetting password",
        async () => {
        await withSocialServer(async (baseUrl) => {
            await registerUser(baseUrl, {
                username: "recover_me",
                email: "recover@example.com"
            });

            const missingRes = await requestJson(baseUrl, "/api/auth/recover-password", {
                method: "POST",
                body: {
                    email: "missing@example.com",
                    code: "123456",
                    newPassword: NEW_PASSWORD
                },
                origin: ALLOWED_ORIGIN
            });
            assert.equal(missingRes.status, 404);
            assert.deepEqual(await missingRes.json(), { errorKey: "userNotFound" });

            const shortRes = await requestJson(baseUrl, "/api/auth/recover-password", {
                method: "POST",
                body: {
                    email: "recover@example.com",
                    code: "123456",
                    newPassword: "short"
                },
                origin: ALLOWED_ORIGIN
            });
            assert.equal(shortRes.status, 400);
            assert.deepEqual(await shortRes.json(), { errorKey: "passwordTooShort" });

            const resetRes = await requestJson(baseUrl, "/api/auth/recover-password", {
                method: "POST",
                body: {
                    email: "recover@example.com",
                    code: "123456",
                    newPassword: NEW_PASSWORD
                },
                origin: ALLOWED_ORIGIN
            });
            assert.equal(resetRes.status, 200);
            assert.deepEqual(await resetRes.json(), { success: true });

            const oldPassLogin = await requestJson(baseUrl, "/api/auth/login", {
                method: "POST",
                body: { identifier: "recover@example.com", password: VALID_PASSWORD },
                origin: ALLOWED_ORIGIN
            });
            assert.equal(oldPassLogin.status, 401);

            const newPassLogin = await requestJson(baseUrl, "/api/auth/login", {
                method: "POST",
                body: { identifier: "recover@example.com", password: NEW_PASSWORD },
                origin: ALLOWED_ORIGIN
            });
            assert.equal(newPassLogin.status, 200);
        });
    });
});

describe("QA 1.5 Privacy, Follow Requests & Blocking Flow", () => {
    it(
        "should toggle privacy with session and origin checks when updating privacy",
        async () => {
        await withSocialServer(async (baseUrl) => {
            const user = await registerUser(baseUrl, {
                username: "priv_owner",
                email: "priv@example.com"
            });

            const unauthRes = await requestJson(baseUrl, "/api/me/privacy", {
                method: "PATCH",
                body: { isPrivate: true },
                origin: ALLOWED_ORIGIN
            });
            assert.equal(unauthRes.status, 401);

            const csrfRes = await requestJson(baseUrl, "/api/me/privacy", {
                method: "PATCH",
                body: { isPrivate: true },
                cookie: user.cookie,
                origin: FOREIGN_ORIGIN
            });
            assert.equal(csrfRes.status, 403);
            assert.deepEqual(await csrfRes.json(), { error: "Origin not allowed" });

            const initialRes = await requestJson(baseUrl, "/api/me/privacy", {
                cookie: user.cookie
            });
            assert.equal(initialRes.status, 200);
            assert.deepEqual(await initialRes.json(), { isPrivate: false });

            const enableRes = await requestJson(baseUrl, "/api/me/privacy", {
                method: "PATCH",
                body: { isPrivate: true },
                cookie: user.cookie,
                origin: ALLOWED_ORIGIN
            });
            assert.equal(enableRes.status, 200);
            assert.deepEqual(await enableRes.json(), { isPrivate: true });

            const disableRes = await requestJson(baseUrl, "/api/me/privacy", {
                method: "PATCH",
                body: { isPrivate: false },
                cookie: user.cookie,
                origin: ALLOWED_ORIGIN
            });
            assert.equal(disableRes.status, 200);
            assert.deepEqual(await disableRes.json(), { isPrivate: false });
        });
    });

    it(
        "should handle follow requests, decisions, and bidirectional blocks when managing privacy",
        async () => {
        await withSocialServer(async (baseUrl) => {
            const owner = await registerUser(baseUrl, {
                username: "owner_priv",
                email: "owner@example.com"
            });
            const acceptedRequester = await registerUser(baseUrl, {
                username: "friend_req",
                email: "friend@example.com"
            });
            const rejectedRequester = await registerUser(baseUrl, {
                username: "reject_req",
                email: "reject@example.com"
            });

            const ownerId = owner.body.user.id;
            const friendId = acceptedRequester.body.user.id;
            const rejectedId = rejectedRequester.body.user.id;

            const setPrivateRes = await requestJson(baseUrl, "/api/me/privacy", {
                method: "PATCH",
                body: { isPrivate: true },
                cookie: owner.cookie,
                origin: ALLOWED_ORIGIN
            });
            assert.equal(setPrivateRes.status, 200);

            const friendFollowRes = await requestJson(baseUrl, `/api/users/${ownerId}/follow`, {
                method: "PUT",
                cookie: acceptedRequester.cookie,
                origin: ALLOWED_ORIGIN
            });
            assert.equal(friendFollowRes.status, 200);
            assert.deepEqual(await friendFollowRes.json(), { connectionState: "pending" });

            const blockedConnectionsRes = await requestJson(
                baseUrl,
                `/api/users/${ownerId}/followers`,
                { cookie: acceptedRequester.cookie }
            );
            assert.equal(blockedConnectionsRes.status, 403);

            const rejectedFollowRes = await requestJson(baseUrl, `/api/users/${ownerId}/follow`, {
                method: "PUT",
                cookie: rejectedRequester.cookie,
                origin: ALLOWED_ORIGIN
            });
            assert.equal(rejectedFollowRes.status, 200);
            assert.deepEqual(await rejectedFollowRes.json(), { connectionState: "pending" });

            const incomingRes = await requestJson(baseUrl, "/api/users/me/follow-requests", {
                cookie: owner.cookie
            });
            const incomingBody = await incomingRes.json();
            assert.equal(incomingRes.status, 200);
            assert.equal(incomingBody.total, 2);

            const acceptRes = await requestJson(
                baseUrl,
                `/api/users/me/follow-requests/${friendId}`,
                {
                    method: "PATCH",
                    body: { action: "accept" },
                    cookie: owner.cookie,
                    origin: ALLOWED_ORIGIN
                }
            );
            assert.equal(acceptRes.status, 200);
            assert.deepEqual(await acceptRes.json(), { action: "accept", resolved: true });

            const profileAfterAccept = await requestJson(baseUrl, `/api/users/${ownerId}`, {
                cookie: acceptedRequester.cookie
            });
            const profileAfterAcceptBody = await profileAfterAccept.json();
            assert.equal(profileAfterAccept.status, 200);
            assert.equal(profileAfterAcceptBody.connectionState, "following");
            assert.equal(profileAfterAcceptBody.canViewConnections, true);

            const followersAfterAccept = await requestJson(
                baseUrl,
                `/api/users/${ownerId}/followers`,
                { cookie: acceptedRequester.cookie }
            );
            const followersBody = await followersAfterAccept.json();
            assert.equal(followersAfterAccept.status, 200);
            assert.equal(followersBody.users.length, 1);
            assert.equal(followersBody.users[0].id_user, friendId);

            const rejectRes = await requestJson(
                baseUrl,
                `/api/users/me/follow-requests/${rejectedId}`,
                {
                    method: "PATCH",
                    body: { action: "reject" },
                    cookie: owner.cookie,
                    origin: ALLOWED_ORIGIN
                }
            );
            assert.equal(rejectRes.status, 200);
            assert.deepEqual(await rejectRes.json(), { action: "reject", resolved: true });

            const remainingIncoming = await requestJson(baseUrl, "/api/users/me/follow-requests", {
                cookie: owner.cookie
            });
            assert.equal((await remainingIncoming.json()).total, 0);

            const rejectedProfileRes = await requestJson(baseUrl, `/api/users/${ownerId}`, {
                cookie: rejectedRequester.cookie
            });
            assert.equal((await rejectedProfileRes.json()).connectionState, "none");

            const ownerFollowFriend = await requestJson(baseUrl, `/api/users/${friendId}/follow`, {
                method: "PUT",
                cookie: owner.cookie,
                origin: ALLOWED_ORIGIN
            });
            assert.equal(ownerFollowFriend.status, 200);
            assert.deepEqual(await ownerFollowFriend.json(), { connectionState: "following" });

            const blockRes = await requestJson(baseUrl, `/api/users/${friendId}/block`, {
                method: "PUT",
                cookie: owner.cookie,
                origin: ALLOWED_ORIGIN
            });
            assert.equal(blockRes.status, 200);
            assert.deepEqual(await blockRes.json(), { isBlocked: true });

            const hiddenFromFriend = await requestJson(baseUrl, `/api/users/${ownerId}`, {
                cookie: acceptedRequester.cookie
            });
            assert.equal(hiddenFromFriend.status, 404);

            const blocksList = await requestJson(baseUrl, "/api/me/blocks", {
                cookie: owner.cookie
            });
            const blocksListBody = await blocksList.json();
            assert.equal(blocksList.status, 200);
            assert.equal(blocksListBody.total, 1);
            assert.equal(blocksListBody.users[0].id_user, friendId);

            const unblockRes = await requestJson(baseUrl, `/api/me/blocks/${friendId}`, {
                method: "DELETE",
                cookie: owner.cookie,
                origin: ALLOWED_ORIGIN
            });
            assert.equal(unblockRes.status, 200);
            assert.deepEqual(await unblockRes.json(), { isBlocked: false });

            const friendStateAfterUnblock = await requestJson(baseUrl, `/api/users/${ownerId}`, {
                cookie: acceptedRequester.cookie
            });
            const friendAfterUnblockBody = await friendStateAfterUnblock.json();
            assert.equal(friendStateAfterUnblock.status, 200);
            assert.equal(friendAfterUnblockBody.connectionState, "none");
            assert.equal(friendAfterUnblockBody.isFollowedBy, false);
            assert.equal(friendAfterUnblockBody.canViewConnections, false);

            const ownerStateAfterUnblock = await requestJson(baseUrl, `/api/users/${friendId}`, {
                cookie: owner.cookie
            });
            const ownerAfterUnblockBody = await ownerStateAfterUnblock.json();
            assert.equal(ownerStateAfterUnblock.status, 200);
            assert.equal(ownerAfterUnblockBody.connectionState, "none");
        });
    });
});
