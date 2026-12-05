import { createEmptyProfile } from "../data/profileFormData.js";
import { uploadPostImage } from "./videogameService.js";

export const uploadProfileAvatar = uploadPostImage;

/**
 * Loads the signed-in user's profile from the backend API.
 *
 * @param {Object} [options] - Optional fetch options.
 * @param {AbortSignal} [options.signal] - Signal to cancel the request.
 * @returns {Promise<Object>} The stored profile from the server.
 */
export async function loadProfile(options = {}) {
    const response = await fetch("/api/me/profile", {
        credentials: "include",
        signal: options.signal,
    });

    if (!response.ok) {
        const error = new Error(`Failed to load profile (${response.status})`);
        error.status = response.status;
        throw error;
    }

    const data = await response.json();
    return data.profile ?? createEmptyProfile();
}

/**
 * Saves the signed-in user's profile to the backend API.
 *
 * @param {Object} profile - The profile draft to persist.
 * @returns {Promise<Object>} The persisted profile returned by the server.
 */
export async function saveProfile(profile) {
    const response = await fetch("/api/me/profile", {
        method: "PUT",
        credentials: "include",
        headers: {
            "Content-Type": "application/json",
        },
        body: JSON.stringify({
            visibleName: profile.visibleName,
            bio: profile.bio,
            avatarUrl: profile.avatarUrl,
            selectedVideogames: profile.selectedVideogames,
        }),
    });

    if (!response.ok) {
        let payload = null;
        try {
            payload = await response.json();
        } catch {
            // Non-JSON error body; fall back to status error.
        }
        const serverMessage = typeof payload?.error === "string" ? payload.error : "";
        const error = new Error(serverMessage || `Failed to save profile (${response.status})`);
        error.status = response.status;
        error.errorKey = typeof payload?.errorKey === "string" ? payload.errorKey : "";
        throw error;
    }

    const data = await response.json();
    return data.profile;
}

/**
 * Builds an empty profile merged with a stored one, so missing fields still render safely.
 *
 * @param {Object|null} storedProfile - The stored profile, or null.
 * @returns {Object} A complete profile draft.
 */
export function mergeStoredProfile(storedProfile) {
    if (!storedProfile) {
        return createEmptyProfile();
    }
    return { ...createEmptyProfile(), ...storedProfile };
}
