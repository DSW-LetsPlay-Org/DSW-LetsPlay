// Limits aligned with RF-88/RF-89: every user keeps between 1 and 5 games.
export const MIN_VIDEOGAME_SELECTIONS = 1;
export const MAX_VIDEOGAME_SELECTIONS = 5;
export const MAX_VISIBLE_NAME_LENGTH = 100;
export const MAX_BIO_LENGTH = 500;

/**
 * Builds an empty profile draft.
 *
 * @returns {Object} A profile with empty fields and no selected videogames.
 */
export function createEmptyProfile() {
    return {
        visibleName: "",
        bio: "",
        avatarUrl: "",
        videogames: [],
        selectedVideogames: [],
        isCompleted: false,
    };
}
