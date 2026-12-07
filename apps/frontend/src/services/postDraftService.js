const POST_DRAFT_STORAGE_KEY = "letsPlay.postDraft";

/**
 * Reads the stored post draft text from localStorage.
 *
 * @returns {Promise<string|null>} Saved draft text, or null when missing or unavailable.
 */
export async function loadPostDraft() {
    try {
        const storedDraft = window.localStorage.getItem(POST_DRAFT_STORAGE_KEY);
        return typeof storedDraft === "string" ? storedDraft : null;
    } catch {
        return null;
    }
}

/**
 * Persists the post draft text in localStorage. Images are never stored.
 *
 * @param {string} text - Draft text written by the user.
 * @returns {Promise<boolean>} True when the draft was saved.
 */
export async function savePostDraft(text) {
    try {
        window.localStorage.setItem(POST_DRAFT_STORAGE_KEY, text);
        return true;
    } catch {
        return false;
    }
}

/**
 * Removes the stored post draft after a successful publication.
 *
 * @returns {Promise<boolean>} True when the draft was removed or absent.
 */
export async function clearPostDraft() {
    try {
        window.localStorage.removeItem(POST_DRAFT_STORAGE_KEY);
        return true;
    } catch {
        return false;
    }
}
