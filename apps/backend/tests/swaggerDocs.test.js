const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { createApp } = require("../src/app");

const EXPECTED_PATHS = [
    "/api/health",
    "/api/auth/register",
    "/api/auth/login",
    "/api/auth/session",
    "/api/auth/logout",
    "/api/auth/recover-password",
    "/api/me/profile",
    "/api/me/gamer-preferences",
    "/api/me/privacy",
    "/api/videogames",
    "/api/videogames/filters",
    "/api/videogames/{id}",
    "/api/videogames/{id}/communities",
    "/api/videogames/{id}/posts",
    "/api/videogames/posts/{postId}/comments",
    "/api/feed",
    "/api/posts",
    "/api/posts/user/{userId}",
    "/api/posts/{postId}",
    "/api/posts/{postId}/reactions",
    "/api/posts/{postId}/comments",
    "/api/communities",
    "/api/communities/{communityId}",
    "/api/communities/{communityId}/posts",
    "/api/communities/{communityId}/join",
    "/api/communities/{communityId}/requests",
    "/api/communities/{communityId}/requests/{requestId}",
    "/api/users/me/follow-requests",
    "/api/users/me/follow-requests/{requesterId}",
    "/api/users/follow-states",
    "/api/users/{userId}",
    "/api/users/{userId}/follow",
    "/api/users/{userId}/followers",
    "/api/users/{userId}/following",
    "/api/me/blocks",
    "/api/me/blocks/{userId}",
    "/api/users/{userId}/block",
    "/api/users/{userId}/block-state",
    "/api/users/{userId}/stats",
    "/api/users/{userId}/reviews",
    "/api/messages/conversations",
    "/api/messages/users/{userId}",
    "/api/messages",
    "/api/lfg/players",
    "/api/lfg/posts",
    "/api/recommendations",
    "/api/search",
    "/api/notifications",
    "/api/notifications/read-all",
    "/api/notifications/{notificationId}/read",
    "/api/uploads/limits",
    "/api/uploads/image",
    "/api/uploads/posts/{postId}/image",
    "/api/reports",
    "/api/reports/summary",
    "/api/reports/priority",
    "/api/reports/{id}",
    "/api/reports/{id}/remove-content",
    "/api/reports/{id}/restore-content",
    "/api/reports/received",
    "/api/reports/received/{id}",
    "/api/reports/received/{id}/appeals",
    "/api/reports/appeals",
    "/api/reports/appeals/{id}",
    "/api/reports/users/manage",
    "/api/reports/users/{userId}/role",
    "/api/reports/users/{userId}/suspend",
    "/api/reports/users/{userId}/unsuspend"
];

/**
 * Starts an ephemeral Express server with auth and blocks routers mounted to ensure
 * Swagger documentation endpoints remain publicly reachable.
 *
 * @param {(baseUrl: string) => Promise<void>} callback - Test assertions to run against the server.
 * @returns {Promise<void>} Resolves once the server closes.
 */
async function withServer(callback) {
    const app = createApp({
        videogameRepository: {},
        authRepository: {
            async findActiveSessionUser() {
                return null;
            }
        },
        blocksRepository: {}
    });
    const server = await new Promise((resolve) => {
        const instance = app.listen(0, "127.0.0.1", () => resolve(instance));
    });
    const baseUrl = `http://127.0.0.1:${server.address().port}`;

    try {
        await callback(baseUrl);
    } finally {
        await new Promise((resolve, reject) => {
            server.close((err) => (err ? reject(err) : resolve()));
        });
    }
}

/**
 * Collects every internal $ref string inside an OpenAPI document object.
 *
 * @param {unknown} node - Current value to traverse.
 * @param {Array<string>} refs - Accumulator for discovered $ref pointers.
 * @returns {Array<string>} All discovered $ref strings.
 */
function collectRefs(node, refs = []) {
    if (Array.isArray(node)) {
        node.forEach((item) => collectRefs(item, refs));
        return refs;
    }
    if (node && typeof node === "object") {
        Object.entries(node).forEach(([key, value]) => {
            if (key === "$ref" && typeof value === "string") {
                refs.push(value);
            } else {
                collectRefs(value, refs);
            }
        });
    }
    return refs;
}

describe("Swagger and OpenAPI endpoints", () => {
    it("should return OpenAPI 3.0.3 spec when requesting /api/openapi.json", async () => {
        await withServer(async (baseUrl) => {
            const response = await fetch(`${baseUrl}/api/openapi.json`);
            const spec = await response.json();

            assert.equal(response.status, 200);
            assert.match(response.headers.get("content-type") || "", /application\/json/i);
            assert.equal(spec.openapi, "3.0.3");
            assert.equal(spec.servers[0].url, "/");
            assert.deepEqual(spec.components.securitySchemes.cookieAuth, {
                type: "apiKey",
                in: "cookie",
                name: "letsplay_session",
                description: "HttpOnly session cookie set by login or registration."
            });

            EXPECTED_PATHS.forEach((routePath) => {
                assert.ok(
                    Object.hasOwn(spec.paths, routePath),
                    `Expected OpenAPI spec to document ${routePath}`
                );
            });

            const refs = collectRefs(spec);
            assert.ok(refs.length > 0);
            refs.forEach((ref) => {
                const segments = ref.replace(/^#\//, "").split("/");
                const target = segments.reduce(
                    (current, segment) => (current ? current[segment] : undefined),
                    spec
                );
                assert.ok(target, `Unresolved OpenAPI $ref: ${ref}`);
            });

            Object.entries(spec.paths).forEach(([routePath, pathItem]) => {
                const templateParams = [...routePath.matchAll(/\{([^}]+)\}/g)]
                    .map((match) => match[1]);
                Object.values(pathItem).forEach((operation) => {
                    const declaredPathParams = (operation.parameters || [])
                        .filter((param) => param.in === "path")
                        .map((param) => param.name);
                    templateParams.forEach((paramName) => {
                        assert.ok(
                            declaredPathParams.includes(paramName),
                            `Missing path param "${paramName}" in ${routePath}`
                        );
                    });
                });
            });
        });
    });

    it("should serve Swagger UI HTML when requesting /api/docs/", async () => {
        await withServer(async (baseUrl) => {
            const response = await fetch(`${baseUrl}/api/docs/`);
            const html = await response.text();

            assert.equal(response.status, 200);
            assert.match(response.headers.get("content-type") || "", /text\/html/i);
            assert.match(html, /id="swagger-ui"/);
            assert.match(html, /swagger-ui-init\.js/);
        });
    });

    it("should redirect /api/docs to /api/docs/ and serve Swagger UI", async () => {
        await withServer(async (baseUrl) => {
            const manualResponse = await fetch(`${baseUrl}/api/docs`, { redirect: "manual" });
            assert.equal(manualResponse.status, 301);
            assert.equal(manualResponse.headers.get("location"), "/api/docs/");

            const followedResponse = await fetch(`${baseUrl}/api/docs`);
            const html = await followedResponse.text();
            assert.equal(followedResponse.status, 200);
            assert.match(followedResponse.headers.get("content-type") || "", /text\/html/i);
            assert.match(html, /id="swagger-ui"/);
        });
    });

    it("should configure Swagger UI init script to load /api/openapi.json", async () => {
        await withServer(async (baseUrl) => {
            const response = await fetch(`${baseUrl}/api/docs/swagger-ui-init.js`);
            const script = await response.text();

            assert.equal(response.status, 200);
            assert.match(response.headers.get("content-type") || "", /javascript/i);
            assert.match(script, /\/api\/openapi\.json/);
        });
    });
});
