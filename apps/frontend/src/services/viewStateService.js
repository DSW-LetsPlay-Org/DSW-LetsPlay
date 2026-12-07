const VIEW_STATE_STORAGE_KEY = "letsPlay.viewState";

/**
 * Reads the navigation snapshot saved for the current browser tab.
 *
 * @returns {Object|null} The stored snapshot, or null when it is missing or malformed.
 */
export function loadViewState() {
    try {
        const rawValue = window.sessionStorage.getItem(VIEW_STATE_STORAGE_KEY);
        if (!rawValue) {
            return null;
        }
        const parsed = JSON.parse(rawValue);
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
            return null;
        }
        return parsed;
    } catch {
        return null;
    }
}

/**
 * Saves the navigation snapshot for the current browser tab.
 *
 * @param {Object} viewState - Active view and navigation ids to persist.
 * @returns {boolean} True when the snapshot was stored.
 */
export function saveViewState(viewState) {
    try {
        window.sessionStorage.setItem(VIEW_STATE_STORAGE_KEY, JSON.stringify(viewState));
        return true;
    } catch {
        return false;
    }
}

/**
 * Removes the navigation snapshot of the current browser tab.
 *
 * @returns {boolean} True when the snapshot was removed.
 */
export function clearViewState() {
    try {
        window.sessionStorage.removeItem(VIEW_STATE_STORAGE_KEY);
        return true;
    } catch {
        return false;
    }
}
