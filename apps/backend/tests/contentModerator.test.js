const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const {
    MODERATION_ACTIONS,
    MODERATION_SEVERITIES,
    AUTO_MOD_PREFIX,
    INAPPROPRIATE_CONTENT_ERROR_KEY,
    INAPPROPRIATE_CONTENT_MESSAGE,
    normalizeText,
    analyzeContent,
    buildAutoModerationReportDescription,
    createAutoReportHelper
} = require("../src/moderation/contentModerator");

const REPORTER_ID = "11111111-1111-4111-8111-111111111111";
const CONTENT_ID = "22222222-2222-4222-8222-222222222222";

describe("contentModerator constants", () => {
    it("should export expected moderation constants when loaded", () => {
        assert.deepEqual(MODERATION_ACTIONS, {
            ALLOW: "ALLOW",
            FLAG: "FLAG",
            BLOCK: "BLOCK"
        });
        assert.deepEqual(MODERATION_SEVERITIES, {
            NONE: "NONE",
            MEDIUM: "MEDIUM",
            HIGH: "HIGH"
        });
        assert.equal(AUTO_MOD_PREFIX, "[AUTO-MOD]");
        assert.equal(INAPPROPRIATE_CONTENT_ERROR_KEY, "inappropriateContent");
        assert.equal(INAPPROPRIATE_CONTENT_MESSAGE, "Content violates community guidelines");
    });
});

describe("normalizeText", () => {
    it("should return empty string when input is not a string", () => {
        assert.equal(normalizeText(null), "");
        assert.equal(normalizeText(undefined), "");
        assert.equal(normalizeText(12345), "");
        assert.equal(normalizeText({}), "");
    });

    it("should lowercase and remove diacritics when text has accents", () => {
        assert.equal(normalizeText("Estúpido ÁÉÍÓÚ Ñandú"), "estupido aeiou nandu");
    });

    it("should decode common leetspeak when obfuscated characters are used", () => {
        assert.equal(normalizeText("p3nd3j0"), "pendejo");
        assert.equal(normalizeText("pu70"), "puto");
        assert.equal(normalizeText("m@r1c0n"), "maricon");
        assert.equal(normalizeText("$h!7"), "shit");
        assert.equal(normalizeText("455h0l3"), "asshole");
        assert.equal(normalizeText("Hola mundo!"), "hola mundo!");
    });

    it("should collapse repeated letters and separated letters when evading filters", () => {
        assert.equal(normalizeText("puuuuutoooo"), "puto");
        assert.equal(normalizeText("p.u.t.o"), "puto");
        assert.equal(normalizeText("p_u_t_o"), "puto");
        assert.equal(normalizeText("f-u-c-k"), "fuck");
        assert.equal(normalizeText("p u t o"), "puto");
        assert.equal(normalizeText("f - u - c - k"), "fuck");
    });

    it("should replace underscores with spaces after joining separated letters", () => {
        assert.equal(normalizeText("fuck_you"), "fuck you");
        assert.equal(normalizeText("el_pendejo"), "el pendejo");
        assert.equal(normalizeText("puto_123"), "puto i2e");
        assert.equal(normalizeText("_nazi_"), "nazi");
        assert.equal(normalizeText("kys_now"), "kys now");
        assert.equal(normalizeText("p3nd3j0_99"), "pendejo 99");
    });
});

describe("analyzeContent — ALLOW", () => {
    it("should return ALLOW when input is empty, null, or invalid", () => {
        const expected = {
            action: "ALLOW",
            severity: "NONE",
            reason: null,
            matchedRules: [],
            summary: ""
        };

        assert.deepEqual(analyzeContent(""), expected);
        assert.deepEqual(analyzeContent("   \t\n  "), expected);
        assert.deepEqual(analyzeContent(null), expected);
        assert.deepEqual(analyzeContent(undefined), expected);
        assert.deepEqual(analyzeContent(42), expected);
        assert.deepEqual(analyzeContent([]), expected);
        assert.deepEqual(analyzeContent([{ field: "bio", text: "   " }, null]), expected);
    });

    it("should return ALLOW when text contains legitimate gaming vocabulary", () => {
        const gamerPhrases = [
            "kill the boss",
            "shooter",
            "assassin",
            "hell",
            "diablo",
            "doom",
            "mortal kombat",
            "counter-strike",
            "headshot",
            "scunthorpe",
            "classic",
            "pass",
            "Let's kill the boss in Diablo tonight and play Counter-Strike shooter mode!",
            "Busco squad para Mortal Kombat, Doom y Assassin's Creed. Classic headshot pass.",
            "GG EZ WIN! Level 455 tank looking for co-op raid at 7pm.",
            "Check https://example.com/guide and https://example.com/build for tips",
            "That boss fight was crazyyyyyy fun",
            "all lowercase gaming message with more than twenty letters"
        ];

        gamerPhrases.forEach((phrase) => {
            const result = analyzeContent(phrase);
            assert.equal(result.action, "ALLOW", `Expected ALLOW for "${phrase}"`);
            assert.equal(result.severity, "NONE");
            assert.equal(result.reason, null);
            assert.deepEqual(result.matchedRules, []);
            assert.equal(result.summary, "");
        });
    });

    it("should return ALLOW when gaming messages with URLs use slang or game terms", () => {
        const legitimateUrlMessages = [
            "Mira este video, soy un crack https://youtu.be/abc",
            "Watch this cracked player https://clips.twitch.tv/abc",
            "Best Elden Ring Torrent jumps https://eldenring.wiki.fextralife.com/Torrent",
            "Guia pirata Sea of Thieves https://example.com/sot"
        ];

        legitimateUrlMessages.forEach((phrase) => {
            const result = analyzeContent(phrase);
            assert.equal(result.action, "ALLOW", `Expected ALLOW for "${phrase}"`);
            assert.equal(result.severity, "NONE");
            assert.equal(result.reason, null);
            assert.deepEqual(result.matchedRules, []);
        });
    });

    it("should return ALLOW when common Spanish nickname Kike appears", () => {
        const messageResult = analyzeContent("Hola soy Kike");
        assert.equal(messageResult.action, "ALLOW");
        assert.equal(messageResult.severity, "NONE");
        assert.equal(messageResult.reason, null);

        const profileResult = analyzeContent([
            { field: "visibleName", text: "Kike Martinez" }
        ]);
        assert.equal(profileResult.action, "ALLOW");
        assert.equal(profileResult.severity, "NONE");
        assert.equal(profileResult.reason, null);
    });

    it("should return ALLOW when digits, separators, or spaces repeat seven or more times", () => {
        const benignRepetitions = [
            "Score: 10000000",
            "--------",
            "Hello        world"
        ];

        benignRepetitions.forEach((text) => {
            const result = analyzeContent(text);
            assert.equal(result.action, "ALLOW", `Expected ALLOW for "${text}"`);
            assert.equal(result.severity, "NONE");
            assert.equal(result.reason, null);
            assert.deepEqual(result.matchedRules, []);
        });
    });
});

describe("analyzeContent — BLOCK (HIGH)", () => {
    it("should return BLOCK with TOXICITY when severe Spanish or English slurs appear", () => {
        const severeTexts = [
            "Eres un puto tramposo",
            "Hijo de puta dejame jugar",
            "Maldito pendejo",
            "Cierra la boca maricon",
            "Go fuck yourself right now",
            "You are such a bitch",
            "Shut it asshole",
            "Typical nazi propaganda"
        ];

        severeTexts.forEach((text) => {
            const result = analyzeContent(text);
            assert.equal(result.action, "BLOCK", `Expected BLOCK for "${text}"`);
            assert.equal(result.severity, "HIGH");
            assert.equal(result.reason, "TOXICITY");
            assert.ok(result.matchedRules.includes("severe_toxicity"));
            assert.ok(result.summary.length > 0);
        });
    });

    it("should return BLOCK with TOXICITY when severe threats or self-harm appear", () => {
        const threatTexts = [
            "Just kill yourself already",
            "kys nobody wants you here",
            "I will kill you after this match",
            "Te voy a matar si pierdes",
            "Mátate de una vez"
        ];

        threatTexts.forEach((text) => {
            const result = analyzeContent(text);
            assert.equal(result.action, "BLOCK", `Expected BLOCK for "${text}"`);
            assert.equal(result.severity, "HIGH");
            assert.equal(result.reason, "TOXICITY");
            assert.ok(result.matchedRules.includes("severe_threat"));
        });
    });

    it("should return BLOCK with INAPPROPRIATE when explicit sexual content appears", () => {
        const inappropriateTexts = [
            "Mira estos videos porno gratis",
            "Vendo nudes por mensaje privado",
            "Watch hardcore pornography here",
            "Sharing child porn links"
        ];

        inappropriateTexts.forEach((text) => {
            const result = analyzeContent(text);
            assert.equal(result.action, "BLOCK", `Expected BLOCK for "${text}"`);
            assert.equal(result.severity, "HIGH");
            assert.equal(result.reason, "INAPPROPRIATE");
            assert.ok(result.matchedRules.includes("severe_inappropriate"));
        });
    });

    it("should return BLOCK with PIRACY when piracy links or distribution appear", () => {
        const piracyTexts = [
            "magnet:?xt=urn:btih:0123456789abcdef0123456789abcdef01234567",
            "Descarga el juego desde fitgirl-repacks ahora",
            "Descargar crack para el juego completo",
            "Download cracked game here: https://warez.example.com/file",
            "Enlace de torrent ilegal para todos"
        ];

        piracyTexts.forEach((text) => {
            const result = analyzeContent(text);
            assert.equal(result.action, "BLOCK", `Expected BLOCK for "${text}"`);
            assert.equal(result.severity, "HIGH");
            assert.equal(result.reason, "PIRACY");
            assert.ok(result.matchedRules.includes("piracy_link"));
        });
    });

    it("should return BLOCK with PIRACY when unambiguous piracy terms accompany a URL", () => {
        const piracyUrlTexts = [
            "Juego crackeado aqui https://example.com/game",
            "Full repack link https://example.com/dl",
            "Get serial keygen at https://example.com/key",
            "Free crack available at https://example.com/file",
            "Juego pirateado en https://example.com/v1",
            "Pirated build https://example.com/build",
            "Warez mirror https://example.com/mirror"
        ];

        piracyUrlTexts.forEach((text) => {
            const result = analyzeContent(text);
            assert.equal(result.action, "BLOCK", `Expected BLOCK for "${text}"`);
            assert.equal(result.severity, "HIGH");
            assert.equal(result.reason, "PIRACY");
            assert.ok(result.matchedRules.includes("piracy_link"));
        });
    });

    it("should return BLOCK when severe content uses anti-evasion tricks", () => {
        const evasiveTexts = [
            "Eres un púto",
            "p3nd3j0",
            "pu70",
            "4$$h0l3",
            "b!tch",
            "puuuuutoooo",
            "fuuuuuck",
            "assssshole",
            "p.u.t.o",
            "p_u_t_o",
            "f-u-c-k",
            "p u t o",
            "p.u.t.0",
            "k y s",
            "fuck_you",
            "el_pendejo",
            "puto_123",
            "_nazi_",
            "kys_now",
            "p3nd3j0_99"
        ];

        evasiveTexts.forEach((text) => {
            const result = analyzeContent(text);
            assert.equal(result.action, "BLOCK", `Expected BLOCK for "${text}"`);
            assert.equal(result.severity, "HIGH");
            assert.equal(result.reason, "TOXICITY");
        });
    });

    it("should omit raw matched slurs from matchedRules and summary when blocking", () => {
        const result = analyzeContent("You are a fucking asshole");
        assert.equal(result.action, "BLOCK");
        assert.ok(!result.matchedRules.join(" ").includes("fuck"));
        assert.ok(!result.summary.toLowerCase().includes("fuck"));
        assert.ok(!result.summary.toLowerCase().includes("asshole"));
    });
});

describe("analyzeContent — FLAG (MEDIUM)", () => {
    it("should return FLAG with TOXICITY when moderate insults appear", () => {
        const moderateTexts = [
            "Eres un idiota jugando support",
            "Qué estúpido movimiento",
            "Eres basura y tremendo manco",
            "Cállate imbécil",
            "Stop playing you noob",
            "Absolute trash loser",
            "Shut up pathetic teammate"
        ];

        moderateTexts.forEach((text) => {
            const result = analyzeContent(text);
            assert.equal(result.action, "FLAG", `Expected FLAG for "${text}"`);
            assert.equal(result.severity, "MEDIUM");
            assert.equal(result.reason, "TOXICITY");
            assert.ok(result.matchedRules.includes("moderate_toxicity"));
        });
    });

    it("should return FLAG with INAPPROPRIATE when non-explicit NSFW mentions appear", () => {
        const nsfwTexts = [
            "Entra al canal nsfw",
            "Suscribete a mi onlyfans",
            "Publico contenido +18 en mi perfil",
            "Mando pack xxx por DM",
            "Visita mi galeria xxx"
        ];

        nsfwTexts.forEach((text) => {
            const result = analyzeContent(text);
            assert.equal(result.action, "FLAG", `Expected FLAG for "${text}"`);
            assert.equal(result.severity, "MEDIUM");
            assert.equal(result.reason, "INAPPROPRIATE");
            assert.ok(result.matchedRules.includes("nsfw_mention"));
        });
    });

    it("should return FLAG with PIRACY when suspicious piracy mentions have no links", () => {
        const suspiciousPiracy = [
            "Alguien tiene crack gratis",
            "Donde consigo un juego pirata",
            "Regalo key gratis",
            "Looking for a free steam key",
            "Necesito el full crack"
        ];

        suspiciousPiracy.forEach((text) => {
            const result = analyzeContent(text);
            assert.equal(result.action, "FLAG", `Expected FLAG for "${text}"`);
            assert.equal(result.severity, "MEDIUM");
            assert.equal(result.reason, "PIRACY");
            assert.ok(result.matchedRules.includes("piracy_suspicious"));
        });
    });

    it("should return FLAG with SPAM when 3 or more URLs appear", () => {
        const text = "Visit https://a.test https://b.test and www.c.test now";
        const result = analyzeContent(text);

        assert.equal(result.action, "FLAG");
        assert.equal(result.severity, "MEDIUM");
        assert.equal(result.reason, "SPAM");
        assert.ok(result.matchedRules.includes("spam_urls"));
    });

    it("should return FLAG with SPAM when excessive uppercase is used", () => {
        const englishShout = "JOIN MY CLAN RIGHT NOW FOR DAILY MATCHES";
        const spanishShout = "ÚNETE A MI CLAN AHORA MISMO PARA PARTIDAS";

        [englishShout, spanishShout].forEach((text) => {
            const result = analyzeContent(text);
            assert.equal(result.action, "FLAG");
            assert.equal(result.severity, "MEDIUM");
            assert.equal(result.reason, "SPAM");
            assert.ok(result.matchedRules.includes("spam_caps"));
        });
    });

    it("should return FLAG with SPAM when 7 or more letters or bang/question marks repeat", () => {
        const repeatedTexts = [
            "Holaaaaaaaa equipo",
            "WHAT!!!!!!!",
            "Seriously???????"
        ];

        repeatedTexts.forEach((text) => {
            const result = analyzeContent(text);
            assert.equal(result.action, "FLAG", `Expected FLAG for "${text}"`);
            assert.equal(result.severity, "MEDIUM");
            assert.equal(result.reason, "SPAM");
            assert.ok(result.matchedRules.includes("spam_repetition"));
        });
    });

    it("should return FLAG with SPAM when phishing or scam phrases appear", () => {
        const phishingTexts = [
            "Claim your free nitro today",
            "Consigue nitro gratis aqui",
            "Gana dinero fácil desde casa",
            "Metodo de dinero facil garantizado",
            "Click here for rewards",
            "Haz clic aquí para entrar",
            "Use this promo code now",
            "Huge crypto giveaway live"
        ];

        phishingTexts.forEach((text) => {
            const result = analyzeContent(text);
            assert.equal(result.action, "FLAG", `Expected FLAG for "${text}"`);
            assert.equal(result.severity, "MEDIUM");
            assert.equal(result.reason, "SPAM");
            assert.ok(result.matchedRules.includes("spam_phishing"));
        });
    });
});

describe("analyzeContent — multi-field", () => {
    it("should prioritize BLOCK over FLAG when evaluating multiple fields", () => {
        const result = analyzeContent([
            { field: "visibleName", text: "Free nitro giveaway" },
            { field: "bio", text: "Eres un p.u.t.o tramposo" }
        ]);

        assert.equal(result.action, "BLOCK");
        assert.equal(result.severity, "HIGH");
        assert.equal(result.reason, "TOXICITY");
        assert.ok(result.matchedRules.includes("spam_phishing"));
        assert.ok(result.matchedRules.includes("severe_toxicity"));
        assert.ok(result.summary.includes("visibleName"));
        assert.ok(result.summary.includes("bio"));
    });

    it("should keep BLOCK when severe field precedes flagged field", () => {
        const magnetLink = "magnet:?xt=urn:btih:0123456789abcdef0123456789abcdef01234567";
        const result = analyzeContent([
            { field: "title", text: magnetLink },
            { field: "body", text: "you are a noob" }
        ]);

        assert.equal(result.action, "BLOCK");
        assert.equal(result.severity, "HIGH");
        assert.equal(result.reason, "PIRACY");
        assert.ok(result.matchedRules.includes("piracy_link"));
        assert.ok(result.matchedRules.includes("moderate_toxicity"));
    });

    it("should return ALLOW when all multi-field entries are clean", () => {
        const result = analyzeContent([
            { field: "visibleName", text: "ShadowAssassin" },
            { field: "bio", text: "Playing Diablo and Counter-Strike every weekend." }
        ]);

        assert.equal(result.action, "ALLOW");
        assert.equal(result.severity, "NONE");
        assert.equal(result.reason, null);
    });
});

describe("buildAutoModerationReportDescription", () => {
    it("should format description with prefix, context, reason, and rules when valid", () => {
        const description = buildAutoModerationReportDescription(
            { reason: "SPAM", matchedRules: ["spam_urls", "spam_caps"] },
            "post"
        );

        assert.ok(description.startsWith("[AUTO-MOD] "));
        assert.ok(description.includes("post"));
        assert.ok(description.includes("SPAM"));
        assert.ok(description.includes("spam_urls, spam_caps"));
        assert.ok(description.length <= 500);
    });

    it("should apply defaults when analysis or contextLabel are missing", () => {
        const description = buildAutoModerationReportDescription(null, "");

        assert.ok(description.startsWith("[AUTO-MOD] "));
        assert.ok(description.includes("content"));
        assert.ok(description.includes("INAPPROPRIATE"));
        assert.ok(description.includes("unspecified"));
    });

    it("should truncate cleanly to at most 500 characters when description is too long", () => {
        const longLabel = "x".repeat(480);
        const description = buildAutoModerationReportDescription(
            { reason: "TOXICITY", matchedRules: ["moderate_toxicity", "spam_caps"] },
            longLabel
        );

        assert.ok(description.startsWith("[AUTO-MOD] "));
        assert.equal(description.length, 500);
        assert.ok(description.endsWith("..."));
    });
});

describe("createAutoReportHelper", () => {
    it("should create a report with AUTO-MOD description when action is FLAG", async () => {
        const calls = [];
        const mockRepo = {
            async createReport(payload) {
                calls.push(payload);
                return { id_report: "rep-1", ...payload };
            }
        };
        const helper = createAutoReportHelper(mockRepo);
        const analysis = analyzeContent("Claim your free nitro right now");

        const report = await helper.recordFlaggedContent({
            reporterId: REPORTER_ID,
            contentType: "POST",
            reportedContentId: CONTENT_ID,
            analysis,
            contextLabel: "post"
        });

        assert.equal(calls.length, 1);
        assert.equal(report.id_report, "rep-1");
        assert.equal(calls[0].reporterId, REPORTER_ID);
        assert.equal(calls[0].contentType, "POST");
        assert.equal(calls[0].reportedContentId, CONTENT_ID);
        assert.equal(calls[0].reason, "SPAM");
        assert.ok(calls[0].description.startsWith("[AUTO-MOD] "));
    });

    it("should default reason to INAPPROPRIATE when flagged analysis lacks reason", async () => {
        const calls = [];
        const helper = createAutoReportHelper({
            async createReport(payload) {
                calls.push(payload);
                return payload;
            }
        });

        await helper.recordFlaggedContent({
            reporterId: REPORTER_ID,
            contentType: "COMMENT",
            reportedContentId: CONTENT_ID,
            analysis: { action: "FLAG", reason: null, matchedRules: ["custom_rule"] },
            contextLabel: "comment"
        });

        assert.equal(calls.length, 1);
        assert.equal(calls[0].reason, "INAPPROPRIATE");
    });

    it("should ignore non-FLAG analyses and missing repository when called", async () => {
        let called = false;
        const mockRepo = {
            async createReport() {
                called = true;
                return {};
            }
        };
        const helper = createAutoReportHelper(mockRepo);
        const emptyHelper = createAutoReportHelper(null);

        assert.equal(await helper.recordFlaggedContent(), null);
        assert.equal(
            await helper.recordFlaggedContent({
                reporterId: REPORTER_ID,
                contentType: "POST",
                reportedContentId: CONTENT_ID,
                analysis: analyzeContent("kill the boss")
            }),
            null
        );
        assert.equal(
            await helper.recordFlaggedContent({
                reporterId: REPORTER_ID,
                contentType: "POST",
                reportedContentId: CONTENT_ID,
                analysis: analyzeContent("fuck you")
            }),
            null
        );
        assert.equal(
            await emptyHelper.recordFlaggedContent({
                reporterId: REPORTER_ID,
                contentType: "POST",
                reportedContentId: CONTENT_ID,
                analysis: analyzeContent("free nitro")
            }),
            null
        );
        assert.equal(called, false);
    });

    it("should catch repository errors and return null when createReport rejects", async () => {
        const originalError = console.error;
        const logged = [];
        console.error = (...args) => {
            logged.push(args);
        };

        try {
            const helper = createAutoReportHelper({
                async createReport() {
                    throw new Error("Database failure");
                }
            });

            const result = await helper.recordFlaggedContent({
                reporterId: REPORTER_ID,
                contentType: "POST",
                reportedContentId: CONTENT_ID,
                analysis: analyzeContent("free nitro"),
                contextLabel: "post"
            });

            assert.equal(result, null);
            assert.equal(logged.length, 1);
        } finally {
            console.error = originalError;
        }
    });
});

describe("spam repetition, phishing links, and flood guard", () => {
    const {
        SPAM_DETECTED_ERROR_KEY,
        createSpamFloodGuard,
        rejectSpamFlood
    } = require("../src/moderation/moderationGuard");

    it("flags repeated consecutive words as spam_repeated_words", () => {
        const result = analyzeContent("compra compra compra compra compra");
        assert.equal(result.action, MODERATION_ACTIONS.FLAG);
        assert.equal(result.reason, "SPAM");
        assert.ok(result.matchedRules.includes("spam_repeated_words"));
    });

    it("blocks phishing phrases paired with a URL as spam_phishing_link", () => {
        const result = analyzeContent("Claim your free nitro at https://scam.example/claim");
        assert.equal(result.action, MODERATION_ACTIONS.BLOCK);
        assert.equal(result.reason, "SPAM");
        assert.ok(result.matchedRules.includes("spam_phishing_link"));
    });

    it("blocks duplicate submissions and rapid flooding with 429 spamDetected", () => {
        const guard = createSpamFloodGuard({ maxDuplicates: 2, maxSubmissions: 5, windowMs: 60000 });
        const userId = REPORTER_ID;

        const first = guard.checkAndRecord(userId, "posts", "GG everyone!");
        const second = guard.checkAndRecord(userId, "posts", "GG   everyone!");
        const third = guard.checkAndRecord(userId, "posts", "gg everyone!");
        assert.equal(first.blocked, false);
        assert.equal(second.blocked, false);
        assert.equal(third.blocked, true);
        assert.equal(third.reason, "duplicate_spam");

        let statusWritten = null;
        let jsonWritten = null;
        const mockRes = {
            status(code) {
                statusWritten = code;
                return this;
            },
            json(payload) {
                jsonWritten = payload;
            }
        };

        const wasRejected = rejectSpamFlood(mockRes, guard, userId, "posts", "gg everyone!");
        assert.equal(wasRejected, true);
        assert.equal(statusWritten, 429);
        assert.equal(jsonWritten.errorKey, SPAM_DETECTED_ERROR_KEY);
    });

    it("detects mixed repeated-letter evasion like assssshoooole", () => {
        const result = analyzeContent("You are an assssshoooole");
        assert.equal(result.action, "BLOCK");
    });
});
