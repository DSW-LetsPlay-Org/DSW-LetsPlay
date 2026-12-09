import { apiFetch } from "./apiConfig.js";

/**
 * Parses a failed response into an Error carrying HTTP status and optional errorKey.
 *
 * @param {Response} response - Fetch response object.
 * @param {string} fallbackMessage - Fallback error message.
 * @returns {Promise<Error>} Enriched Error instance.
 */
async function buildApiError(response, fallbackMessage) {
    let message = fallbackMessage;
    let errorKey = null;

    try {
        const payload = await response.json();
        if (typeof payload?.error === "string" && payload.error.trim() !== "") {
            message = payload.error;
        }
        if (typeof payload?.errorKey === "string" && payload.errorKey.trim() !== "") {
            errorKey = payload.errorKey;
        }
    } catch {
        // Non-JSON error body; keep fallback message.
    }

    const error = new Error(message);
    error.status = response.status;
    error.errorKey = errorKey;
    return error;
}

/**
 * Fetches basic activity and reputation statistics for a user profile.
 *
 * @param {string} userId - Target user UUID.
 * @param {Object} [options] - Optional fetch configuration.
 * @param {AbortSignal} [options.signal] - Signal to cancel the request.
 * @returns {Promise<{ isPrivateRestricted: boolean, stats: Object|null }>}
 */
export async function fetchUserStats(userId, options = {}) {
    const response = await apiFetch(`/api/users/${encodeURIComponent(userId)}/stats`, {
        signal: options.signal,
    });
    if (!response.ok) {
        throw await buildApiError(response, `Failed to load user stats (${response.status})`);
    }
    return response.json();
}

/**
 * Fetches rating summary and paginated reviews for a user profile.
 *
 * @param {string} userId - Target user UUID.
 * @param {Object} [options] - Pagination and abort options.
 * @param {number} [options.limit] - Page size.
 * @param {number} [options.offset] - Page offset.
 * @param {AbortSignal} [options.signal] - Signal to cancel the request.
 * @returns {Promise<{ isPrivateRestricted: boolean, summary: Object, reviews: Array, myReview: Object|null }>}
 */
export async function fetchUserReviews(userId, options = {}) {
    const params = new URLSearchParams();
    if (typeof options.limit === "number") {
        params.set("limit", String(options.limit));
    }
    if (typeof options.offset === "number") {
        params.set("offset", String(options.offset));
    }
    const qs = params.toString();
    const path = qs === ""
        ? `/api/users/${encodeURIComponent(userId)}/reviews`
        : `/api/users/${encodeURIComponent(userId)}/reviews?${qs}`;

    const response = await apiFetch(path, { signal: options.signal });
    if (!response.ok) {
        throw await buildApiError(response, `Failed to load user reviews (${response.status})`);
    }
    return response.json();
}

/**
 * Creates or updates the signed-in user's rating and optional review for another user.
 *
 * @param {string} userId - Reviewed user UUID.
 * @param {{ rating: number, comment: string }} payload - Rating (1-5) and optional review text.
 * @returns {Promise<{ review: Object, summary: Object }>}
 */
export async function saveUserReview(userId, payload) {
    const response = await apiFetch(`/api/users/${encodeURIComponent(userId)}/reviews`, {
        method: "PUT",
        headers: {
            "Content-Type": "application/json",
        },
        body: JSON.stringify({
            rating: payload.rating,
            comment: payload.comment,
        }),
    });
    if (!response.ok) {
        throw await buildApiError(response, `Failed to save user review (${response.status})`);
    }
    return response.json();
}

/**
 * Deletes the signed-in user's review for another user.
 *
 * @param {string} userId - Reviewed user UUID.
 * @returns {Promise<{ deleted: boolean, summary: Object }>}
 */
export async function deleteUserReview(userId) {
    const response = await apiFetch(`/api/users/${encodeURIComponent(userId)}/reviews`, {
        method: "DELETE",
    });
    if (!response.ok) {
        throw await buildApiError(response, `Failed to delete user review (${response.status})`);
    }
    return response.json();
}
