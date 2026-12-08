export const EMPTY_SEARCH_FILTERS = Object.freeze({
    genres: Object.freeze([]),
    platforms: Object.freeze([]),
    accountVisibility: "all",
    communityVisibility: "all"
});

export const VISIBILITY_OPTIONS = Object.freeze(["all", "public", "private"]);

/**
 * Reads the selected exact values of a filter group.
 *
 * @param {unknown} value - Candidate filter value.
 * @returns {Array<string>} Selected values.
 */
function readSelectedValues(value) {
    if (!Array.isArray(value)) {
        return [];
    }
    return value.filter((item) => typeof item === "string" && item !== "");
}

/**
 * Counts how many search filters differ from their default value.
 *
 * @param {Object|null|undefined} filters - Search filters.
 * @returns {number} Number of active filters.
 */
export function countActiveFilters(filters) {
    if (!filters || typeof filters !== "object") {
        return 0;
    }
    let count = readSelectedValues(filters.genres).length;
    count += readSelectedValues(filters.platforms).length;
    if (typeof filters.accountVisibility === "string"
        && filters.accountVisibility !== "all") {
        count += 1;
    }
    if (typeof filters.communityVisibility === "string"
        && filters.communityVisibility !== "all") {
        count += 1;
    }
    return count;
}

/**
 * Checks whether at least one search filter is active.
 *
 * @param {Object|null|undefined} filters - Search filters.
 * @returns {boolean} True when any filter differs from its default value.
 */
export function hasActiveFilters(filters) {
    return countActiveFilters(filters) > 0;
}

/**
 * Toggles one value inside a multi-select filter group.
 *
 * @param {unknown} selectedValues - Current selected values.
 * @param {string} value - Value to add or remove.
 * @returns {Array<string>} Next selection.
 */
export function toggleSelectedValue(selectedValues, value) {
    const values = readSelectedValues(selectedValues);
    if (values.includes(value)) {
        return values.filter((item) => item !== value);
    }
    return [...values, value];
}
