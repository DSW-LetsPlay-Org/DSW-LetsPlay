import { apiFetch } from "./apiConfig.js";

/**
 * Fetches active communities visible to the signed-in user.
 *
 * @param {Object} [options] - Fetch options.
 * @param {AbortSignal} [options.signal] - Signal to cancel the request.
 * @returns {Promise<Array<Object>>} List of communities with linked videogames.
 */
export async function fetchCommunities(options = {}) {
    const response = await apiFetch("/api/communities", { signal: options.signal });
    if (!response.ok) {
        const error = new Error(`Failed to load communities (${response.status})`);
        error.status = response.status;
        throw error;
    }
    const data = await response.json();
    return Array.isArray(data.communities) ? data.communities : [];
}

/**
 * Fetches community details by ID.
 *
 * @param {string} communityId - Community UUID.
 * @param {Object} [options] - Fetch options.
 * @param {AbortSignal} [options.signal] - Signal to cancel the request.
 * @returns {Promise<{ community: Object, isPrivateRestricted: boolean }>}
 */
export async function fetchCommunityById(communityId, options = {}) {
    const response = await apiFetch(`/api/communities/${encodeURIComponent(communityId)}`, {
        signal: options.signal,
    });
    if (!response.ok) {
        const error = new Error(`Failed to load community (${response.status})`);
        error.status = response.status;
        throw error;
    }
    return response.json();
}

/**
 * Fetches active posts inside a community.
 *
 * @param {string} communityId - Community UUID.
 * @param {Object} [options] - Pagination and abort options.
 * @param {number} [options.limit] - Page size.
 * @param {number} [options.offset] - Page offset.
 * @param {AbortSignal} [options.signal] - Signal to cancel the request.
 * @returns {Promise<{ isPrivateRestricted: boolean, posts: Array<Object> }>}
 */
export async function fetchCommunityPosts(communityId, options = {}) {
    const params = new URLSearchParams();
    if (typeof options.limit === "number") {
        params.set("limit", String(options.limit));
    }
    if (typeof options.offset === "number") {
        params.set("offset", String(options.offset));
    }
    const qs = params.toString();
    const path = qs === ""
        ? `/api/communities/${encodeURIComponent(communityId)}/posts`
        : `/api/communities/${encodeURIComponent(communityId)}/posts?${qs}`;

    const response = await apiFetch(path, { signal: options.signal });
    if (!response.ok) {
        const error = new Error(`Failed to load community posts (${response.status})`);
        error.status = response.status;
        throw error;
    }
    return response.json();
}

/**
 * Joins a public community.
 *
 * @param {string} communityId - Community UUID.
 * @returns {Promise<{ community: Object }>}
 */
export async function joinCommunity(communityId) {
    const response = await apiFetch(`/api/communities/${encodeURIComponent(communityId)}/join`, {
        method: "POST",
    });
    if (!response.ok) {
        const error = new Error(`Failed to join community (${response.status})`);
        error.status = response.status;
        throw error;
    }
    return response.json();
}

async function sendCommunityMutation(path, method, payload) {
    const response = await apiFetch(path, {
        method,
        headers: { "Content-Type": "application/json" },
        body: payload ? JSON.stringify(payload) : undefined,
    });
    if (!response.ok) {
        const body = await response.json().catch(() => null);
        const error = new Error(body?.error || `Community request failed (${response.status})`);
        error.status = response.status;
        if (body?.errorKey) {
            error.errorKey = body.errorKey;
        }
        throw error;
    }
    return response.json();
}

/**
 * Creates a new community with 1-5 linked videogames and optional rules (CU-08).
 *
 * @param {Object} payload - Community creation payload.
 * @returns {Promise<{ community: Object }>}
 */
export function createCommunity(payload) {
    return sendCommunityMutation("/api/communities", "POST", payload);
}

/**
 * Updates an existing community's metadata, visibility, rules, and videogames (CU-09).
 *
 * @param {string} communityId - Community UUID.
 * @param {Object} payload - Updated community payload.
 * @returns {Promise<{ community: Object }>}
 */
export function updateCommunity(communityId, payload) {
    return sendCommunityMutation(
        `/api/communities/${encodeURIComponent(communityId)}`,
        "PUT",
        payload,
    );
}

/**
 * Soft-deletes a community as its administrator (RF-52).
 *
 * @param {string} communityId - Community UUID.
 * @returns {Promise<{ deleted: boolean }>}
 */
export function deleteCommunity(communityId) {
    return sendCommunityMutation(
        `/api/communities/${encodeURIComponent(communityId)}`,
        "DELETE",
    );
}

/**
 * Submits a join request for a private community (CU-11).
 *
 * @param {string} communityId - Community UUID.
 * @param {string} [message] - Optional applicant message.
 * @returns {Promise<{ request: Object }>}
 */
export function requestJoinPrivateCommunity(communityId, message) {
    return sendCommunityMutation(
        `/api/communities/${encodeURIComponent(communityId)}/requests`,
        "POST",
        message ? { message } : {},
    );
}

/**
 * Cancels the signed-in user's pending join request for a private community.
 *
 * @param {string} communityId - Community UUID.
 * @returns {Promise<{ cancelled: boolean }>}
 */
export function cancelJoinPrivateCommunity(communityId) {
    return sendCommunityMutation(
        `/api/communities/${encodeURIComponent(communityId)}/requests`,
        "DELETE",
    );
}

/**
 * Lists pending join requests for a community administrator (CU-12).
 *
 * @param {string} communityId - Community UUID.
 * @param {Object} [options] - Fetch options.
 * @param {AbortSignal} [options.signal] - Abort signal.
 * @returns {Promise<Array<Object>>}
 */
export async function fetchCommunityJoinRequests(communityId, options = {}) {
    const response = await apiFetch(
        `/api/communities/${encodeURIComponent(communityId)}/requests`,
        { signal: options.signal },
    );
    if (!response.ok) {
        const error = new Error(`Failed to load join requests (${response.status})`);
        error.status = response.status;
        throw error;
    }
    const data = await response.json();
    return Array.isArray(data.requests) ? data.requests : [];
}

/**
 * Accepts or rejects a private community join request (CU-12).
 *
 * @param {string} communityId - Community UUID.
 * @param {string} requestId - Request UUID.
 * @param {"accept"|"reject"} action - Decision.
 * @returns {Promise<{ request: Object }>}
 */
export function resolveCommunityJoinRequest(communityId, requestId, action) {
    return sendCommunityMutation(
        `/api/communities/${encodeURIComponent(communityId)}/requests/${encodeURIComponent(requestId)}`,
        "PATCH",
        { action },
    );
}
