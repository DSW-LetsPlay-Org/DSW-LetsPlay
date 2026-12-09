import { apiFetch } from "./apiConfig.js";

/**
 * Fetches social notifications and unread count for the signed-in user (RF-115, CU-37).
 *
 * @param {Object} [options] - Query and abort options.
 * @param {number} [options.limit] - Page size.
 * @param {number} [options.offset] - Page offset.
 * @param {AbortSignal} [options.signal] - Abort signal.
 * @returns {Promise<{ notifications: Array<Object>, unreadCount: number }>}
 */
export async function fetchNotifications(options = {}) {
    const params = new URLSearchParams();
    if (typeof options.limit === "number") {
        params.set("limit", String(options.limit));
    }
    if (typeof options.offset === "number") {
        params.set("offset", String(options.offset));
    }
    const qs = params.toString();
    const path = qs === "" ? "/api/notifications" : `/api/notifications?${qs}`;

    const response = await apiFetch(path, { signal: options.signal });
    if (!response.ok) {
        const error = new Error(`Failed to load notifications (${response.status})`);
        error.status = response.status;
        throw error;
    }
    return response.json();
}

/**
 * Marks a single notification as read (RF-116, CU-38).
 *
 * @param {string} notificationId - Notification UUID.
 * @returns {Promise<{ notification: Object }>}
 */
export async function markNotificationRead(notificationId) {
    const response = await apiFetch(
        `/api/notifications/${encodeURIComponent(notificationId)}/read`,
        { method: "PATCH" },
    );
    if (!response.ok) {
        const error = new Error(`Failed to mark notification read (${response.status})`);
        error.status = response.status;
        throw error;
    }
    return response.json();
}

/**
 * Marks all unread notifications for the signed-in user as read.
 *
 * @returns {Promise<{ updatedCount: number }>}
 */
export async function markAllNotificationsRead() {
    const response = await apiFetch("/api/notifications/read-all", {
        method: "PATCH",
    });
    if (!response.ok) {
        const error = new Error(`Failed to mark notifications read (${response.status})`);
        error.status = response.status;
        throw error;
    }
    return response.json();
}

/**
 * Toggles the signed-in user's reaction on a post.
 *
 * @param {string} postId - Post UUID.
 * @returns {Promise<{ reacted: boolean, reactionCount: number }>}
 */
export async function togglePostReaction(postId) {
    const response = await apiFetch(`/api/posts/${encodeURIComponent(postId)}/reactions`, {
        method: "POST",
    });
    if (!response.ok) {
        const error = new Error(`Failed to toggle reaction (${response.status})`);
        error.status = response.status;
        throw error;
    }
    return response.json();
}
