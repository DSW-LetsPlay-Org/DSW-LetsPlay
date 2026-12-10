const MODERATION_ACTIONS = Object.freeze({
    ALLOW: "ALLOW",
    FLAG: "FLAG",
    BLOCK: "BLOCK"
});

const MODERATION_SEVERITIES = Object.freeze({
    NONE: "NONE",
    MEDIUM: "MEDIUM",
    HIGH: "HIGH"
});

const AUTO_MOD_PREFIX = "[AUTO-MOD]";
const INAPPROPRIATE_CONTENT_ERROR_KEY = "inappropriateContent";
const INAPPROPRIATE_CONTENT_MESSAGE = "Content violates community guidelines";

const SEVERITY_RANK = Object.freeze({
    [MODERATION_SEVERITIES.NONE]: 0,
    [MODERATION_SEVERITIES.MEDIUM]: 1,
    [MODERATION_SEVERITIES.HIGH]: 2
});

const SEVERITY_TO_ACTION = Object.freeze({
    [MODERATION_SEVERITIES.NONE]: MODERATION_ACTIONS.ALLOW,
    [MODERATION_SEVERITIES.MEDIUM]: MODERATION_ACTIONS.FLAG,
    [MODERATION_SEVERITIES.HIGH]: MODERATION_ACTIONS.BLOCK
});

const DEFAULT_REPORT_REASON = "INAPPROPRIATE";
const DEFAULT_CONTEXT_LABEL = "content";
const MAX_REPORT_DESCRIPTION_LENGTH = 500;
const TRUNCATION_SUFFIX = "...";
const MIN_SPAM_URL_COUNT = 3;
const MIN_CAPS_LETTER_COUNT = 20;
const MIN_CAPS_RATIO = 0.75;

const LEET_CHARACTER_MAP = Object.freeze({
    "0": "o",
    "1": "i",
    "3": "e",
    "4": "a",
    "5": "s",
    "7": "t",
    "@": "a",
    "$": "s"
});

const DIACRITICS_REGEX = /[\u0300-\u036f]/g;
const LEET_CHAR_REGEX = /[013457@$]/g;
const INLINE_BANG_REGEX = /!(?=[a-z0-9@$])|(?<=[.\-_*])!(?=[.\-_*])/g;
const PUNCT_SEPARATED_LETTERS_REGEX = /(?<![a-z])([a-z])(?:\s*[._\-*/\\|+~]\s*[a-z]){2,}(?![a-z])/g;
const SPACE_SEPARATED_LETTERS_REGEX = /(?<![a-z])([a-z])(?: [a-z]){2,}(?![a-z])/g;
const REPEATED_LETTERS_REGEX = /([a-z])\1{2,}/g;
const WHITESPACE_REGEX = /\s+/g;
const UNDERSCORE_REGEX = /_/g;
const URL_REGEX = /(?:https?:\/\/|www\.)[^\s]+/gi;
const LETTER_REGEX = /\p{L}/gu;
const UPPERCASE_LETTER_REGEX = /\p{Lu}/gu;
const EXTREME_REPETITION_REGEX = /(\p{L}|[!?])\1{6,}/u;
const REPEATED_WORD_SPAM_REGEX = /\b(\p{L}{2,})\b(?:\s+\1\b){4,}/iu;
const PIRACY_KEYWORD_REGEX =
    /\b(?:crackeado|warez|keygen|repack|pirateado|pirated|serial\s+keygen|free\s+crack)\b/i;

const SEVERE_TOXICITY_PATTERNS = [
    /\b(?:puto|putos|puta|putas|putito|putita|hijueputa|hijodeputa|hdp)\b/,
    /\b(?:hijo|hija|hijos|hijas)\s+de\s+puta\b/,
    /\b(?:pendejo|pendeja|pendejos|pendejas|maricon|maricones|marica|maricas|joto|jotos)\b/,
    /\b(?:cabron|cabrones|cabrona|cabronas|culero|culera|culeros|ojete|ojetes)\b/,
    /\b(?:chinga|chingar|chingada|chingado|chingatumadre|verga|malparido|malparida)\b/,
    /\b(?:chinga\s+tu\s+madre|concha\s+tu\s+madre|conchetumare|sudaca)\b/,
    /\b(?:indio|negro)\s+de\s+mierda\b/,
    /\b(?:nazi|nazis|neonazi|heil\s+hitler)\b/,
    /\b(?:fuck|fucker|fuckers|fucking|fucked|fucks|motherfucker|motherfuckers|motherfucking)\b/,
    /\b(?:cunt|cunts|bitch|bitches|whore|whores|slut|sluts|asshole|assholes|dickhead|dickheads)\b/,
    /\b(?:nigger|niggers|nigga|niggas|faggot|faggots|fag|fags|retard|retards|retarded)\b/,
    /\b(?:spic|wetback|tranny|chink)\b/
];

const SEVERE_THREAT_PATTERNS = [
    /\b(?:kill\s*yourself|go\s+kill\s*yourself|kys|commit\s+suicide|hang\s+yourself)\b/,
    /\b(?:slit\s+your\s+wrists|shoot\s+up\s+(?:a|the)\s+school|bomb\s+threat)\b/,
    /\b(?:matate|suicidate|ahorcate|quitate\s+la\s+vida|quitarte\s+la\s+vida|pegate\s+un\s+tiro)\b/,
    /\bi(?:\s+will|'ll)\s+(?:kill|murder|shoot|stab)\s+(?:you|your\s+family|everyone)\b/,
    /\bi(?:\s+am|'m)?\s+(?:going\s+to|gonna)\s+(?:kill|murder|shoot|stab)\s+you\b/,
    /\bi(?:\s+am|'m)?\s+(?:going\s+to|gonna)\s+(?:kill|murder|shoot|stab)\s+your\s+family\b/,
    /\bi(?:\s+am|'m)?\s+(?:going\s+to|gonna)\s+(?:kill|murder|shoot|stab)\s+everyone\b/,
    /\b(?:te\s+voy\s+a\s+matar|voy\s+a\s+matarte|te\s+matare|ojala\s+te\s+mueras|muerete)\b/,
    /\b(?:doxx?\s+(?:you|your)|voy\s+a\s+doxearte|te\s+voy\s+a\s+doxear)\b/
];

const SEVERE_INAPPROPRIATE_PATTERNS = [
    /\b(?:child\s+porn|cp\s+links?|pornografia\s+infantil|porno\s+infantil)\b/,
    /\b(?:pedofilia|pedophile|pedofilo|zoofilia|bestiality)\b/,
    /\b(?:porno|pornografia|pornography|porn\s+video|porn\s+link|pornhub|xvideos|xnxx|redtube)\b/,
    /\b(?:sexo\s+explicito|videos?\s+porno|packs?\s+porno|nudes?\s+gratis)\b/,
    /\b(?:envio\s+nudes|vendo\s+nudes|sell(?:ing)?\s+nudes)\b/,
    /\b(?:blowjob|handjob|gangbang|creampie|cumshot|deepthroat|masturbacion|masturbation)\b/,
    /\b(?:follando|cogerte|mamada|chupamela)\b/
];

const PIRACY_LINK_PLAIN_PATTERNS = [
    /magnet:\?xt=urn:btih:[a-z0-9]{16,}/i,
    /\b(?:thepiratebay|1337x\.to|fitgirl-repacks|skidrowreloaded)\b/i,
    /\b(?:igg-games|steamunlocked|oceanofgames)\b/i
];

const PIRACY_LINK_PHRASE_PATTERNS = [
    /\b(?:descarga(?:r)?|download|bajar)\s+(?:el\s+|de\s+)?(?:crack|crackeado|cracked|warez)\b/,
    /\b(?:descarga(?:r)?|download|bajar)\s+(?:el\s+)?juego\s+(?:crackeado|cracked|pirata)\b/,
    /\b(?:descarga(?:r)?|download|bajar)\s+(?:de\s+|del\s+)?(?:repack|torrent|keygen)\b/,
    /\b(?:link|enlace)\s+(?:de\s+|del\s+)?(?:repack|torrent|keygen)\b/,
    /\b(?:link|enlace)\s+(?:de\s+|del\s+)?(?:crack|crackeado|cracked|warez|juego\s+pirata)\b/,
    /\b(?:crack|keygen|warez|repack|torrent)\s+(?:download|descarga|link|enlace)\b/,
    /\b(?:torrent|torrents)\s+ilegal(?:es)?\b/,
    /\b(?:illegal|pirated)\s+(?:torrent|warez|crack)\s+(?:link|download)\b/
];

const MODERATE_TOXICITY_PATTERNS = [
    /\b(?:idiota|idiotas|estupido|estupida|estupidos|estupidas|imbecil|imbeciles)\b/,
    /\b(?:basura|manco|manca|mancos|callate|callense|patetico|patetica|perdedor|perdedora)\b/,
    /\b(?:inutil|inutiles|tarado|tarada|baboso|babosa|lloron|llorona|mierda)\b/,
    /\b(?:noob|noobs|trash|loser|losers|shut\s+up|pathetic|idiot|idiots|stupid|moron|morons)\b/,
    /\b(?:dumbass|worthless|garbage|stfu|gtfo|you\s+suck)\b/
];

const NSFW_MENTION_PATTERNS = [
    /\b(?:nsfw|onlyfans|only\s+fans|xxx|packs?\s+xxx)\b/,
    /\b(?:contenido\s+adulto|adult\s+content|mas\s+18)\b/,
    /\bcontenido\s*\+18\b/,
    /(?:^|[\s(])\+18(?=$|[\s),.!?:;])/,
    /\b18\+(?=$|[\s),.!?:;])/
];

const PIRACY_SUSPICIOUS_PATTERNS = [
    /\b(?:crack\s+gratis|juegos?\s+piratas?|keys?\s+gratis|free\s+steam\s+keys?)\b/,
    /\b(?:steam\s+keys?\s+gratis|full\s+crack|cracked\s+games?|free\s+game\s+keys?)\b/,
    /\b(?:piratear\s+juegos?|cuentas?\s+robadas?|stolen\s+accounts?|keygen)\b/
];

const SPAM_PHISHING_PATTERNS = [
    /\b(?:free\s+nitro|nitro\s+gratis|gana\s+dinero\s+facil|dinero\s+facil)\b/,
    /\b(?:click\s+here|haz\s+clics?\s+aqui|haz\s+click\s+aqui|promo\s+code)\b/,
    /\b(?:codigo\s+promocional\s+gratis|crypto\s+giveaway|free\s+robux|robux\s+gratis)\b/,
    /\b(?:free\s+v-?bucks|v-?bucks\s+gratis|pavos\s+gratis|airdrop\s+gratis|free\s+crypto)\b/,
    /\b(?:claim\s+your\s+prize|reclama\s+tu\s+premio)\b/
];

const PATTERN_RULES = Object.freeze([
    {
        code: "severe_toxicity",
        severity: MODERATION_SEVERITIES.HIGH,
        reason: "TOXICITY",
        patterns: SEVERE_TOXICITY_PATTERNS
    },
    {
        code: "severe_threat",
        severity: MODERATION_SEVERITIES.HIGH,
        reason: "TOXICITY",
        patterns: SEVERE_THREAT_PATTERNS
    },
    {
        code: "severe_inappropriate",
        severity: MODERATION_SEVERITIES.HIGH,
        reason: "INAPPROPRIATE",
        patterns: SEVERE_INAPPROPRIATE_PATTERNS
    },
    {
        code: "piracy_link",
        severity: MODERATION_SEVERITIES.HIGH,
        reason: "PIRACY",
        plainPatterns: PIRACY_LINK_PLAIN_PATTERNS,
        patterns: PIRACY_LINK_PHRASE_PATTERNS,
        checkPiracyUrl: true
    },
    {
        code: "moderate_toxicity",
        severity: MODERATION_SEVERITIES.MEDIUM,
        reason: "TOXICITY",
        patterns: MODERATE_TOXICITY_PATTERNS
    },
    {
        code: "nsfw_mention",
        severity: MODERATION_SEVERITIES.MEDIUM,
        reason: "INAPPROPRIATE",
        plainPatterns: NSFW_MENTION_PATTERNS,
        patterns: NSFW_MENTION_PATTERNS
    },
    {
        code: "piracy_suspicious",
        severity: MODERATION_SEVERITIES.MEDIUM,
        reason: "PIRACY",
        patterns: PIRACY_SUSPICIOUS_PATTERNS
    },
    {
        code: "spam_phishing",
        severity: MODERATION_SEVERITIES.MEDIUM,
        reason: "SPAM",
        patterns: SPAM_PHISHING_PATTERNS
    }
]);

function stripDiacritics(text) {
    return text.toLowerCase().normalize("NFD").replace(DIACRITICS_REGEX, "");
}

function decodeLeetspeak(text) {
    return text
        .replace(INLINE_BANG_REGEX, "i")
        .replace(LEET_CHAR_REGEX, (char) => LEET_CHARACTER_MAP[char]);
}

function joinSeparatedLetters(text) {
    return text
        .replace(PUNCT_SEPARATED_LETTERS_REGEX, (match) => match.replace(/[^a-z]/g, ""))
        .replace(SPACE_SEPARATED_LETTERS_REGEX, (match) => match.replace(/[^a-z]/g, ""));
}

function collapseWhitespace(text) {
    return text.replace(WHITESPACE_REGEX, " ").trim();
}

function buildTextVariants(rawText) {
    const plain = collapseWhitespace(stripDiacritics(rawText));
    const decoded = joinSeparatedLetters(decodeLeetspeak(plain)).replace(UNDERSCORE_REGEX, " ");
    const collapsedDouble = collapseWhitespace(decoded.replace(REPEATED_LETTERS_REGEX, "$1$1"));
    const collapsedSingle = collapseWhitespace(decoded.replace(REPEATED_LETTERS_REGEX, "$1"));
    const collapsedMixed = collapsedDouble.replace(/([aeiou])\1+/g, "$1");

    return {
        raw: rawText,
        plain,
        collapsedDouble,
        collapsedSingle,
        collapsedMixed
    };
}

/**
 * Normalizes text for deterministic moderation matching by lowercasing, stripping Unicode
 * diacritics, decoding common leetspeak, joining separated single letters, and collapsing
 * excessive repeated characters.
 *
 * @param {string} text - Raw input text.
 * @returns {string} Normalized text string, or an empty string for non-string inputs.
 */
function normalizeText(text) {
    if (typeof text !== "string") {
        return "";
    }

    return buildTextVariants(text).collapsedSingle;
}

function hasPiracyUrlCombination(plainText) {
    const urls = plainText.match(URL_REGEX);
    return Boolean(urls && urls.length > 0 && PIRACY_KEYWORD_REGEX.test(plainText));
}

function matchesAnyPattern(patterns, candidates) {
    return patterns.some((pattern) => candidates.some((candidate) => pattern.test(candidate)));
}

function ruleMatchesVariants(rule, variants) {
    if (rule.checkPiracyUrl && hasPiracyUrlCombination(variants.plain)) {
        return true;
    }

    if (rule.plainPatterns && matchesAnyPattern(rule.plainPatterns, [variants.plain])) {
        return true;
    }

    const candidates = [variants.plain, variants.collapsedDouble, variants.collapsedSingle, variants.collapsedMixed];
    return matchesAnyPattern(rule.patterns, candidates);
}

function hasExcessiveUppercase(rawText) {
    const letters = rawText.match(LETTER_REGEX);
    if (!letters || letters.length < MIN_CAPS_LETTER_COUNT) {
        return false;
    }

    const uppercaseLetters = rawText.match(UPPERCASE_LETTER_REGEX);
    const uppercaseCount = uppercaseLetters ? uppercaseLetters.length : 0;
    return uppercaseCount / letters.length >= MIN_CAPS_RATIO;
}

function evaluateSpamHeuristics(rawText) {
    const matches = [];
    const urls = rawText.match(URL_REGEX);

    if (urls && urls.length >= MIN_SPAM_URL_COUNT) {
        matches.push({ code: "spam_urls", severity: MODERATION_SEVERITIES.MEDIUM, reason: "SPAM" });
    }

    if (hasExcessiveUppercase(rawText)) {
        matches.push({ code: "spam_caps", severity: MODERATION_SEVERITIES.MEDIUM, reason: "SPAM" });
    }

    if (EXTREME_REPETITION_REGEX.test(rawText)) {
        matches.push({
            code: "spam_repetition",
            severity: MODERATION_SEVERITIES.MEDIUM,
            reason: "SPAM"
        });
    }

    if (REPEATED_WORD_SPAM_REGEX.test(rawText)) {
        matches.push({
            code: "spam_repeated_words",
            severity: MODERATION_SEVERITIES.MEDIUM,
            reason: "SPAM"
        });
    }

    if (urls && urls.length > 0 && matchesAnyPattern(SPAM_PHISHING_PATTERNS, [rawText.toLowerCase()])) {
        matches.push({
            code: "spam_phishing_link",
            severity: MODERATION_SEVERITIES.HIGH,
            reason: "SPAM"
        });
    }

    return matches;
}

function evaluateField(rawText) {
    const variants = buildTextVariants(rawText);
    const patternMatches = PATTERN_RULES
        .filter((rule) => ruleMatchesVariants(rule, variants))
        .map(({ code, severity, reason }) => ({ code, severity, reason }));

    return [...patternMatches, ...evaluateSpamHeuristics(rawText)];
}

function extractFieldEntries(input) {
    if (typeof input === "string") {
        return input.trim().length > 0 ? [{ field: null, text: input }] : [];
    }

    if (!Array.isArray(input)) {
        return [];
    }

    return input
        .filter((item) => item && typeof item.text === "string" && item.text.trim().length > 0)
        .map((item) => ({
            field: typeof item.field === "string" && item.field.trim() ? item.field.trim() : null,
            text: item.text
        }));
}

function createAllowResult() {
    return {
        action: MODERATION_ACTIONS.ALLOW,
        severity: MODERATION_SEVERITIES.NONE,
        reason: null,
        matchedRules: [],
        summary: ""
    };
}

function buildSummary(severity, reason, matchedRules, matchedFields) {
    const severityLabel = severity === MODERATION_SEVERITIES.HIGH ? "High" : "Medium";
    const fieldPart = matchedFields.length > 0 ? ` in ${matchedFields.join(", ")}` : "";
    return `${severityLabel}-severity ${reason} detected${fieldPart} (${matchedRules.join(", ")})`;
}

function isHigherSeverity(candidate, current) {
    return !current || SEVERITY_RANK[candidate.severity] > SEVERITY_RANK[current.severity];
}

function collectEntryMatches(entries) {
    const matchedRuleSet = new Set();
    const matchedFieldSet = new Set();
    let winningMatch = null;

    entries.forEach(({ field, text }) => {
        const fieldMatches = evaluateField(text);
        if (fieldMatches.length > 0 && field) {
            matchedFieldSet.add(field);
        }

        fieldMatches.forEach((match) => {
            matchedRuleSet.add(match.code);
            if (isHigherSeverity(match, winningMatch)) {
                winningMatch = match;
            }
        });
    });

    return {
        winningMatch,
        matchedRules: Array.from(matchedRuleSet),
        matchedFields: Array.from(matchedFieldSet)
    };
}

/**
 * Analyzes text or multi-field content with deterministic bilingual moderation rules.
 *
 * @param {string | Array<{ field?: string, text: string }>} input - Single string or field list.
 * @returns {{
 *   action: "ALLOW" | "FLAG" | "BLOCK",
 *   severity: "NONE" | "MEDIUM" | "HIGH",
 *   reason: "TOXICITY" | "INAPPROPRIATE" | "SPAM" | "PIRACY" | null,
 *   matchedRules: string[],
 *   summary: string
 * }} Moderation decision with matched rule codes and moderator summary.
 */
function analyzeContent(input) {
    const entries = extractFieldEntries(input);
    if (entries.length === 0) {
        return createAllowResult();
    }

    const { winningMatch, matchedRules, matchedFields } = collectEntryMatches(entries);
    if (!winningMatch) {
        return createAllowResult();
    }

    const { severity, reason } = winningMatch;
    return {
        action: SEVERITY_TO_ACTION[severity],
        severity,
        reason,
        matchedRules,
        summary: buildSummary(severity, reason, matchedRules, matchedFields)
    };
}

/**
 * Builds a concise auto-moderation report description always prefixed with "[AUTO-MOD] "
 * and truncated cleanly to at most 500 characters.
 *
 * @param {{ reason?: string|null, matchedRules?: string[] }} analysis - Moderation result.
 * @param {string} [contextLabel] - Short label describing the flagged content surface.
 * @returns {string} Formatted auto-moderation report description.
 */
function buildAutoModerationReportDescription(analysis, contextLabel) {
    const label = typeof contextLabel === "string" && contextLabel.trim().length > 0
        ? contextLabel.trim()
        : DEFAULT_CONTEXT_LABEL;
    const reason = analysis && analysis.reason ? analysis.reason : DEFAULT_REPORT_REASON;
    const hasRules = analysis
        && Array.isArray(analysis.matchedRules)
        && analysis.matchedRules.length > 0;
    const rules = hasRules ? analysis.matchedRules.join(", ") : "unspecified";
    const description = `${AUTO_MOD_PREFIX} Flagged ${label} (${reason}): ${rules}`;

    if (description.length <= MAX_REPORT_DESCRIPTION_LENGTH) {
        return description;
    }

    const maxBodyLength = MAX_REPORT_DESCRIPTION_LENGTH - TRUNCATION_SUFFIX.length;
    return `${description.slice(0, maxBodyLength).trimEnd()}${TRUNCATION_SUFFIX}`;
}

/**
 * Creates a safe helper that persists auto-moderation reports only for flagged content
 * without ever throwing errors back to content creation flows.
 *
 * @param {{ createReport?: Function } | null | undefined} reportRepository - Report repository.
 * @returns {{ recordFlaggedContent: Function }} Auto-report helper.
 */
function createAutoReportHelper(reportRepository) {
    async function recordFlaggedContent(payload = {}) {
        const {
            reporterId,
            contentType,
            reportedContentId,
            analysis,
            contextLabel
        } = payload;

        if (!reportRepository || typeof reportRepository.createReport !== "function") {
            return null;
        }

        if (!analysis || analysis.action !== MODERATION_ACTIONS.FLAG) {
            return null;
        }

        try {
            return await reportRepository.createReport({
                reporterId,
                contentType,
                reportedContentId,
                reason: analysis.reason || DEFAULT_REPORT_REASON,
                description: buildAutoModerationReportDescription(analysis, contextLabel)
            });
        } catch (error) {
            console.error("Failed to create auto-moderation report:", error);
            return null;
        }
    }

    return { recordFlaggedContent };
}

module.exports = {
    MODERATION_ACTIONS,
    MODERATION_SEVERITIES,
    AUTO_MOD_PREFIX,
    INAPPROPRIATE_CONTENT_ERROR_KEY,
    INAPPROPRIATE_CONTENT_MESSAGE,
    normalizeText,
    analyzeContent,
    buildAutoModerationReportDescription,
    createAutoReportHelper
};
