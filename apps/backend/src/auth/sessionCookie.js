const SESSION_COOKIE_NAME = "letsplay_session";
const SECONDS_PER_MS = 1000;
const DEFAULT_SAME_SITE = "Lax";
const SAME_SITE_VALUES = {
    lax: "Lax",
    strict: "Strict",
    none: "None"
};

/**
 * Normalizes a SameSite cookie attribute value to its canonical casing.
 *
 * @param {string|undefined} sameSite - Raw SameSite configuration value.
 * @returns {"Lax"|"Strict"|"None"} Canonical SameSite attribute value.
 */
function normalizeSameSite(sameSite) {
    if (typeof sameSite !== "string") {
        return DEFAULT_SAME_SITE;
    }
    const normalized = sameSite.trim().toLowerCase();
    return Object.hasOwn(SAME_SITE_VALUES, normalized)
        ? SAME_SITE_VALUES[normalized]
        : DEFAULT_SAME_SITE;
}

/**
 * Reads the session token from the Cookie request header.
 *
 * @param {string|undefined} cookieHeader - Raw value of the Cookie header.
 * @returns {string|null} The session token, or null when the cookie is absent.
 */
function readSessionToken(cookieHeader) {
    if (typeof cookieHeader !== "string") {
        return null;
    }
    const prefix = `${SESSION_COOKIE_NAME}=`;
    const entry = cookieHeader
        .split(";")
        .map((part) => part.trim())
        .find((part) => part.startsWith(prefix));
    if (!entry) {
        return null;
    }
    const token = entry.slice(prefix.length);
    return token === "" ? null : token;
}

/**
 * Builds the Set-Cookie header value that stores the session in the browser.
 * The cookie is HttpOnly so scripts cannot read it. SameSite=None always enforces Secure.
 *
 * @param {string} token - Raw session token.
 * @param {number} maxAgeMs - Lifetime of the cookie in milliseconds.
 * @param {boolean} secure - Whether to mark the cookie as HTTPS-only.
 * @param {string} [sameSite="Lax"] - SameSite policy ("Lax", "Strict", or "None").
 * @returns {string} The Set-Cookie header value.
 */
function buildSessionCookie(token, maxAgeMs, secure, sameSite = DEFAULT_SAME_SITE) {
    const maxAgeSeconds = Math.floor(maxAgeMs / SECONDS_PER_MS);
    return serializeCookie(
        `${SESSION_COOKIE_NAME}=${token}; Max-Age=${maxAgeSeconds}`,
        secure,
        sameSite
    );
}

/**
 * Builds the Set-Cookie header value that removes the session cookie from the browser.
 *
 * @param {boolean} secure - Whether the original cookie was marked as HTTPS-only.
 * @param {string} [sameSite="Lax"] - SameSite policy used by the original cookie.
 * @returns {string} The Set-Cookie header value.
 */
function buildExpiredSessionCookie(secure, sameSite = DEFAULT_SAME_SITE) {
    return serializeCookie(`${SESSION_COOKIE_NAME}=; Max-Age=0`, secure, sameSite);
}

/**
 * Appends the attributes shared by every session cookie.
 *
 * @param {string} nameAndValue - Cookie name, value and lifetime attributes.
 * @param {boolean} secure - Whether to append the Secure attribute.
 * @param {string} [sameSite="Lax"] - SameSite policy ("Lax", "Strict", or "None").
 * @returns {string} The complete Set-Cookie header value.
 */
function serializeCookie(nameAndValue, secure, sameSite = DEFAULT_SAME_SITE) {
    const normalizedSameSite = normalizeSameSite(sameSite);
    // Browsers reject SameSite=None cookies unless the Secure attribute is also present.
    const shouldSetSecure = secure === true || normalizedSameSite === "None";
    const attributes = [
        nameAndValue,
        "Path=/",
        "HttpOnly",
        `SameSite=${normalizedSameSite}`
    ];
    if (shouldSetSecure) {
        attributes.push("Secure");
    }
    return attributes.join("; ");
}

module.exports = {
    SESSION_COOKIE_NAME,
    normalizeSameSite,
    readSessionToken,
    buildSessionCookie,
    buildExpiredSessionCookie
};
