const ABSOLUTE_URL_PATTERN = /^(?:https?:\/\/|blob:|data:|\/\/)/i;
const WS_PROTOCOL_PATTERN = /^wss?:\/\//i;
const TRAILING_SLASHES_PATTERN = /\/+$/;

/**
 * Normalizes a configured base URL by trimming whitespace and removing trailing slashes.
 *
 * @param {string|undefined} rawUrl - Raw environment variable value.
 * @returns {string} Normalized base URL, or an empty string when unset.
 */
function normalizeBaseUrl(rawUrl) {
    if (typeof rawUrl !== "string") {
        return "";
    }
    return rawUrl.trim().replace(TRAILING_SLASHES_PATTERN, "");
}

/**
 * Ensures a relative API or WebSocket path starts with a single leading slash.
 *
 * @param {string} path - Relative path.
 * @returns {string} Path guaranteed to begin with "/".
 */
function normalizeRelativePath(path) {
    if (typeof path !== "string" || path === "") {
        return "/";
    }
    return path.startsWith("/") ? path : `/${path}`;
}

/**
 * Converts an HTTP(S) or WS(S) base URL into a WebSocket origin string.
 *
 * @param {string} rawUrl - Configured WebSocket or API base URL.
 * @returns {string} WebSocket base URL without trailing slashes, or empty string when unset.
 */
function toWebSocketBaseUrl(rawUrl) {
    const normalized = normalizeBaseUrl(rawUrl);
    if (normalized === "") {
        return "";
    }
    if (WS_PROTOCOL_PATTERN.test(normalized)) {
        return normalized;
    }
    try {
        const parsedUrl = new URL(normalized);
        const scheme = parsedUrl.protocol === "https:" ? "wss:" : "ws:";
        return `${scheme}//${parsedUrl.host}`;
    } catch {
        return normalized
            .replace(/^https:\/\//i, "wss://")
            .replace(/^http:\/\//i, "ws://");
    }
}

/**
 * Returns the normalized backend API base URL configured in VITE_API_URL.
 * Returns an empty string in local development so requests go through Vite's proxy.
 *
 * @returns {string} Normalized base URL without trailing slashes, or "".
 * @example
 * const baseUrl = getApiBaseUrl();
 */
export function getApiBaseUrl() {
    return normalizeBaseUrl(import.meta.env?.VITE_API_URL);
}

/**
 * Builds the full URL for a backend API endpoint.
 * When VITE_API_URL is unset, returns the relative path unchanged for Vite's dev proxy.
 *
 * @param {string} path - API path (for example, "/api/auth/session").
 * @returns {string} Relative or absolute API URL.
 * @example
 * const url = buildApiUrl("/api/feed");
 */
export function buildApiUrl(path) {
    if (typeof path === "string" && ABSOLUTE_URL_PATTERN.test(path.trim())) {
        return path.trim();
    }
    const normalizedPath = normalizeRelativePath(path);
    const baseUrl = getApiBaseUrl();
    if (baseUrl === "") {
        return normalizedPath;
    }
    return `${baseUrl}${normalizedPath}`;
}

/**
 * Resolves a media URL (such as "/uploads/posts/...") against VITE_API_URL.
 * Absolute URLs (http, https, blob, data) and empty or non-string values are preserved safely.
 *
 * @param {string|null|undefined} url - Raw media URL returned by the backend or browser.
 * @returns {string} Resolved URL ready for an image src attribute, or "" when empty/invalid.
 * @example
 * const src = resolveMediaUrl("/uploads/posts/example.png");
 */
export function resolveMediaUrl(url) {
    if (typeof url !== "string") {
        return "";
    }
    const trimmedUrl = url.trim();
    if (trimmedUrl === "" || ABSOLUTE_URL_PATTERN.test(trimmedUrl)) {
        return trimmedUrl;
    }
    const baseUrl = getApiBaseUrl();
    if (baseUrl === "") {
        return trimmedUrl;
    }
    return `${baseUrl}${normalizeRelativePath(trimmedUrl)}`;
}

/**
 * Builds the WebSocket URL for a backend channel path.
 * Uses VITE_WS_URL when defined, otherwise derives the WebSocket origin from VITE_API_URL,
 * and falls back to the current window location in local development.
 *
 * @param {string} path - WebSocket path (for example, "/ws/messages").
 * @returns {string} Absolute ws:// or wss:// URL.
 * @example
 * const wsUrl = buildWsUrl("/ws/messages");
 */
export function buildWsUrl(path) {
    const normalizedPath = normalizeRelativePath(path);
    const explicitWsBase = toWebSocketBaseUrl(import.meta.env?.VITE_WS_URL);
    if (explicitWsBase !== "") {
        return `${explicitWsBase}${normalizedPath}`;
    }

    const apiWsBase = toWebSocketBaseUrl(import.meta.env?.VITE_API_URL);
    if (apiWsBase !== "") {
        return `${apiWsBase}${normalizedPath}`;
    }

    const scheme = window.location.protocol === "https:" ? "wss:" : "ws:";
    return `${scheme}//${window.location.host}${normalizedPath}`;
}

/**
 * Executes a fetch request against the backend API with credentials included by default.
 *
 * @param {string} path - API path resolved with buildApiUrl.
 * @param {RequestInit} [options] - Optional fetch configuration; credentials defaults to "include".
 * @returns {Promise<Response>} Fetch response promise.
 * @example
 * const response = await apiFetch("/api/me/profile", { signal });
 */
export function apiFetch(path, options = {}) {
    return fetch(buildApiUrl(path), {
        ...options,
        credentials: options.credentials ?? "include",
    });
}
