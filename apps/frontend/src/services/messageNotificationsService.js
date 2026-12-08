const MESSAGE_NOTIFICATIONS_STORAGE_KEY = "letsPlay.messageNotifications";

function isValidUserId(userId) {
    return typeof userId === "string" && userId.trim() !== "";
}

function readStoredPreferences() {
    const rawValue = window.localStorage.getItem(MESSAGE_NOTIFICATIONS_STORAGE_KEY);
    if (!rawValue) {
        return {};
    }
    const parsedValue = JSON.parse(rawValue);
    if (!parsedValue || typeof parsedValue !== "object" || Array.isArray(parsedValue)) {
        return {};
    }
    return parsedValue;
}

/**
 * Reads whether message notifications are enabled for an account.
 *
 * @param {string} userId - Uuid of the signed-in account.
 * @returns {Promise<boolean|null>} The stored preference, or null when it is missing or unavailable.
 * @example
 * const isEnabled = await loadMessageNotificationsPreference(currentUser.id);
 */
export async function loadMessageNotificationsPreference(userId) {
    if (!isValidUserId(userId)) {
        return null;
    }
    try {
        const storedValue = readStoredPreferences()[userId];
        return typeof storedValue === "boolean" ? storedValue : null;
    } catch (error) {
        console.error("messageNotificationsService.loadMessageNotificationsPreference", error);
        return null;
    }
}

/**
 * Persists whether message notifications are enabled for an account.
 *
 * @param {string} userId - Uuid of the signed-in account.
 * @param {boolean} isEnabled - The preference to store.
 * @returns {Promise<boolean>} True when the preference was saved.
 * @example
 * const wasSaved = await saveMessageNotificationsPreference(currentUser.id, false);
 */
export async function saveMessageNotificationsPreference(userId, isEnabled) {
    if (!isValidUserId(userId) || typeof isEnabled !== "boolean") {
        return false;
    }
    try {
        const nextPreferences = { ...readStoredPreferences(), [userId]: isEnabled };
        window.localStorage.setItem(
            MESSAGE_NOTIFICATIONS_STORAGE_KEY,
            JSON.stringify(nextPreferences)
        );
        return true;
    } catch (error) {
        console.error("messageNotificationsService.saveMessageNotificationsPreference", error);
        return false;
    }
}
