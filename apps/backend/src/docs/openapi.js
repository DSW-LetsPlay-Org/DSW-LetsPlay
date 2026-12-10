const { SESSION_COOKIE_NAME } = require("../auth/sessionCookie");

const OPENAPI_VERSION = "3.0.3";
const API_TITLE = "Let's Play API";
const API_VERSION = "1.0.0";
const COOKIE_SECURITY = [{ cookieAuth: [] }];

/**
 * Builds a reusable JSON media-type content map referencing a schema or inline definition.
 *
 * @param {object} schema - OpenAPI schema object or $ref.
 * @returns {object} OpenAPI content object for application/json.
 */
function jsonBody(schema) {
    return {
        "application/json": { schema }
    };
}

/**
 * Builds a required UUID path parameter specification.
 *
 * @param {string} name - Path parameter name matching the route template.
 * @param {string} description - Human-readable parameter description.
 * @returns {object} OpenAPI path parameter object.
 */
function uuidPathParam(name, description) {
    return {
        name,
        in: "path",
        required: true,
        description,
        schema: { type: "string", format: "uuid" }
    };
}

/**
 * Builds an optional query parameter specification.
 *
 * @param {string} name - Query parameter name.
 * @param {object} schema - OpenAPI schema object.
 * @param {string} description - Human-readable parameter description.
 * @param {boolean} [required=false] - Whether the query parameter is mandatory.
 * @returns {object} OpenAPI query parameter object.
 */
function queryParam(name, schema, description, required = false) {
    return {
        name,
        in: "query",
        required,
        description,
        schema
    };
}

/**
 * Builds standard limit/offset pagination query parameters.
 *
 * @param {number} defaultLimit - Default page size.
 * @param {number} maxLimit - Maximum allowed page size.
 * @returns {Array<object>} Limit and offset query parameter definitions.
 */
function paginationParams(defaultLimit, maxLimit) {
    return [
        queryParam(
            "limit",
            { type: "integer", minimum: 1, maximum: maxLimit, default: defaultLimit },
            `Maximum number of items to return (1-${maxLimit}).`
        ),
        queryParam(
            "offset",
            { type: "integer", minimum: 0, default: 0 },
            "Number of items to skip."
        )
    ];
}

/**
 * Builds an OpenAPI response entry backed by a JSON schema.
 *
 * @param {string} description - Response description.
 * @param {object} [schema] - Optional JSON schema for the response body.
 * @returns {object} OpenAPI response object.
 */
function jsonResponse(description, schema) {
    if (!schema) {
        return { description };
    }
    return {
        description,
        content: jsonBody(schema)
    };
}

/**
 * Builds a $ref pointer to a reusable component response.
 *
 * @param {string} name - Key inside components.responses.
 * @returns {{ $ref: string }} OpenAPI reference object.
 */
function responseRef(name) {
    return { $ref: `#/components/responses/${name}` };
}

/**
 * Builds a $ref pointer to a reusable component schema.
 *
 * @param {string} name - Key inside components.schemas.
 * @returns {{ $ref: string }} OpenAPI reference object.
 */
function schemaRef(name) {
    return { $ref: `#/components/schemas/${name}` };
}

/**
 * Builds an OpenAPI requestBody object with JSON content.
 *
 * @param {object} schema - OpenAPI schema object or $ref.
 * @param {boolean} [required=true] - Whether the body is mandatory.
 * @returns {object} OpenAPI requestBody object.
 */
function jsonRequestBody(schema, required = true) {
    return {
        required,
        content: jsonBody(schema)
    };
}

/**
 * Builds the raw binary image requestBody used by upload endpoints.
 *
 * @returns {object} OpenAPI requestBody for PNG, JPEG, WEBP, or GIF binary payloads.
 */
function binaryImageRequestBody() {
    const binarySchema = { type: "string", format: "binary" };
    return {
        required: true,
        description: "Raw image bytes validated by magic bytes (PNG, JPEG, WEBP, GIF).",
        content: {
            "image/png": { schema: binarySchema },
            "image/jpeg": { schema: binarySchema },
            "image/webp": { schema: binarySchema },
            "image/gif": { schema: binarySchema }
        }
    };
}

function buildTags() {
    return [
        { name: "Health", description: "Service liveness checks." },
        { name: "Auth", description: "Registration, login, session management, and recovery." },
        {
            name: "Profile & Preferences",
            description: "Signed-in account profile, gamer survey preferences, and privacy."
        },
        { name: "Videogames", description: "Official read-only videogame catalog and game posts." },
        { name: "Posts & Feed", description: "Home feed, posts, reactions, and post comments." },
        {
            name: "Communities",
            description: "Public and private communities, memberships, and join requests."
        },
        {
            name: "Social",
            description: "User profiles, follows, follow requests, blocks, stats, and reviews."
        },
        { name: "Messages", description: "Direct conversations and private messages." },
        {
            name: "LFG & Recommendations",
            description: "Looking-for-group matchmaking and personalized recommendations."
        },
        {
            name: "Search & Notifications",
            description: "Global filtered search and social activity notifications."
        },
        { name: "Uploads", description: "Image upload quotas and magic-byte validated uploads." },
        {
            name: "Reports & Moderation",
            description: "Content reporting, moderation queue, appeals, roles, and sanctions."
        }
    ];
}

function buildAuthAndProfileSchemas() {
    return {
        ErrorResponse: {
            type: "object",
            properties: {
                error: { type: "string" },
                errorKey: { type: "string" },
                code: { type: "string" }
            }
        },
        SessionUser: {
            type: "object",
            properties: {
                id: { type: "string", format: "uuid" },
                username: { type: "string" },
                email: { type: "string", format: "email" },
                birthDate: { type: "string", format: "date" },
                gender: { type: "string", enum: ["MALE", "FEMALE", "NON_BINARY", "OTHER"] },
                displayName: { type: "string" },
                avatarUrl: { type: "string" },
                role: { type: "string", enum: ["USER", "MODERATOR", "ADMIN"] }
            }
        },
        RegisterRequest: {
            type: "object",
            required: ["username", "email", "birthDate", "gender", "password"],
            properties: {
                username: { type: "string", maxLength: 12, pattern: "^[A-Za-z0-9_]+$" },
                email: { type: "string", format: "email", maxLength: 255 },
                birthDate: { type: "string", format: "date", example: "2000-05-15" },
                gender: { type: "string", enum: ["MALE", "FEMALE", "NON_BINARY", "OTHER"] },
                password: { type: "string", format: "password", minLength: 8 }
            }
        },
        LoginRequest: {
            type: "object",
            required: ["identifier", "password"],
            properties: {
                identifier: { type: "string", description: "Username or email address." },
                password: { type: "string", format: "password" }
            }
        },
        RecoverPasswordRequest: {
            type: "object",
            required: ["email", "code", "newPassword"],
            properties: {
                email: { type: "string", format: "email" },
                code: { type: "string" },
                newPassword: { type: "string", format: "password", minLength: 8 }
            }
        },
        ProfileUpdateRequest: {
            type: "object",
            required: ["visibleName", "selectedVideogames"],
            properties: {
                visibleName: { type: "string", minLength: 1, maxLength: 100 },
                bio: { type: "string", maxLength: 500 },
                avatarUrl: { type: "string", maxLength: 500 },
                selectedVideogames: {
                    type: "array",
                    minItems: 1,
                    maxItems: 5,
                    items: { type: "string", format: "uuid" }
                }
            }
        },
        GamerPreferences: {
            type: "object",
            required: ["genres", "platforms", "availability"],
            properties: {
                genres: {
                    type: "array",
                    minItems: 1,
                    maxItems: 5,
                    items: {
                        type: "string",
                        enum: [
                            "rpg", "shooter", "platformer", "strategy",
                            "fighting", "sports", "indie", "simulation"
                        ]
                    }
                },
                platforms: {
                    type: "array",
                    minItems: 1,
                    maxItems: 5,
                    items: {
                        type: "string",
                        enum: ["pc", "xbox", "playstation", "nintendoSwitch", "mobile", "vr"]
                    }
                },
                availability: {
                    type: "array",
                    minItems: 1,
                    items: {
                        type: "string",
                        enum: [
                            "weekdayMornings", "weekdayAfternoons", "weekdayNights",
                            "weekendMornings", "weekendAfternoons", "weekendNights", "anyTime"
                        ]
                    }
                }
            }
        },
        PrivacySetting: {
            type: "object",
            required: ["isPrivate"],
            properties: {
                isPrivate: { type: "boolean" }
            }
        }
    };
}

function buildContentSchemas() {
    return {
        VideogamePostRequest: {
            type: "object",
            properties: {
                content: { type: "string", maxLength: 2000, nullable: true },
                imageUrl: { type: "string", maxLength: 500, nullable: true },
                isSpoiler: { type: "boolean", default: false }
            }
        },
        CreatePostRequest: {
            type: "object",
            properties: {
                idPost: { type: "string", format: "uuid" },
                content: { type: "string", maxLength: 2000, nullable: true },
                imageUrls: {
                    type: "array",
                    maxItems: 3,
                    items: { type: "string" }
                },
                isSpoiler: { type: "boolean", default: false },
                videogameId: { type: "string", format: "uuid", nullable: true },
                communityId: { type: "string", format: "uuid", nullable: true }
            }
        },
        UpdatePostRequest: {
            type: "object",
            properties: {
                content: { type: "string", maxLength: 2000 },
                isSpoiler: { type: "boolean" },
                imageUrls: {
                    type: "array",
                    maxItems: 3,
                    items: { type: "string" }
                }
            }
        },
        CreateCommentRequest: {
            type: "object",
            required: ["content"],
            properties: {
                content: { type: "string", minLength: 1, maxLength: 500 },
                isSpoiler: { type: "boolean", default: false }
            }
        },
        CommunityPayload: {
            type: "object",
            required: ["name", "description", "type", "videogameIds"],
            properties: {
                name: { type: "string", minLength: 1, maxLength: 150 },
                description: { type: "string", minLength: 1, maxLength: 2000 },
                type: { type: "string", enum: ["PUBLIC", "PRIVATE"] },
                rules: { type: "string", maxLength: 2000, nullable: true },
                imageUrl: { type: "string", maxLength: 500, nullable: true },
                videogameIds: {
                    type: "array",
                    minItems: 1,
                    maxItems: 5,
                    items: { type: "string", format: "uuid" }
                }
            }
        },
        ResolveRequestPayload: {
            type: "object",
            required: ["action"],
            properties: {
                action: { type: "string", enum: ["accept", "reject"] },
                admin_comment: { type: "string", nullable: true }
            }
        },
        FollowRequestAction: {
            type: "object",
            required: ["action"],
            properties: {
                action: { type: "string", enum: ["accept", "reject"] }
            }
        },
        UserReviewRequest: {
            type: "object",
            required: ["rating"],
            properties: {
                rating: { type: "integer", minimum: 1, maximum: 5 },
                comment: { type: "string", maxLength: 500, nullable: true }
            }
        },
        SendMessageRequest: {
            type: "object",
            required: ["recipientId", "content"],
            properties: {
                recipientId: { type: "string", format: "uuid" },
                content: { type: "string", description: "Non-empty text up to 300 words." }
            }
        },
        CreateLfgPostRequest: {
            type: "object",
            required: [
                "videogameId",
                "platform",
                "spotsAvailable",
                "scheduledTime",
                "description"
            ],
            properties: {
                userId: { type: "string", format: "uuid", nullable: true },
                videogameId: { type: "string", format: "uuid" },
                platform: { type: "string", minLength: 1, maxLength: 50 },
                spotsAvailable: { type: "integer", minimum: 1, maximum: 16 },
                scheduledTime: {
                    type: "string",
                    example: "20:00-22:30",
                    description: "Time or time range in HH:MM or HH:MM-HH:MM format."
                },
                description: { type: "string", minLength: 10, maxLength: 500 },
                acceptsBeginners: { type: "boolean", default: true }
            }
        }
    };
}

function buildUploadAndModerationSchemas() {
    return {
        UploadLimitsResponse: {
            type: "object",
            properties: {
                maxFileBytes: { type: "integer" },
                maxStorageBytes: { type: "integer" },
                maxUploadsPerMinute: { type: "integer" },
                maxPostImages: { type: "integer" },
                allowedMimeTypes: { type: "array", items: { type: "string" } },
                usedStorageBytes: { type: "integer" },
                availableStorageBytes: { type: "integer" }
            }
        },
        UploadImageResponse: {
            type: "object",
            properties: {
                imageUrl: { type: "string", example: "/uploads/posts/example.png" }
            }
        },
        CreateReportRequest: {
            type: "object",
            required: ["contentType", "reportedContentId", "reason", "description"],
            properties: {
                contentType: {
                    type: "string",
                    enum: ["POST", "COMMENT", "USER", "COMMUNITY"]
                },
                reportedContentId: { type: "string", format: "uuid" },
                reason: {
                    type: "string",
                    enum: ["TOXICITY", "INAPPROPRIATE", "SPAM", "SPOILER", "PIRACY", "OTHER"]
                },
                description: { type: "string", minLength: 1 }
            }
        },
        UpdateReportStatusRequest: {
            type: "object",
            required: ["status"],
            properties: {
                status: { type: "string", enum: ["IN_REVIEW", "ATTENDED", "CLOSED"] },
                reviewComment: { type: "string", nullable: true },
                reviewerId: { type: "string", format: "uuid", nullable: true }
            }
        },
        ReviewMetadataRequest: {
            type: "object",
            properties: {
                reviewComment: { type: "string", nullable: true },
                reviewerId: { type: "string", format: "uuid", nullable: true }
            }
        },
        CreateAppealRequest: {
            type: "object",
            required: ["appealType", "message"],
            properties: {
                appealType: { type: "string", enum: ["UNJUST", "MISTAKE"] },
                message: { type: "string", minLength: 1, maxLength: 1000 }
            }
        },
        ReviewAppealRequest: {
            type: "object",
            required: ["status"],
            properties: {
                status: { type: "string", enum: ["ACCEPTED", "REJECTED"] },
                reviewComment: { type: "string", nullable: true }
            }
        },
        UpdateUserRoleRequest: {
            type: "object",
            required: ["role"],
            properties: {
                role: { type: "string", enum: ["USER", "MODERATOR", "ADMIN"] }
            }
        },
        SuspendUserRequest: {
            type: "object",
            required: ["durationDays"],
            properties: {
                durationDays: { type: "integer", minimum: 1, maximum: 365 },
                reportId: { type: "string", format: "uuid" },
                reviewComment: { type: "string" }
            }
        }
    };
}

function buildComponents() {
    const errorContent = jsonBody(schemaRef("ErrorResponse"));
    return {
        securitySchemes: {
            cookieAuth: {
                type: "apiKey",
                in: "cookie",
                name: SESSION_COOKIE_NAME,
                description: "HttpOnly session cookie set by login or registration."
            }
        },
        schemas: {
            ...buildAuthAndProfileSchemas(),
            ...buildContentSchemas(),
            ...buildUploadAndModerationSchemas()
        },
        responses: {
            BadRequest: {
                description: "Invalid input or validation error.",
                content: errorContent
            },
            Unauthorized: { description: "Authentication required.", content: errorContent },
            Forbidden: {
                description: "Insufficient permissions or blocked.",
                content: errorContent
            },
            NotFound: { description: "Requested resource not found.", content: errorContent },
            Conflict: { description: "Resource state conflict.", content: errorContent },
            TooManyRequests: { description: "Rate limit exceeded.", content: errorContent }
        }
    };
}

function buildHealthPaths() {
    return {
        "/api/health": {
            get: {
                tags: ["Health"],
                summary: "Check backend liveness",
                responses: {
                    200: jsonResponse("Service is healthy.", {
                        type: "object",
                        properties: { ok: { type: "boolean", example: true } }
                    })
                }
            }
        }
    };
}

function buildAuthPaths() {
    const userEnvelope = {
        type: "object",
        properties: { user: schemaRef("SessionUser") }
    };
    return {
        "/api/auth/register": {
            post: {
                tags: ["Auth"],
                summary: "Register a new account and start a session",
                requestBody: jsonRequestBody(schemaRef("RegisterRequest")),
                responses: {
                    201: jsonResponse("Account created and session cookie set.", userEnvelope),
                    400: responseRef("BadRequest"),
                    409: responseRef("Conflict")
                }
            }
        },
        "/api/auth/login": {
            post: {
                tags: ["Auth"],
                summary: "Authenticate with username or email and password",
                requestBody: jsonRequestBody(schemaRef("LoginRequest")),
                responses: {
                    200: jsonResponse("Authenticated and session cookie set.", userEnvelope),
                    401: responseRef("Unauthorized"),
                    429: responseRef("TooManyRequests")
                }
            }
        },
        "/api/auth/session": {
            get: {
                tags: ["Auth"],
                summary: "Retrieve the currently signed-in account",
                security: COOKIE_SECURITY,
                responses: {
                    200: jsonResponse("Active session user.", userEnvelope),
                    401: responseRef("Unauthorized"),
                    403: responseRef("Forbidden")
                }
            }
        },
        "/api/auth/logout": {
            post: {
                tags: ["Auth"],
                summary: "Revoke the current session and expire the session cookie",
                responses: {
                    204: jsonResponse("Session terminated.")
                }
            }
        },
        "/api/auth/recover-password": {
            post: {
                tags: ["Auth"],
                summary: "Reset an account password using a recovery code",
                requestBody: jsonRequestBody(schemaRef("RecoverPasswordRequest")),
                responses: {
                    200: jsonResponse("Password updated.", {
                        type: "object",
                        properties: { success: { type: "boolean", example: true } }
                    }),
                    400: responseRef("BadRequest"),
                    404: responseRef("NotFound")
                }
            }
        }
    };
}

function buildProfilePaths() {
    return {
        "/api/me/profile": {
            get: {
                tags: ["Profile & Preferences"],
                summary: "Get the signed-in user's profile",
                security: COOKIE_SECURITY,
                responses: {
                    200: jsonResponse("Current profile.", {
                        type: "object",
                        properties: { profile: { type: "object" } }
                    }),
                    401: responseRef("Unauthorized"),
                    404: responseRef("NotFound")
                }
            },
            put: {
                tags: ["Profile & Preferences"],
                summary: "Update the signed-in user's profile",
                security: COOKIE_SECURITY,
                requestBody: jsonRequestBody(schemaRef("ProfileUpdateRequest")),
                responses: {
                    200: jsonResponse("Updated profile.", {
                        type: "object",
                        properties: { profile: { type: "object" } }
                    }),
                    400: responseRef("BadRequest"),
                    401: responseRef("Unauthorized"),
                    404: responseRef("NotFound")
                }
            }
        },
        "/api/me/gamer-preferences": {
            get: {
                tags: ["Profile & Preferences"],
                summary: "Get the signed-in user's gamer preferences",
                security: COOKIE_SECURITY,
                responses: {
                    200: jsonResponse("Gamer preferences or null.", {
                        type: "object",
                        properties: {
                            preferences: {
                                allOf: [schemaRef("GamerPreferences")],
                                nullable: true
                            }
                        }
                    }),
                    401: responseRef("Unauthorized")
                }
            },
            put: {
                tags: ["Profile & Preferences"],
                summary: "Create or update the signed-in user's gamer preferences",
                security: COOKIE_SECURITY,
                requestBody: jsonRequestBody(schemaRef("GamerPreferences")),
                responses: {
                    200: jsonResponse("Saved gamer preferences.", {
                        type: "object",
                        properties: { preferences: schemaRef("GamerPreferences") }
                    }),
                    400: responseRef("BadRequest"),
                    401: responseRef("Unauthorized")
                }
            }
        },
        "/api/me/privacy": {
            get: {
                tags: ["Profile & Preferences"],
                summary: "Get account visibility setting",
                security: COOKIE_SECURITY,
                responses: {
                    200: jsonResponse("Privacy status.", schemaRef("PrivacySetting")),
                    401: responseRef("Unauthorized"),
                    404: responseRef("NotFound")
                }
            },
            patch: {
                tags: ["Profile & Preferences"],
                summary: "Update account visibility setting",
                security: COOKIE_SECURITY,
                requestBody: jsonRequestBody(schemaRef("PrivacySetting")),
                responses: {
                    200: jsonResponse("Updated privacy status.", schemaRef("PrivacySetting")),
                    400: responseRef("BadRequest"),
                    401: responseRef("Unauthorized"),
                    404: responseRef("NotFound")
                }
            }
        }
    };
}

function buildVideogamePaths() {
    const gameIdParam = uuidPathParam("id", "Videogame UUID.");
    return {
        "/api/videogames": {
            get: {
                tags: ["Videogames"],
                summary: "List public videogames with optional filters",
                parameters: [
                    queryParam("genre", { type: "string" }, "Filter by genre."),
                    queryParam("platform", { type: "string" }, "Filter by platform."),
                    queryParam("search", { type: "string" }, "Search by videogame title.")
                ],
                responses: {
                    200: jsonResponse("Matching videogames.", {
                        type: "object",
                        properties: { videogames: { type: "array", items: { type: "object" } } }
                    })
                }
            }
        },
        "/api/videogames/filters": {
            get: {
                tags: ["Videogames"],
                summary: "List available catalog genre and platform filters",
                responses: {
                    200: jsonResponse("Available filters.", { type: "object" })
                }
            }
        },
        "/api/videogames/posts/{postId}/comments": {
            get: {
                tags: ["Videogames"],
                summary: "List comments for a videogame post",
                security: COOKIE_SECURITY,
                parameters: [uuidPathParam("postId", "Post UUID.")],
                responses: {
                    200: jsonResponse("Post comments.", {
                        type: "object",
                        properties: { comments: { type: "array", items: { type: "object" } } }
                    }),
                    400: responseRef("BadRequest"),
                    401: responseRef("Unauthorized")
                }
            }
        },
        "/api/videogames/{id}": {
            get: {
                tags: ["Videogames"],
                summary: "Get details of a single videogame",
                parameters: [gameIdParam],
                responses: {
                    200: jsonResponse("Videogame details.", {
                        type: "object",
                        properties: { videogame: { type: "object" } }
                    }),
                    400: responseRef("BadRequest"),
                    404: responseRef("NotFound")
                }
            }
        },
        "/api/videogames/{id}/communities": {
            get: {
                tags: ["Videogames"],
                summary: "List communities associated with a videogame",
                parameters: [gameIdParam],
                responses: {
                    200: jsonResponse("Related communities.", {
                        type: "object",
                        properties: { communities: { type: "array", items: { type: "object" } } }
                    }),
                    400: responseRef("BadRequest")
                }
            }
        },
        "/api/videogames/{id}/posts": {
            get: {
                tags: ["Videogames"],
                summary: "List public posts linked to a videogame",
                security: COOKIE_SECURITY,
                parameters: [gameIdParam],
                responses: {
                    200: jsonResponse("Videogame posts.", {
                        type: "object",
                        properties: { posts: { type: "array", items: { type: "object" } } }
                    }),
                    400: responseRef("BadRequest"),
                    401: responseRef("Unauthorized")
                }
            },
            post: {
                tags: ["Videogames"],
                summary: "Publish a post under a videogame",
                security: COOKIE_SECURITY,
                parameters: [gameIdParam],
                requestBody: jsonRequestBody(schemaRef("VideogamePostRequest")),
                responses: {
                    201: jsonResponse("Created videogame post.", {
                        type: "object",
                        properties: { post: { type: "object" } }
                    }),
                    400: responseRef("BadRequest"),
                    401: responseRef("Unauthorized"),
                    404: responseRef("NotFound")
                }
            }
        }
    };
}

function buildPostAndFeedPaths() {
    const postIdParam = uuidPathParam("postId", "Post UUID.");
    return {
        "/api/feed": {
            get: {
                tags: ["Posts & Feed"],
                summary: "Get cursor-paginated personalized home feed",
                security: COOKIE_SECURITY,
                parameters: [
                    queryParam(
                        "limit",
                        { type: "integer", minimum: 1, maximum: 50, default: 20 },
                        "Page size (1-50)."
                    ),
                    queryParam("cursor", { type: "string" }, "Opaque pagination cursor.")
                ],
                responses: {
                    200: jsonResponse("Feed page.", {
                        type: "object",
                        properties: {
                            posts: { type: "array", items: { type: "object" } },
                            nextCursor: { type: "string", nullable: true }
                        }
                    }),
                    400: responseRef("BadRequest"),
                    401: responseRef("Unauthorized")
                }
            }
        },
        "/api/posts": {
            post: {
                tags: ["Posts & Feed"],
                summary: "Create a general, videogame, or community post",
                security: COOKIE_SECURITY,
                requestBody: jsonRequestBody(schemaRef("CreatePostRequest")),
                responses: {
                    201: jsonResponse("Created post.", {
                        type: "object",
                        properties: { post: { type: "object" } }
                    }),
                    400: responseRef("BadRequest"),
                    401: responseRef("Unauthorized"),
                    403: responseRef("Forbidden"),
                    404: responseRef("NotFound"),
                    409: responseRef("Conflict"),
                    429: responseRef("TooManyRequests")
                }
            }
        },
        "/api/posts/user/{userId}": {
            get: {
                tags: ["Posts & Feed"],
                summary: "List visible posts authored by a user",
                security: COOKIE_SECURITY,
                parameters: [uuidPathParam("userId", "Target user UUID.")],
                responses: {
                    200: jsonResponse("User posts.", {
                        type: "object",
                        properties: { posts: { type: "array", items: { type: "object" } } }
                    }),
                    400: responseRef("BadRequest"),
                    401: responseRef("Unauthorized")
                }
            }
        },
        "/api/posts/{postId}": {
            patch: {
                tags: ["Posts & Feed"],
                summary: "Edit an active post within the 15-minute sliding window",
                security: COOKIE_SECURITY,
                parameters: [postIdParam],
                requestBody: jsonRequestBody(schemaRef("UpdatePostRequest")),
                responses: {
                    200: jsonResponse("Updated post.", {
                        type: "object",
                        properties: { post: { type: "object" } }
                    }),
                    400: responseRef("BadRequest"),
                    401: responseRef("Unauthorized"),
                    403: responseRef("Forbidden"),
                    404: responseRef("NotFound"),
                    429: responseRef("TooManyRequests")
                }
            }
        },
        "/api/posts/{postId}/reactions": {
            post: {
                tags: ["Posts & Feed"],
                summary: "Toggle the signed-in user's reaction on a post",
                security: COOKIE_SECURITY,
                parameters: [postIdParam],
                responses: {
                    200: jsonResponse("Updated reaction state.", {
                        type: "object",
                        properties: {
                            reacted: { type: "boolean" },
                            reactionCount: { type: "integer" }
                        }
                    }),
                    400: responseRef("BadRequest"),
                    401: responseRef("Unauthorized"),
                    404: responseRef("NotFound")
                }
            }
        },
        "/api/posts/{postId}/comments": {
            get: {
                tags: ["Posts & Feed"],
                summary: "List comments on a post",
                security: COOKIE_SECURITY,
                parameters: [postIdParam],
                responses: {
                    200: jsonResponse("Post comments.", {
                        type: "object",
                        properties: { comments: { type: "array", items: { type: "object" } } }
                    }),
                    400: responseRef("BadRequest"),
                    401: responseRef("Unauthorized")
                }
            },
            post: {
                tags: ["Posts & Feed"],
                summary: "Add a comment to a post",
                security: COOKIE_SECURITY,
                parameters: [postIdParam],
                requestBody: jsonRequestBody(schemaRef("CreateCommentRequest")),
                responses: {
                    201: jsonResponse("Created comment.", {
                        type: "object",
                        properties: { comment: { type: "object" } }
                    }),
                    400: responseRef("BadRequest"),
                    401: responseRef("Unauthorized"),
                    404: responseRef("NotFound"),
                    429: responseRef("TooManyRequests")
                }
            }
        }
    };
}

function buildCommunityPaths() {
    const communityIdParam = uuidPathParam("communityId", "Community UUID.");
    return {
        "/api/communities": {
            get: {
                tags: ["Communities"],
                summary: "List communities visible to the signed-in user",
                security: COOKIE_SECURITY,
                responses: {
                    200: jsonResponse("Communities list.", {
                        type: "object",
                        properties: { communities: { type: "array", items: { type: "object" } } }
                    }),
                    401: responseRef("Unauthorized")
                }
            },
            post: {
                tags: ["Communities"],
                summary: "Create a new community",
                security: COOKIE_SECURITY,
                requestBody: jsonRequestBody(schemaRef("CommunityPayload")),
                responses: {
                    201: jsonResponse("Created community.", { type: "object" }),
                    400: responseRef("BadRequest"),
                    401: responseRef("Unauthorized")
                }
            }
        },
        "/api/communities/{communityId}": {
            get: {
                tags: ["Communities"],
                summary: "Get community details",
                security: COOKIE_SECURITY,
                parameters: [communityIdParam],
                responses: {
                    200: jsonResponse("Community details.", { type: "object" }),
                    400: responseRef("BadRequest"),
                    401: responseRef("Unauthorized"),
                    404: responseRef("NotFound")
                }
            },
            put: {
                tags: ["Communities"],
                summary: "Update a community (community admin only)",
                security: COOKIE_SECURITY,
                parameters: [communityIdParam],
                requestBody: jsonRequestBody(schemaRef("CommunityPayload")),
                responses: {
                    200: jsonResponse("Updated community.", { type: "object" }),
                    400: responseRef("BadRequest"),
                    401: responseRef("Unauthorized"),
                    403: responseRef("Forbidden"),
                    404: responseRef("NotFound")
                }
            },
            delete: {
                tags: ["Communities"],
                summary: "Delete a community (community admin only)",
                security: COOKIE_SECURITY,
                parameters: [communityIdParam],
                responses: {
                    200: jsonResponse("Deleted community confirmation.", { type: "object" }),
                    400: responseRef("BadRequest"),
                    401: responseRef("Unauthorized"),
                    403: responseRef("Forbidden"),
                    404: responseRef("NotFound")
                }
            }
        },
        "/api/communities/{communityId}/posts": {
            get: {
                tags: ["Communities"],
                summary: "List paginated posts inside a community",
                security: COOKIE_SECURITY,
                parameters: [communityIdParam, ...paginationParams(20, 50)],
                responses: {
                    200: jsonResponse("Community posts.", { type: "object" }),
                    400: responseRef("BadRequest"),
                    401: responseRef("Unauthorized"),
                    404: responseRef("NotFound")
                }
            }
        },
        "/api/communities/{communityId}/join": {
            post: {
                tags: ["Communities"],
                summary: "Join a public community",
                security: COOKIE_SECURITY,
                parameters: [communityIdParam],
                responses: {
                    200: jsonResponse("Membership confirmed.", { type: "object" }),
                    400: responseRef("BadRequest"),
                    401: responseRef("Unauthorized"),
                    403: responseRef("Forbidden"),
                    404: responseRef("NotFound")
                }
            }
        },
        "/api/communities/{communityId}/requests": {
            get: {
                tags: ["Communities"],
                summary: "List pending join requests (community admin only)",
                security: COOKIE_SECURITY,
                parameters: [communityIdParam],
                responses: {
                    200: jsonResponse("Pending join requests.", { type: "object" }),
                    400: responseRef("BadRequest"),
                    401: responseRef("Unauthorized"),
                    403: responseRef("Forbidden"),
                    404: responseRef("NotFound")
                }
            },
            post: {
                tags: ["Communities"],
                summary: "Submit a join request to a private community",
                security: COOKIE_SECURITY,
                parameters: [communityIdParam],
                requestBody: jsonRequestBody({
                    type: "object",
                    properties: { message: { type: "string", nullable: true } }
                }, false),
                responses: {
                    201: jsonResponse("Join request created.", { type: "object" }),
                    400: responseRef("BadRequest"),
                    401: responseRef("Unauthorized"),
                    404: responseRef("NotFound"),
                    409: responseRef("Conflict")
                }
            }
        },
        "/api/communities/{communityId}/requests/{requestId}": {
            patch: {
                tags: ["Communities"],
                summary: "Accept or reject a private community join request",
                security: COOKIE_SECURITY,
                parameters: [
                    communityIdParam,
                    uuidPathParam("requestId", "Join request UUID.")
                ],
                requestBody: jsonRequestBody(schemaRef("ResolveRequestPayload")),
                responses: {
                    200: jsonResponse("Join request resolved.", { type: "object" }),
                    400: responseRef("BadRequest"),
                    401: responseRef("Unauthorized"),
                    403: responseRef("Forbidden"),
                    404: responseRef("NotFound"),
                    409: responseRef("Conflict")
                }
            }
        }
    };
}

function buildFollowPaths() {
    const userIdParam = uuidPathParam("userId", "Target user UUID.");
    return {
        "/api/users/me/follow-requests": {
            get: {
                tags: ["Social"],
                summary: "List incoming follow requests for the signed-in user",
                security: COOKIE_SECURITY,
                parameters: paginationParams(20, 50),
                responses: {
                    200: jsonResponse("Paginated incoming follow requests.", { type: "object" }),
                    400: responseRef("BadRequest"),
                    401: responseRef("Unauthorized")
                }
            }
        },
        "/api/users/me/follow-requests/{requesterId}": {
            patch: {
                tags: ["Social"],
                summary: "Accept or reject an incoming follow request",
                security: COOKIE_SECURITY,
                parameters: [uuidPathParam("requesterId", "Requester user UUID.")],
                requestBody: jsonRequestBody(schemaRef("FollowRequestAction")),
                responses: {
                    200: jsonResponse("Follow request resolved.", {
                        type: "object",
                        properties: {
                            action: { type: "string", enum: ["accept", "reject"] },
                            resolved: { type: "boolean" }
                        }
                    }),
                    400: responseRef("BadRequest"),
                    401: responseRef("Unauthorized"),
                    404: responseRef("NotFound")
                }
            }
        },
        "/api/users/follow-states": {
            get: {
                tags: ["Social"],
                summary: "Batch-check follow and pending states for up to 50 user UUIDs",
                security: COOKIE_SECURITY,
                parameters: [
                    queryParam(
                        "ids",
                        { type: "string" },
                        "Comma-separated list of up to 50 user UUIDs.",
                        true
                    )
                ],
                responses: {
                    200: jsonResponse("Follow state sets.", {
                        type: "object",
                        properties: {
                            followedIds: { type: "array", items: { type: "string" } },
                            pendingIds: { type: "array", items: { type: "string" } }
                        }
                    }),
                    400: responseRef("BadRequest"),
                    401: responseRef("Unauthorized")
                }
            }
        },
        "/api/users/{userId}": {
            get: {
                tags: ["Social"],
                summary: "Get a visible user's profile summary and connection state",
                security: COOKIE_SECURITY,
                parameters: [userIdParam],
                responses: {
                    200: jsonResponse("User profile and connection details.", { type: "object" }),
                    400: responseRef("BadRequest"),
                    401: responseRef("Unauthorized"),
                    404: responseRef("NotFound")
                }
            }
        },
        "/api/users/{userId}/follow": {
            put: {
                tags: ["Social"],
                summary: "Follow a user or request to follow a private account",
                security: COOKIE_SECURITY,
                parameters: [userIdParam],
                responses: {
                    200: jsonResponse("Updated connection state.", {
                        type: "object",
                        properties: { connectionState: { type: "string" } }
                    }),
                    400: responseRef("BadRequest"),
                    401: responseRef("Unauthorized"),
                    404: responseRef("NotFound")
                }
            },
            delete: {
                tags: ["Social"],
                summary: "Unfollow a user or cancel a pending follow request",
                security: COOKIE_SECURITY,
                parameters: [userIdParam],
                responses: {
                    200: jsonResponse("Follow removed.", {
                        type: "object",
                        properties: { connectionState: { type: "string", example: "none" } }
                    }),
                    400: responseRef("BadRequest"),
                    401: responseRef("Unauthorized")
                }
            }
        },
        "/api/users/{userId}/followers": {
            get: {
                tags: ["Social"],
                summary: "List a user's followers",
                security: COOKIE_SECURITY,
                parameters: [userIdParam, ...paginationParams(20, 50)],
                responses: {
                    200: jsonResponse("Paginated followers list.", { type: "object" }),
                    400: responseRef("BadRequest"),
                    401: responseRef("Unauthorized"),
                    403: responseRef("Forbidden"),
                    404: responseRef("NotFound")
                }
            }
        },
        "/api/users/{userId}/following": {
            get: {
                tags: ["Social"],
                summary: "List accounts a user is following",
                security: COOKIE_SECURITY,
                parameters: [userIdParam, ...paginationParams(20, 50)],
                responses: {
                    200: jsonResponse("Paginated following list.", { type: "object" }),
                    400: responseRef("BadRequest"),
                    401: responseRef("Unauthorized"),
                    403: responseRef("Forbidden"),
                    404: responseRef("NotFound")
                }
            }
        }
    };
}

function buildBlockAndReviewPaths() {
    const userIdParam = uuidPathParam("userId", "Target user UUID.");
    const blockFlag = { type: "object", properties: { isBlocked: { type: "boolean" } } };
    return {
        "/api/me/blocks": {
            get: {
                tags: ["Social"],
                summary: "List accounts blocked by the signed-in user",
                security: COOKIE_SECURITY,
                parameters: paginationParams(20, 50),
                responses: {
                    200: jsonResponse("Blocked users list.", { type: "object" }),
                    400: responseRef("BadRequest"),
                    401: responseRef("Unauthorized")
                }
            }
        },
        "/api/me/blocks/{userId}": {
            delete: {
                tags: ["Social"],
                summary: "Unblock a previously blocked user",
                security: COOKIE_SECURITY,
                parameters: [userIdParam],
                responses: {
                    200: jsonResponse("User unblocked.", blockFlag),
                    400: responseRef("BadRequest"),
                    401: responseRef("Unauthorized")
                }
            }
        },
        "/api/users/{userId}/block": {
            put: {
                tags: ["Social"],
                summary: "Block another user",
                security: COOKIE_SECURITY,
                parameters: [userIdParam],
                responses: {
                    200: jsonResponse("User blocked.", blockFlag),
                    400: responseRef("BadRequest"),
                    401: responseRef("Unauthorized"),
                    404: responseRef("NotFound")
                }
            }
        },
        "/api/users/{userId}/block-state": {
            get: {
                tags: ["Social"],
                summary: "Check if the signed-in user has blocked the target user",
                security: COOKIE_SECURITY,
                parameters: [userIdParam],
                responses: {
                    200: jsonResponse("Block state.", blockFlag),
                    400: responseRef("BadRequest"),
                    401: responseRef("Unauthorized")
                }
            }
        },
        "/api/users/{userId}/stats": {
            get: {
                tags: ["Social"],
                summary: "Get profile statistics and rating summary for a user",
                security: COOKIE_SECURITY,
                parameters: [userIdParam],
                responses: {
                    200: jsonResponse("User statistics.", { type: "object" }),
                    400: responseRef("BadRequest"),
                    401: responseRef("Unauthorized"),
                    404: responseRef("NotFound")
                }
            }
        },
        "/api/users/{userId}/reviews": {
            get: {
                tags: ["Social"],
                summary: "List paginated reviews received by a user",
                security: COOKIE_SECURITY,
                parameters: [userIdParam, ...paginationParams(10, 50)],
                responses: {
                    200: jsonResponse("User reviews.", { type: "object" }),
                    400: responseRef("BadRequest"),
                    401: responseRef("Unauthorized"),
                    404: responseRef("NotFound")
                }
            },
            put: {
                tags: ["Social"],
                summary: "Create or update a review for another user",
                security: COOKIE_SECURITY,
                parameters: [userIdParam],
                requestBody: jsonRequestBody(schemaRef("UserReviewRequest")),
                responses: {
                    200: jsonResponse("Saved review.", { type: "object" }),
                    400: responseRef("BadRequest"),
                    401: responseRef("Unauthorized"),
                    404: responseRef("NotFound")
                }
            },
            delete: {
                tags: ["Social"],
                summary: "Delete the signed-in user's review of a user",
                security: COOKIE_SECURITY,
                parameters: [userIdParam],
                responses: {
                    200: jsonResponse("Review deleted.", { type: "object" }),
                    400: responseRef("BadRequest"),
                    401: responseRef("Unauthorized"),
                    404: responseRef("NotFound")
                }
            }
        }
    };
}

function buildMessagePaths() {
    return {
        "/api/messages/conversations": {
            get: {
                tags: ["Messages"],
                summary: "List direct message conversations",
                security: COOKIE_SECURITY,
                parameters: paginationParams(20, 50),
                responses: {
                    200: jsonResponse("Paginated conversations.", { type: "object" }),
                    400: responseRef("BadRequest"),
                    401: responseRef("Unauthorized")
                }
            }
        },
        "/api/messages/users/{userId}": {
            get: {
                tags: ["Messages"],
                summary: "List messages exchanged with a specific peer",
                security: COOKIE_SECURITY,
                parameters: [
                    uuidPathParam("userId", "Peer user UUID."),
                    ...paginationParams(30, 100)
                ],
                responses: {
                    200: jsonResponse("Conversation thread.", { type: "object" }),
                    400: responseRef("BadRequest"),
                    401: responseRef("Unauthorized"),
                    404: responseRef("NotFound")
                }
            }
        },
        "/api/messages": {
            post: {
                tags: ["Messages"],
                summary: "Send a private message to another user",
                security: COOKIE_SECURITY,
                requestBody: jsonRequestBody(schemaRef("SendMessageRequest")),
                responses: {
                    201: jsonResponse("Message delivered.", {
                        type: "object",
                        properties: { message: { type: "object" } }
                    }),
                    400: responseRef("BadRequest"),
                    401: responseRef("Unauthorized"),
                    403: responseRef("Forbidden"),
                    404: responseRef("NotFound"),
                    429: responseRef("TooManyRequests")
                }
            }
        }
    };
}

function buildLfgAndRecommendationPaths() {
    return {
        "/api/lfg/players": {
            get: {
                tags: ["LFG & Recommendations"],
                summary: "Find compatible players for matchmaking",
                security: COOKIE_SECURITY,
                parameters: [
                    queryParam("userId", { type: "string", format: "uuid" }, "Optional user UUID."),
                    queryParam("gameId", { type: "string", format: "uuid" }, "Videogame UUID."),
                    queryParam("platform", { type: "string" }, "Platform filter."),
                    queryParam("availability", { type: "string" }, "Schedule availability."),
                    queryParam(
                        "style",
                        {
                            type: "string",
                            enum: ["CASUAL", "COMPETITIVE", "COOPERATIVE", "INDIFFERENT"]
                        },
                        "Preferred play style."
                    ),
                    queryParam(
                        "onlyAvailable",
                        { type: "boolean" },
                        "Return only currently available players."
                    )
                ],
                responses: {
                    200: jsonResponse("Compatible players.", { type: "object" }),
                    400: responseRef("BadRequest"),
                    401: responseRef("Unauthorized")
                }
            }
        },
        "/api/lfg/posts": {
            get: {
                tags: ["LFG & Recommendations"],
                summary: "List open looking-for-group posts",
                security: COOKIE_SECURITY,
                parameters: [
                    queryParam("gameId", { type: "string", format: "uuid" }, "Videogame UUID."),
                    queryParam("platform", { type: "string" }, "Platform filter.")
                ],
                responses: {
                    200: jsonResponse("Open LFG posts.", {
                        type: "object",
                        properties: { posts: { type: "array", items: { type: "object" } } }
                    }),
                    400: responseRef("BadRequest"),
                    401: responseRef("Unauthorized")
                }
            },
            post: {
                tags: ["LFG & Recommendations"],
                summary: "Create a new looking-for-group post",
                requestBody: jsonRequestBody(schemaRef("CreateLfgPostRequest")),
                responses: {
                    201: jsonResponse("Created LFG post.", {
                        type: "object",
                        properties: { post: { type: "object" } }
                    }),
                    400: responseRef("BadRequest"),
                    404: responseRef("NotFound")
                }
            }
        },
        "/api/recommendations": {
            get: {
                tags: ["LFG & Recommendations"],
                summary: "Get personalized user and videogame recommendations",
                security: COOKIE_SECURITY,
                responses: {
                    200: jsonResponse("Recommendations payload.", { type: "object" }),
                    401: responseRef("Unauthorized")
                }
            }
        }
    };
}

function buildSearchAndNotificationPaths() {
    const visibilitySchema = { type: "string", enum: ["all", "public", "private"] };
    return {
        "/api/search": {
            get: {
                tags: ["Search & Notifications"],
                summary: "Run global search across users, games, communities, and posts",
                security: COOKIE_SECURITY,
                parameters: [
                    queryParam(
                        "q",
                        { type: "string", minLength: 2, maxLength: 80 },
                        "Text query (optional when at least one filter is active)."
                    ),
                    queryParam(
                        "type",
                        {
                            type: "string",
                            enum: ["all", "users", "games", "communities", "posts"],
                            default: "all"
                        },
                        "Entity group to search."
                    ),
                    queryParam(
                        "limit",
                        { type: "integer", minimum: 1, maximum: 20, default: 10 },
                        "Maximum items per group."
                    ),
                    queryParam(
                        "offset",
                        { type: "integer", minimum: 0, maximum: 1000, default: 0 },
                        "Pagination offset (only when type is not all)."
                    ),
                    queryParam(
                        "genre",
                        { type: "array", items: { type: "string" } },
                        "Repeatable exact videogame genre filter."
                    ),
                    queryParam(
                        "platform",
                        { type: "array", items: { type: "string" } },
                        "Repeatable exact videogame platform filter."
                    ),
                    queryParam("accountVisibility", visibilitySchema, "Filter users by privacy."),
                    queryParam(
                        "communityVisibility",
                        visibilitySchema,
                        "Filter communities by visibility."
                    )
                ],
                responses: {
                    200: jsonResponse("Search results.", { type: "object" }),
                    400: responseRef("BadRequest"),
                    401: responseRef("Unauthorized")
                }
            }
        },
        "/api/notifications": {
            get: {
                tags: ["Search & Notifications"],
                summary: "List notifications for the signed-in account",
                security: COOKIE_SECURITY,
                parameters: paginationParams(30, 50),
                responses: {
                    200: jsonResponse("Notifications and unread count.", { type: "object" }),
                    401: responseRef("Unauthorized")
                }
            }
        },
        "/api/notifications/read-all": {
            patch: {
                tags: ["Search & Notifications"],
                summary: "Mark all notifications as read",
                security: COOKIE_SECURITY,
                responses: {
                    200: jsonResponse("Updated count.", {
                        type: "object",
                        properties: { updatedCount: { type: "integer" } }
                    }),
                    401: responseRef("Unauthorized")
                }
            }
        },
        "/api/notifications/{notificationId}/read": {
            patch: {
                tags: ["Search & Notifications"],
                summary: "Mark a single notification as read",
                security: COOKIE_SECURITY,
                parameters: [uuidPathParam("notificationId", "Notification UUID.")],
                responses: {
                    200: jsonResponse("Updated notification.", {
                        type: "object",
                        properties: { notification: { type: "object" } }
                    }),
                    400: responseRef("BadRequest"),
                    401: responseRef("Unauthorized"),
                    404: responseRef("NotFound")
                }
            }
        }
    };
}

function buildUploadPaths() {
    const uploadResponses = {
        201: jsonResponse("Uploaded image URL.", schemaRef("UploadImageResponse")),
        400: responseRef("BadRequest"),
        401: responseRef("Unauthorized"),
        413: jsonResponse("File exceeds maximum allowed size.", schemaRef("ErrorResponse")),
        429: responseRef("TooManyRequests"),
        507: jsonResponse("Media storage capacity limit reached.", schemaRef("ErrorResponse"))
    };
    return {
        "/api/uploads/limits": {
            get: {
                tags: ["Uploads"],
                summary: "Get media upload limits and current storage usage",
                responses: {
                    200: jsonResponse(
                        "Upload limits and storage quota.",
                        schemaRef("UploadLimitsResponse")
                    )
                }
            }
        },
        "/api/uploads/image": {
            post: {
                tags: ["Uploads"],
                summary: "Upload a general image (avatar or community cover)",
                security: COOKIE_SECURITY,
                requestBody: binaryImageRequestBody(),
                responses: uploadResponses
            }
        },
        "/api/uploads/posts/{postId}/image": {
            post: {
                tags: ["Uploads"],
                summary: "Upload an image bound to a specific post UUID",
                security: COOKIE_SECURITY,
                parameters: [uuidPathParam("postId", "Client-generated post UUID.")],
                requestBody: binaryImageRequestBody(),
                responses: uploadResponses
            }
        }
    };
}

function buildCoreReportPaths() {
    const reportIdParam = uuidPathParam("id", "Report UUID.");
    return {
        "/api/reports": {
            get: {
                tags: ["Reports & Moderation"],
                summary: "List reports in the moderation queue (moderator/admin)",
                security: COOKIE_SECURITY,
                parameters: [
                    queryParam(
                        "status",
                        { type: "string", enum: ["PENDING", "IN_REVIEW", "ATTENDED", "CLOSED"] },
                        "Filter by report status."
                    ),
                    queryParam(
                        "contentType",
                        { type: "string", enum: ["POST", "COMMENT", "USER", "COMMUNITY"] },
                        "Filter by reported content type."
                    )
                ],
                responses: {
                    200: jsonResponse("Reports list.", {
                        type: "object",
                        properties: { reports: { type: "array", items: { type: "object" } } }
                    }),
                    400: responseRef("BadRequest"),
                    401: responseRef("Unauthorized"),
                    403: responseRef("Forbidden")
                }
            },
            post: {
                tags: ["Reports & Moderation"],
                summary: "Submit a content or user report",
                security: COOKIE_SECURITY,
                requestBody: jsonRequestBody(schemaRef("CreateReportRequest")),
                responses: {
                    201: jsonResponse("Report created.", {
                        type: "object",
                        properties: { report: { type: "object" } }
                    }),
                    400: responseRef("BadRequest"),
                    401: responseRef("Unauthorized"),
                    404: responseRef("NotFound")
                }
            }
        },
        "/api/reports/summary": {
            get: {
                tags: ["Reports & Moderation"],
                summary: "Get moderation queue counters (moderator/admin)",
                security: COOKIE_SECURITY,
                responses: {
                    200: jsonResponse("Moderation summary.", {
                        type: "object",
                        properties: { summary: { type: "object" } }
                    }),
                    401: responseRef("Unauthorized"),
                    403: responseRef("Forbidden")
                }
            }
        },
        "/api/reports/priority": {
            get: {
                tags: ["Reports & Moderation"],
                summary: "List prioritized posts or users by distinct reporters (moderator/admin)",
                security: COOKIE_SECURITY,
                parameters: [
                    queryParam(
                        "contentType",
                        { type: "string", enum: ["POST", "USER"] },
                        "Grouping target.",
                        true
                    ),
                    queryParam(
                        "minReporters",
                        { type: "integer", minimum: 1, maximum: 50, default: 2 },
                        "Minimum distinct human reporters."
                    ),
                    queryParam(
                        "limit",
                        { type: "integer", minimum: 1, maximum: 50, default: 10 },
                        "Maximum prioritized items."
                    )
                ],
                responses: {
                    200: jsonResponse("Prioritized report items.", {
                        type: "object",
                        properties: { items: { type: "array", items: { type: "object" } } }
                    }),
                    400: responseRef("BadRequest"),
                    401: responseRef("Unauthorized"),
                    403: responseRef("Forbidden")
                }
            }
        },
        "/api/reports/{id}": {
            patch: {
                tags: ["Reports & Moderation"],
                summary: "Update the review status of a report (moderator/admin)",
                security: COOKIE_SECURITY,
                parameters: [reportIdParam],
                requestBody: jsonRequestBody(schemaRef("UpdateReportStatusRequest")),
                responses: {
                    200: jsonResponse("Updated report.", {
                        type: "object",
                        properties: { report: { type: "object" } }
                    }),
                    400: responseRef("BadRequest"),
                    401: responseRef("Unauthorized"),
                    403: responseRef("Forbidden"),
                    404: responseRef("NotFound")
                }
            }
        },
        "/api/reports/{id}/remove-content": {
            post: {
                tags: ["Reports & Moderation"],
                summary: "Schedule reported content removal (24h window) and attend report",
                security: COOKIE_SECURITY,
                parameters: [reportIdParam],
                requestBody: jsonRequestBody(schemaRef("ReviewMetadataRequest"), false),
                responses: {
                    200: jsonResponse("Removal scheduled or applied.", {
                        type: "object",
                        properties: {
                            report: { type: "object" },
                            contentRemoved: { type: "boolean" }
                        }
                    }),
                    400: responseRef("BadRequest"),
                    401: responseRef("Unauthorized"),
                    403: responseRef("Forbidden"),
                    404: responseRef("NotFound")
                }
            }
        },
        "/api/reports/{id}/restore-content": {
            post: {
                tags: ["Reports & Moderation"],
                summary: "Restore removed content and close the report (moderator/admin)",
                security: COOKIE_SECURITY,
                parameters: [reportIdParam],
                requestBody: jsonRequestBody(schemaRef("ReviewMetadataRequest"), false),
                responses: {
                    200: jsonResponse("Content restored.", {
                        type: "object",
                        properties: {
                            report: { type: "object" },
                            contentRestored: { type: "boolean" }
                        }
                    }),
                    400: responseRef("BadRequest"),
                    401: responseRef("Unauthorized"),
                    403: responseRef("Forbidden"),
                    404: responseRef("NotFound")
                }
            }
        }
    };
}

function buildAppealsAndUserModerationPaths() {
    const reportIdParam = uuidPathParam("id", "Report UUID.");
    const appealIdParam = uuidPathParam("id", "Appeal UUID.");
    const userIdParam = uuidPathParam("userId", "Target user UUID.");
    return {
        "/api/reports/received": {
            get: {
                tags: ["Reports & Moderation"],
                summary: "List reports received against the signed-in account's content",
                security: COOKIE_SECURITY,
                responses: {
                    200: jsonResponse("Received reports.", {
                        type: "object",
                        properties: { reports: { type: "array", items: { type: "object" } } }
                    }),
                    401: responseRef("Unauthorized")
                }
            }
        },
        "/api/reports/received/{id}": {
            get: {
                tags: ["Reports & Moderation"],
                summary: "Get details of a single report received by the signed-in account",
                security: COOKIE_SECURITY,
                parameters: [reportIdParam],
                responses: {
                    200: jsonResponse("Received report details.", {
                        type: "object",
                        properties: { report: { type: "object" } }
                    }),
                    400: responseRef("BadRequest"),
                    401: responseRef("Unauthorized"),
                    404: responseRef("NotFound")
                }
            }
        },
        "/api/reports/received/{id}/appeals": {
            post: {
                tags: ["Reports & Moderation"],
                summary: "Submit an appeal for a received report",
                security: COOKIE_SECURITY,
                parameters: [reportIdParam],
                requestBody: jsonRequestBody(schemaRef("CreateAppealRequest")),
                responses: {
                    201: jsonResponse("Appeal created.", {
                        type: "object",
                        properties: { appeal: { type: "object" } }
                    }),
                    400: responseRef("BadRequest"),
                    401: responseRef("Unauthorized"),
                    404: responseRef("NotFound"),
                    409: responseRef("Conflict")
                }
            }
        },
        "/api/reports/appeals": {
            get: {
                tags: ["Reports & Moderation"],
                summary: "List moderation appeals (moderator/admin)",
                security: COOKIE_SECURITY,
                parameters: [
                    queryParam(
                        "status",
                        { type: "string", enum: ["PENDING", "ACCEPTED", "REJECTED"] },
                        "Filter by appeal status."
                    )
                ],
                responses: {
                    200: jsonResponse("Appeals list.", {
                        type: "object",
                        properties: { appeals: { type: "array", items: { type: "object" } } }
                    }),
                    400: responseRef("BadRequest"),
                    401: responseRef("Unauthorized"),
                    403: responseRef("Forbidden")
                }
            }
        },
        "/api/reports/appeals/{id}": {
            patch: {
                tags: ["Reports & Moderation"],
                summary: "Review a pending appeal (moderator/admin)",
                security: COOKIE_SECURITY,
                parameters: [appealIdParam],
                requestBody: jsonRequestBody(schemaRef("ReviewAppealRequest")),
                responses: {
                    200: jsonResponse("Reviewed appeal.", {
                        type: "object",
                        properties: { appeal: { type: "object" } }
                    }),
                    400: responseRef("BadRequest"),
                    401: responseRef("Unauthorized"),
                    403: responseRef("Forbidden"),
                    404: responseRef("NotFound")
                }
            }
        },
        "/api/reports/users/manage": {
            get: {
                tags: ["Reports & Moderation"],
                summary: "Search accounts for role and sanction management (moderator/admin)",
                security: COOKIE_SECURITY,
                parameters: [queryParam("q", { type: "string" }, "Optional search filter.")],
                responses: {
                    200: jsonResponse("Manageable accounts.", {
                        type: "object",
                        properties: { users: { type: "array", items: { type: "object" } } }
                    }),
                    401: responseRef("Unauthorized"),
                    403: responseRef("Forbidden")
                }
            }
        },
        "/api/reports/users/{userId}/role": {
            patch: {
                tags: ["Reports & Moderation"],
                summary: "Update a user's platform role (admin required)",
                security: COOKIE_SECURITY,
                parameters: [userIdParam],
                requestBody: jsonRequestBody(schemaRef("UpdateUserRoleRequest")),
                responses: {
                    200: jsonResponse("Updated user role.", { type: "object" }),
                    400: responseRef("BadRequest"),
                    401: responseRef("Unauthorized"),
                    403: responseRef("Forbidden"),
                    404: responseRef("NotFound")
                }
            }
        },
        "/api/reports/users/{userId}/suspend": {
            post: {
                tags: ["Reports & Moderation"],
                summary: "Temporarily suspend a user account (moderator/admin)",
                security: COOKIE_SECURITY,
                parameters: [userIdParam],
                requestBody: jsonRequestBody(schemaRef("SuspendUserRequest")),
                responses: {
                    200: jsonResponse("Account suspended.", { type: "object" }),
                    400: responseRef("BadRequest"),
                    401: responseRef("Unauthorized"),
                    403: responseRef("Forbidden"),
                    404: responseRef("NotFound")
                }
            }
        },
        "/api/reports/users/{userId}/unsuspend": {
            post: {
                tags: ["Reports & Moderation"],
                summary: "Lift an active suspension on a user account (moderator/admin)",
                security: COOKIE_SECURITY,
                parameters: [userIdParam],
                responses: {
                    200: jsonResponse("Suspension lifted.", { type: "object" }),
                    400: responseRef("BadRequest"),
                    401: responseRef("Unauthorized"),
                    403: responseRef("Forbidden"),
                    404: responseRef("NotFound")
                }
            }
        }
    };
}

/**
 * Builds the OpenAPI 3.0.3 specification document describing all backend API routes.
 *
 * @returns {object} Complete OpenAPI 3.0.3 specification object.
 */
function createOpenApiSpec() {
    return {
        openapi: OPENAPI_VERSION,
        info: {
            title: API_TITLE,
            version: API_VERSION,
            description: "Interactive OpenAPI 3.0 documentation for the Let's Play REST API. "
                + "Authenticated endpoints use the HttpOnly letsplay_session cookie."
        },
        servers: [
            {
                url: "/",
                description: "Current host (local development or reverse proxy)"
            }
        ],
        tags: buildTags(),
        components: buildComponents(),
        paths: {
            ...buildHealthPaths(),
            ...buildAuthPaths(),
            ...buildProfilePaths(),
            ...buildVideogamePaths(),
            ...buildPostAndFeedPaths(),
            ...buildCommunityPaths(),
            ...buildFollowPaths(),
            ...buildBlockAndReviewPaths(),
            ...buildMessagePaths(),
            ...buildLfgAndRecommendationPaths(),
            ...buildSearchAndNotificationPaths(),
            ...buildUploadPaths(),
            ...buildCoreReportPaths(),
            ...buildAppealsAndUserModerationPaths()
        }
    };
}

module.exports = {
    createOpenApiSpec
};
