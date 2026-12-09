const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { createApp } = require("../src/app");
const { createMessagesRepository } = require("../src/repositories/messagesRepository");
const {
    INAPPROPRIATE_CONTENT_ERROR_KEY,
    INAPPROPRIATE_CONTENT_MESSAGE
} = require("../src/moderation/contentModerator");

const SESSION_COOKIE = "letsplay_session=valid-token";
const VIEWER_ID = "11111111-1111-4111-8111-111111111111";
const PEER_ID = "22222222-2222-4222-8222-222222222222";
const HIDDEN_ID = "33333333-3333-4333-8333-333333333333";
const MESSAGE_ID = "44444444-4444-4444-8444-444444444444";
const SENT_AT = "2026-11-27T10:00:00.000Z";
const PEER = {
    id_user: PEER_ID,
    username: "ana_play",
    display_name: "Ana Ruiz",
    profile_photo_url: null,
    is_private: false
};
const MESSAGE = {
    id_message: MESSAGE_ID,
    id_sender: VIEWER_ID,
    id_recipient: PEER_ID,
    content: "Hola",
    sent_at: SENT_AT
};

function createMockAuthRepository() {
    return {
        async findActiveSessionUser(tokenHash) {
            return tokenHash ? { id_user: VIEWER_ID, username: "viewer" } : null;
        }
    };
}

function createMockMessagesRepository(overrides = {}) {
    const calls = {
        findVisiblePeer: [],
        sendMessage: [],
        listConversations: [],
        listThreadMessages: []
    };
    return {
        calls,
        async findVisiblePeer(peerId) {
            calls.findVisiblePeer.push(peerId);
            return peerId === HIDDEN_ID ? null : PEER;
        },
        async sendMessage(...args) {
            calls.sendMessage.push(args);
            if (overrides.sendMessage) {
                return overrides.sendMessage(...args);
            }
            if (overrides.sendError) {
                throw new Error("Message repository failed");
            }
            return overrides.sendResult || { status: "sent", message: MESSAGE };
        },
        async listConversations(...args) {
            calls.listConversations.push(args);
            return [{ id_conversation: "c1", ...PEER, last_content: "Hola" }];
        },
        async countConversations() {
            return 1;
        },
        async listThreadMessages(...args) {
            calls.listThreadMessages.push(args);
            return [MESSAGE];
        },
        async countThreadMessages() {
            return 1;
        }
    };
}

function createMockRealtime() {
    const calls = [];
    return {
        calls,
        publishToUsers(userIds, payload) {
            calls.push({ userIds, payload });
        }
    };
}

async function withMessagesServer(messagesRepository, realtime, callback) {
    const app = createApp({
        videogameRepository: { async findPublicVideogames() { return []; } },
        authRepository: createMockAuthRepository(),
        messagesRepository,
        messageHub: realtime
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

function request(baseUrl, path, options = {}) {
    return fetch(`${baseUrl}${path}`, {
        ...options,
        headers: {
            Cookie: SESSION_COOKIE,
            "Content-Type": "application/json",
            ...options.headers
        }
    });
}

function postMessage(baseUrl, body) {
    return request(baseUrl, "/api/messages", {
        method: "POST",
        body: JSON.stringify(body)
    });
}

describe("messagesRouter", () => {
    it("should return 401 when the request has no session cookie", async () => {
        await withMessagesServer(
            createMockMessagesRepository(),
            createMockRealtime(),
            async (baseUrl) => {
                const response = await fetch(`${baseUrl}/api/messages/conversations`);
                assert.deepEqual(
                    { status: response.status, body: await response.json() },
                    { status: 401, body: { error: "Authentication required" } }
                );
            }
        );
    });

    it("should return 400 when the conversation pagination is invalid", async () => {
        await withMessagesServer(
            createMockMessagesRepository(),
            createMockRealtime(),
            async (baseUrl) => {
                const response = await request(
                    baseUrl,
                    "/api/messages/conversations?limit=abc"
                );
                assert.deepEqual(
                    { status: response.status, body: await response.json() },
                    { status: 400, body: { error: "Invalid pagination" } }
                );
            }
        );
    });

    it("should clamp conversation pagination to the maximum page size", async () => {
        const repository = createMockMessagesRepository();
        await withMessagesServer(repository, createMockRealtime(), async (baseUrl) => {
            const response = await request(
                baseUrl,
                "/api/messages/conversations?limit=51&offset=2"
            );
            const body = await response.json();
            assert.deepEqual(
                {
                    status: response.status,
                    body,
                    query: repository.calls.listConversations[0]
                },
                {
                    status: 200,
                    body: {
                        conversations: [{ id_conversation: "c1", ...PEER, last_content: "Hola" }],
                        total: 1,
                        limit: 50,
                        offset: 2
                    },
                    query: [VIEWER_ID, 50, 2]
                }
            );
        });
    });

    it("should return 200 with the visible conversations and total", async () => {
        await withMessagesServer(
            createMockMessagesRepository(),
            createMockRealtime(),
            async (baseUrl) => {
                const response = await request(baseUrl, "/api/messages/conversations");
                const body = await response.json();
                assert.deepEqual(
                    { status: response.status, body },
                    {
                        status: 200,
                        body: {
                            conversations: [{
                                id_conversation: "c1",
                                ...PEER,
                                last_content: "Hola"
                            }],
                            total: 1,
                            limit: 20,
                            offset: 0
                        }
                    }
                );
            }
        );
    });

    it("should return 404 for a thread whose peer is hidden by a block", async () => {
        await withMessagesServer(
            createMockMessagesRepository(),
            createMockRealtime(),
            async (baseUrl) => {
                const response = await request(baseUrl, `/api/messages/users/${HIDDEN_ID}`);
                assert.deepEqual(
                    { status: response.status, body: await response.json() },
                    { status: 404, body: { error: "User not found" } }
                );
            }
        );
    });

    it("should return 200 with the peer and the messages when the thread is visible", async () => {
        await withMessagesServer(
            createMockMessagesRepository(),
            createMockRealtime(),
            async (baseUrl) => {
                const response = await request(baseUrl, `/api/messages/users/${PEER_ID}`);
                const body = await response.json();
                assert.deepEqual(
                    { status: response.status, body },
                    {
                        status: 200,
                        body: {
                            peer: PEER,
                            messages: [MESSAGE],
                            total: 1,
                            limit: 30,
                            offset: 0
                        }
                    }
                );
            }
        );
    });

    it("should clamp thread pagination to the maximum page size", async () => {
        const repository = createMockMessagesRepository();
        await withMessagesServer(repository, createMockRealtime(), async (baseUrl) => {
            const response = await request(
                baseUrl,
                `/api/messages/users/${PEER_ID}?limit=101&offset=3`
            );
            const body = await response.json();
            assert.deepEqual(
                {
                    status: response.status,
                    body: { total: body.total, limit: body.limit, offset: body.offset },
                    query: repository.calls.listThreadMessages[0]
                },
                {
                    status: 200,
                    body: { total: 1, limit: 100, offset: 3 },
                    query: [VIEWER_ID, PEER_ID, 100, 3]
                }
            );
        });
    });

    it("should return 400 when the recipient id is not a uuid", async () => {
        await withMessagesServer(
            createMockMessagesRepository(),
            createMockRealtime(),
            async (baseUrl) => {
                const response = await postMessage(
                    baseUrl,
                    { recipientId: "ana", content: "Hola" }
                );
                assert.deepEqual(
                    { status: response.status, body: await response.json() },
                    { status: 400, body: { error: "Invalid message" } }
                );
            }
        );
    });

    it("should return 400 when the content is blank", async () => {
        await withMessagesServer(
            createMockMessagesRepository(),
            createMockRealtime(),
            async (baseUrl) => {
                const response = await postMessage(
                    baseUrl,
                    { recipientId: PEER_ID, content: "   " }
                );
                assert.deepEqual(
                    { status: response.status, body: await response.json() },
                    { status: 400, body: { error: "Invalid message" } }
                );
            }
        );
    });

    it("should return 400 when the content exceeds 300 words", async () => {
        const content = Array.from({ length: 301 }, () => "juego").join(" ");
        await withMessagesServer(
            createMockMessagesRepository(),
            createMockRealtime(),
            async (baseUrl) => {
                const response = await postMessage(
                    baseUrl,
                    { recipientId: PEER_ID, content }
                );
                assert.deepEqual(
                    { status: response.status, body: await response.json() },
                    { status: 400, body: { error: "Invalid message" } }
                );
            }
        );
    });

    it("should accept a message containing exactly 300 words", async () => {
        const content = Array.from({ length: 300 }, () => "juego").join(" ");
        const repository = createMockMessagesRepository();
        const realtime = createMockRealtime();
        await withMessagesServer(repository, realtime, async (baseUrl) => {
            const response = await postMessage(baseUrl, { recipientId: PEER_ID, content });
            assert.deepEqual(
                {
                    status: response.status,
                    sentContent: repository.calls.sendMessage[0]?.[2],
                    eventCount: realtime.calls.length
                },
                { status: 201, sentContent: content, eventCount: 1 }
            );
        });
    });

    it("should return 400 when the sender targets their own account", async () => {
        await withMessagesServer(
            createMockMessagesRepository(),
            createMockRealtime(),
            async (baseUrl) => {
                const response = await postMessage(
                    baseUrl,
                    { recipientId: VIEWER_ID, content: "Hola" }
                );
                assert.deepEqual(
                    { status: response.status, body: await response.json() },
                    { status: 400, body: { error: "A user cannot message themselves" } }
                );
            }
        );
    });

    it("should reject invalid message fields without calling the repository", async () => {
        const repository = createMockMessagesRepository();
        await withMessagesServer(repository, createMockRealtime(), async (baseUrl) => {
            const responses = await Promise.all([
                postMessage(baseUrl, {}),
                postMessage(baseUrl, { recipientId: PEER_ID, content: 42 })
            ]);
            assert.deepEqual(
                {
                    statuses: responses.map((response) => response.status),
                    sendCalls: repository.calls.sendMessage.length
                },
                { statuses: [400, 400], sendCalls: 0 }
            );
        });
    });

    it("should return 201 with the stored message when the send succeeds", async () => {
        await withMessagesServer(
            createMockMessagesRepository(),
            createMockRealtime(),
            async (baseUrl) => {
                const response = await postMessage(
                    baseUrl,
                    { recipientId: PEER_ID, content: " Hola " }
                );
                const body = await response.json();
                assert.deepEqual(
                    { status: response.status, body },
                    { status: 201, body: { message: MESSAGE } }
                );
            }
        );
    });

    it("should publish the message to both participants when the send succeeds", async () => {
        const realtime = createMockRealtime();
        await withMessagesServer(createMockMessagesRepository(), realtime, async (baseUrl) => {
            const response = await postMessage(baseUrl, {
                recipientId: PEER_ID,
                content: "Hola"
            });
            assert.deepEqual(
                {
                    status: response.status,
                    event: realtime.calls[0]
                },
                {
                    status: 201,
                    event: {
                        userIds: [VIEWER_ID, PEER_ID],
                        payload: { type: "message.created", message: MESSAGE }
                    }
                }
            );
        });
    });

    it("should return 403 when the send needs a mutual follow that does not exist", async () => {
        const repository = createMockMessagesRepository({
            sendResult: { status: "follow_required" }
        });
        await withMessagesServer(repository, createMockRealtime(), async (baseUrl) => {
            const response = await postMessage(baseUrl, { recipientId: PEER_ID, content: "Hola" });
            assert.deepEqual(
                { status: response.status, body: await response.json() },
                {
                    status: 403,
                    body: { error: "Mutual follow required to message this account" }
                }
            );
        });
    });

    it("should return 404 when the recipient is unavailable for messages", async () => {
        const repository = createMockMessagesRepository({
            sendResult: { status: "unavailable" }
        });
        await withMessagesServer(repository, createMockRealtime(), async (baseUrl) => {
            const response = await postMessage(baseUrl, { recipientId: PEER_ID, content: "Hola" });
            assert.deepEqual(
                { status: response.status, body: await response.json() },
                { status: 404, body: { error: "Recipient not available" } }
            );
        });
    });

    it("should return 400 with the moderation error key when the content is blocked", async () => {
        const realtime = createMockRealtime();
        const repository = createMockMessagesRepository();
        await withMessagesServer(repository, realtime, async (baseUrl) => {
            const response = await postMessage(baseUrl, {
                recipientId: PEER_ID,
                content: "hablamos de pedofilia"
            });
            const body = await response.json();

            assert.deepEqual(
                {
                    status: response.status,
                    body,
                    sendCalls: repository.calls.sendMessage.length,
                    events: realtime.calls
                },
                {
                    status: 400,
                    body: {
                        error: INAPPROPRIATE_CONTENT_MESSAGE,
                        errorKey: INAPPROPRIATE_CONTENT_ERROR_KEY
                    },
                    sendCalls: 0,
                    events: []
                }
            );
        });
    });

    it("should return 400 when the blocked term is hidden with separated letters", async () => {
        const repository = createMockMessagesRepository();
        const realtime = createMockRealtime();
        await withMessagesServer(repository, realtime, async (baseUrl) => {
            const response = await postMessage(baseUrl, {
                recipientId: PEER_ID,
                content: "p.e.d.o.f.i.l.i.a"
            });
            assert.deepEqual(
                {
                    status: response.status,
                    body: await response.json(),
                    sendCalls: repository.calls.sendMessage.length,
                    events: realtime.calls
                },
                {
                    status: 400,
                    body: {
                        error: INAPPROPRIATE_CONTENT_MESSAGE,
                        errorKey: INAPPROPRIATE_CONTENT_ERROR_KEY
                    },
                    sendCalls: 0,
                    events: []
                }
            );
        });
    });

    it("should store the message when the content is only flagged", async () => {
        const repository = createMockMessagesRepository();
        const realtime = createMockRealtime();
        await withMessagesServer(repository, realtime, async (baseUrl) => {
            const response = await postMessage(baseUrl, {
                recipientId: PEER_ID,
                content: "eres un idiota"
            });
            assert.deepEqual(
                { status: response.status, sendCalls: repository.calls.sendMessage.length },
                { status: 201, sendCalls: 1 }
            );
        });
    });

    it("should return the format error when a blocked message also exceeds 300 words", async () => {
        const content = Array.from({ length: 301 }, () => "pedofilia").join(" ");
        const repository = createMockMessagesRepository();
        const realtime = createMockRealtime();
        await withMessagesServer(repository, realtime, async (baseUrl) => {
            const response = await postMessage(baseUrl, { recipientId: PEER_ID, content });
            const body = await response.json();

            assert.deepEqual(
                { status: response.status, body },
                { status: 400, body: { error: "Invalid message" } }
            );
        });
    });

    it("should return a safe server error when sending throws", async () => {
        const repository = createMockMessagesRepository({ sendError: true });
        const realtime = createMockRealtime();
        await withMessagesServer(repository, realtime, async (baseUrl) => {
            const response = await postMessage(baseUrl, {
                recipientId: PEER_ID,
                content: "Hola"
            });
            assert.deepEqual(
                {
                    status: response.status,
                    body: await response.json(),
                    events: realtime.calls
                },
                {
                    status: 500,
                    body: { error: "Internal server error" },
                    events: []
                }
            );
        });
    });

    it("should create independent messages for identical submissions", async () => {
        let sendCount = 0;
        const messages = [
            { ...MESSAGE, id_message: "first-message" },
            { ...MESSAGE, id_message: "second-message" }
        ];
        const repository = createMockMessagesRepository({
            async sendMessage(...args) {
                const message = messages[sendCount];
                sendCount += 1;
                return { status: "sent", message };
            }
        });
        const realtime = createMockRealtime();
        await withMessagesServer(repository, realtime, async (baseUrl) => {
            const first = await postMessage(baseUrl, { recipientId: PEER_ID, content: "Hola" });
            const second = await postMessage(baseUrl, { recipientId: PEER_ID, content: "Hola" });
            assert.deepEqual(
                {
                    statuses: [first.status, second.status],
                    messageIds: realtime.calls.map((call) => call.payload.message.id_message),
                    sendCount: repository.calls.sendMessage.length
                },
                {
                    statuses: [201, 201],
                    messageIds: ["first-message", "second-message"],
                    sendCount: 2
                }
            );
        });
    });

    it("should reject repeated message submissions without further writes or events", async () => {
        const repository = createMockMessagesRepository();
        const realtime = createMockRealtime();
        await withMessagesServer(repository, realtime, async (baseUrl) => {
            const responses = await Promise.all([
                postMessage(baseUrl, { recipientId: PEER_ID, content: "Hola a todos" }),
                postMessage(baseUrl, { recipientId: PEER_ID, content: "Hola a todos" }),
                postMessage(baseUrl, { recipientId: PEER_ID, content: "Hola a todos" })
            ]);
            assert.deepEqual(
                {
                    statuses: responses.map((response) => response.status),
                    writeCount: repository.calls.sendMessage.length,
                    eventCount: realtime.calls.length
                },
                { statuses: [201, 201, 429], writeCount: 2, eventCount: 2 }
            );
        });
    });
});

function createFakeMessagePrisma(overrides = {}) {
    const prisma = {
        user: {
            async findUnique() {
                return { is_private: false, account_status: "ACTIVE" };
            }
        },
        blocks: {
            async findFirst() {
                return null;
            }
        },
        follows: {
            async findUnique() {
                return null;
            }
        },
        conversation: {
            async upsert() {
                return { id_conversation: "conversation-id" };
            }
        },
        message: {
            async create(args) {
                return { id_message: args.data.id_message, content: args.data.content };
            }
        },
        async $queryRaw() {
            return [];
        }
    };

    for (const [model, methods] of Object.entries(overrides)) {
        if (model === "$queryRaw") {
            prisma.$queryRaw = methods;
        } else {
            prisma[model] = { ...prisma[model], ...methods };
        }
    }
    prisma.$transaction = async (work) => work(prisma);
    return prisma;
}

describe("messagesRepository", () => {
    it("should require mutual follow when the recipient account is private", async () => {
        let conversationCreateCount = 0;
        const prisma = createFakeMessagePrisma({
            user: {
                async findUnique({ where }) {
                    if (where.id_user === PEER_ID) {
                        return { is_private: true, account_status: "ACTIVE" };
                    }
                    return { is_private: false, account_status: "ACTIVE" };
                }
            },
            conversation: {
                async upsert() {
                    conversationCreateCount += 1;
                    return { id_conversation: "unexpected" };
                }
            }
        });

        const result = await createMessagesRepository(prisma)
            .sendMessage(VIEWER_ID, PEER_ID, "hola");

        assert.deepEqual(
            { result, conversationCreateCount },
            { result: { status: "follow_required" }, conversationCreateCount: 0 }
        );
    });

    it("should reject sends to a blocked recipient", async () => {
        let messageCreateCount = 0;
        const prisma = createFakeMessagePrisma({
            blocks: {
                async findFirst() {
                    return { id_blocker: PEER_ID };
                }
            },
            message: {
                async create() {
                    messageCreateCount += 1;
                    return { id_message: MESSAGE_ID };
                }
            }
        });

        const result = await createMessagesRepository(prisma)
            .sendMessage(VIEWER_ID, PEER_ID, "hola");

        assert.deepEqual(
            { result, messageCreateCount },
            { result: { status: "unavailable" }, messageCreateCount: 0 }
        );
    });

    it("should store an allowed message in the ordered pair conversation", async () => {
        const upserts = [];
        const messages = [];
        const prisma = createFakeMessagePrisma({
            conversation: {
                async upsert(args) {
                    upserts.push(args);
                    return { id_conversation: "conversation-id" };
                }
            },
            message: {
                async create(args) {
                    messages.push(args);
                    return { id_message: args.data.id_message, content: args.data.content };
                }
            }
        });

        const result = await createMessagesRepository(prisma)
            .sendMessage(VIEWER_ID, PEER_ID, "hola");

        assert.deepEqual(
            {
                result,
                conversationPair: upserts[0].where.id_user_1_id_user_2,
                messageData: messages[0].data
            },
            {
                result: {
                    status: "sent",
                    message: { id_message: messages[0].data.id_message, content: "hola" }
                },
                conversationPair: { id_user_1: VIEWER_ID, id_user_2: PEER_ID },
                messageData: {
                    id_message: messages[0].data.id_message,
                    id_conversation: "conversation-id",
                    id_sender: VIEWER_ID,
                    id_recipient: PEER_ID,
                    content: "hola"
                }
            }
        );
    });

    it("should return thread messages oldest first for the ordered pair", async () => {
        const queries = [];
        const newer = { id_message: "m2", sent_at: new Date("2026-01-02T00:00:00.000Z") };
        const older = { id_message: "m1", sent_at: new Date("2026-01-01T00:00:00.000Z") };
        const prisma = createFakeMessagePrisma({
            message: {
                async findMany(args) {
                    queries.push(args);
                    return [newer, older];
                }
            }
        });

        const messages = await createMessagesRepository(prisma)
            .listThreadMessages(PEER_ID, VIEWER_ID, 2, 0);

        assert.deepEqual(
            { messages, where: queries[0].where, orderBy: queries[0].orderBy },
            {
                messages: [older, newer],
                where: { Conversation: { id_user_1: VIEWER_ID, id_user_2: PEER_ID } },
                orderBy: [{ sent_at: "desc" }, { id_message: "desc" }]
            }
        );
    });

    it("should list conversations with the peer and sort them by the latest message", async () => {
        const older = {
            id_conversation: "c-old",
            id_user_1: VIEWER_ID,
            User_Conversation_id_user_1ToUser: { id_user: VIEWER_ID, username: "viewer" },
            User_Conversation_id_user_2ToUser: { id_user: PEER_ID, username: "peer" },
            Message: [{
                id_sender: VIEWER_ID,
                content: "old",
                sent_at: new Date("2026-01-01T00:00:00.000Z")
            }]
        };
        const newer = {
            id_conversation: "c-new",
            id_user_1: "00000000-0000-4000-8000-000000000009",
            User_Conversation_id_user_1ToUser: {
                id_user: "00000000-0000-4000-8000-000000000009",
                username: "third"
            },
            User_Conversation_id_user_2ToUser: { id_user: VIEWER_ID, username: "viewer" },
            Message: [{
                id_sender: "00000000-0000-4000-8000-000000000009",
                content: "new",
                sent_at: new Date("2026-01-03T00:00:00.000Z")
            }]
        };
        const prisma = createFakeMessagePrisma({
            conversation: {
                async findMany() {
                    return [older, newer];
                }
            }
        });

        const inbox = await createMessagesRepository(prisma).listConversations(VIEWER_ID, 20, 0);

        assert.deepEqual(
            inbox.map(({ id_conversation, username, last_content }) => ({
                id_conversation,
                username,
                last_content
            })),
            [
                { id_conversation: "c-new", username: "third", last_content: "new" },
                { id_conversation: "c-old", username: "peer", last_content: "old" }
            ]
        );
    });

    it("should allow a private recipient when follow is mutual", async () => {
        const messageWrites = [];
        const prisma = createFakeMessagePrisma({
            user: {
                async findUnique({ where }) {
                    return {
                        is_private: where.id_user === PEER_ID,
                        account_status: "ACTIVE"
                    };
                }
            },
            follows: {
                async findUnique() {
                    return { id_follower: VIEWER_ID };
                }
            },
            message: {
                async create(args) {
                    messageWrites.push(args.data);
                    return { id_message: args.data.id_message, content: args.data.content };
                }
            }
        });

        const result = await createMessagesRepository(prisma)
            .sendMessage(VIEWER_ID, PEER_ID, "hola");

        assert.deepEqual(
            {
                status: result.status,
                content: result.message?.content,
                writes: messageWrites.length
            },
            { status: "sent", content: "hola", writes: 1 }
        );
    });

    it("should propagate unexpected transaction errors when sending a message", async () => {
        const prisma = createFakeMessagePrisma({
            $queryRaw: async () => {
                throw new Error("Database unavailable");
            }
        });

        await assert.rejects(
            createMessagesRepository(prisma).sendMessage(VIEWER_ID, PEER_ID, "hola"),
            /Database unavailable/
        );
    });
});
