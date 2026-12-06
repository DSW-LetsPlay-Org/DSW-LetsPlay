/**
 * Parses the comma-separated MODERATOR_USERNAMES environment variable
 * into a lowercase Set of authorized usernames.
 *
 * @param {string|undefined} rawValue - Raw value from MODERATOR_USERNAMES.
 * @returns {Set<string>} Normalized set of authorized moderator usernames.
 */
function parseModeratorUsernames(rawValue) {
    if (typeof rawValue !== "string") {
        return new Set();
    }

    const usernames = rawValue
        .split(",")
        .map((entry) => entry.trim().toLowerCase())
        .filter((entry) => entry.length > 0);

    return new Set(usernames);
}

/**
 * Decides whether an authenticated account can moderate reports and content
 * based on the MODERATOR_USERNAMES environment variable.
 *
 * @param {{ username?: string }|null|undefined} user - Authenticated user object.
 * @returns {boolean} True when the account may moderate.
 */
function canModerate(user) {
    if (typeof user?.username !== "string") {
        return false;
    }

    const normalizedUsername = user.username.trim().toLowerCase();
    if (!normalizedUsername) {
        return false;
    }

    const allowedUsernames = parseModeratorUsernames(process.env.MODERATOR_USERNAMES);
    return allowedUsernames.has(normalizedUsername);
}

module.exports = {
    canModerate
};
