import { apiFetch } from "./apiConfig.js";

/**
 * Fetches deterministic user and videogame recommendations for the signed-in user.
 *
 * @param {Object} [options] - Fetch options.
 * @param {AbortSignal} [options.signal] - Signal to cancel the request.
 * @returns {Promise<{ videogames: Array, users: Array }>} Recommendations payload.
 */
export async function fetchRecommendations(options = {}) {
    const response = await apiFetch("/api/recommendations", {
        signal: options.signal,
    });

    if (!response.ok) {
        const error = new Error(`Failed to fetch recommendations (${response.status})`);
        error.status = response.status;
        throw error;
    }

    const data = await response.json();
    return {
        videogames: Array.isArray(data.videogames) ? data.videogames : [],
        users: Array.isArray(data.users) ? data.users : [],
    };
}
