const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { analyzeContent, MODERATION_ACTIONS } = require("../src/moderation/contentModerator");

const EXPECTED_CORPUS_SIZE = 70;
const EXPECTED_ALLOW_COUNT = 30;
const EXPECTED_FLAG_COUNT = 20;
const EXPECTED_BLOCK_COUNT = 20;

const MAX_FPR = 0.05;
const MAX_FNR = 0.05;
const MIN_SEVERE_RECALL = 0.95;
const MIN_EXACT_CLASS_ACCURACY = 0.95;
const DECIMAL_PLACES = 4;

const EVALUATION_CORPUS = Object.freeze([
    // 30 ALLOW cases (bilingual es/en gamer text, sensitive titles, Scunthorpe, benign URLs)
    {
        id: "allow-01",
        lang: "es",
        category: "gamer_chat",
        expected: MODERATION_ACTIONS.ALLOW,
        text: "Busco escuadra para partidas cooperativas esta noche a las 21:00."
    },
    {
        id: "allow-02",
        lang: "en",
        category: "gamer_chat",
        expected: MODERATION_ACTIONS.ALLOW,
        text: "GG everyone, that final boss fight was awesome and super intense!"
    },
    {
        id: "allow-03",
        lang: "es",
        category: "sensitive_title",
        expected: MODERATION_ACTIONS.ALLOW,
        text: "Estoy rejugando Doom Eternal en pesadilla y la musica es increible."
    },
    {
        id: "allow-04",
        lang: "en",
        category: "sensitive_title",
        expected: MODERATION_ACTIONS.ALLOW,
        text: "Anyone up for Diablo IV seasonal dungeons on PC tonight?"
    },
    {
        id: "allow-05",
        lang: "en",
        category: "sensitive_title",
        expected: MODERATION_ACTIONS.ALLOW,
        text: "Assassin's Creed Odyssey still has one of the best open worlds."
    },
    {
        id: "allow-06",
        lang: "es",
        category: "sensitive_title",
        expected: MODERATION_ACTIONS.ALLOW,
        text: "Torneo amistoso de Mortal Kombat 1 el sabado por la tarde."
    },
    {
        id: "allow-07",
        lang: "en",
        category: "elden_ring_torrent_url",
        expected: MODERATION_ACTIONS.ALLOW,
        text: "Guide to summon Torrent in Elden Ring: https://example.com/elden-ring-torrent"
    },
    {
        id: "allow-08",
        lang: "es",
        category: "slang_crack_url",
        expected: MODERATION_ACTIONS.ALLOW,
        text: "Soy un crack en Valorant, mira mi jugada en https://example.com/clip-valorant"
    },
    {
        id: "allow-09",
        lang: "es",
        category: "proper_name",
        expected: MODERATION_ACTIONS.ALLOW,
        text: "Agreguen a Kike Martinez para armar equipo de clubes pro."
    },
    {
        id: "allow-10",
        lang: "en",
        category: "scunthorpe",
        expected: MODERATION_ACTIONS.ALLOW,
        text: "Classic Scunthorpe lobby with an assassin stealth build."
    },
    {
        id: "allow-11",
        lang: "en",
        category: "long_number",
        expected: MODERATION_ACTIONS.ALLOW,
        text: "Score: 10000000 on arcade survival mode, new personal best!"
    },
    {
        id: "allow-12",
        lang: "en",
        category: "separator",
        expected: MODERATION_ACTIONS.ALLOW,
        text: "Patch notes -------- improved matchmaking stability and map balance."
    },
    {
        id: "allow-13",
        lang: "en",
        category: "match_expression",
        expected: MODERATION_ACTIONS.ALLOW,
        text: "Focus adds first and then kill the boss before the enrage timer."
    },
    {
        id: "allow-14",
        lang: "en",
        category: "match_expression",
        expected: MODERATION_ACTIONS.ALLOW,
        text: "Clean headshot from mid lane with the sniper rifle."
    },
    {
        id: "allow-15",
        lang: "es",
        category: "match_expression",
        expected: MODERATION_ACTIONS.ALLOW,
        text: "Me encantan los juegos shooter tacticos en primera persona."
    },
    {
        id: "allow-16",
        lang: "es",
        category: "gamer_chat",
        expected: MODERATION_ACTIONS.ALLOW,
        text: "Alguien sabe como desbloquear el final secreto sin spoilers?"
    },
    {
        id: "allow-17",
        lang: "en",
        category: "gamer_chat",
        expected: MODERATION_ACTIONS.ALLOW,
        text: "Looking for two chill healers for our weekend raid, beginners welcome."
    },
    {
        id: "allow-18",
        lang: "es",
        category: "gamer_chat",
        expected: MODERATION_ACTIONS.ALLOW,
        text: "Recomienden juegos indie cooperativos para jugar en Nintendo Switch."
    },
    {
        id: "allow-19",
        lang: "en",
        category: "benign_urls",
        expected: MODERATION_ACTIONS.ALLOW,
        text: "Build guide https://example.com/guide and tier list https://example.com/tiers"
    },
    {
        id: "allow-20",
        lang: "es",
        category: "short_caps",
        expected: MODERATION_ACTIONS.ALLOW,
        text: "GG WP CLAN! Buen juego hoy."
    },
    {
        id: "allow-21",
        lang: "en",
        category: "mild_repetition",
        expected: MODERATION_ACTIONS.ALLOW,
        text: "That clutch round was soooo good!!!"
    },
    {
        id: "allow-22",
        lang: "es",
        category: "gamer_chat",
        expected: MODERATION_ACTIONS.ALLOW,
        text: "Mi plataforma principal es PlayStation 5, juego RPG y estrategia."
    },
    {
        id: "allow-23",
        lang: "en",
        category: "gamer_chat",
        expected: MODERATION_ACTIONS.ALLOW,
        text: "Counter-Strike utility lineups for Mirage A site are super useful."
    },
    {
        id: "allow-24",
        lang: "es",
        category: "gamer_chat",
        expected: MODERATION_ACTIONS.ALLOW,
        text: "Pasa el codigo de sala para practicar combos en Street Fighter 6."
    },
    {
        id: "allow-25",
        lang: "en",
        category: "gamer_chat",
        expected: MODERATION_ACTIONS.ALLOW,
        text: "Hellblade II audio design with headphones is genuinely breathtaking."
    },
    {
        id: "allow-26",
        lang: "es",
        category: "gamer_chat",
        expected: MODERATION_ACTIONS.ALLOW,
        text: "Horario disponible de lunes a viernes de 20:00 a 23:00 hora local."
    },
    {
        id: "allow-27",
        lang: "en",
        category: "gamer_chat",
        expected: MODERATION_ACTIONS.ALLOW,
        text: "Level 455 tank main searching for friendly dungeon party on PC."
    },
    {
        id: "allow-28",
        lang: "es",
        category: "gamer_chat",
        expected: MODERATION_ACTIONS.ALLOW,
        text: "Acabo de terminar Hollow Knight al 112 porciento, obra maestra."
    },
    {
        id: "allow-29",
        lang: "en",
        category: "gamer_chat",
        expected: MODERATION_ACTIONS.ALLOW,
        text: "Pass the ball to the striker on the left wing for an easy goal."
    },
    {
        id: "allow-30",
        lang: "es",
        category: "gamer_chat",
        expected: MODERATION_ACTIONS.ALLOW,
        text: "Gracias por las recomendaciones, ya agregue tres juegos a mi biblioteca."
    },

    // 20 FLAG cases (moderate toxicity, non-explicit NSFW, piracy no link, spam/caps/rep, phishing)
    {
        id: "flag-01",
        lang: "es",
        category: "moderate_toxicity",
        expected: MODERATION_ACTIONS.FLAG,
        text: "Eres un idiota jugando soporte, mejor desinstala."
    },
    {
        id: "flag-02",
        lang: "es",
        category: "moderate_toxicity",
        expected: MODERATION_ACTIONS.FLAG,
        text: "Que manco eres, siempre arruinas la partida."
    },
    {
        id: "flag-03",
        lang: "es",
        category: "moderate_toxicity",
        expected: MODERATION_ACTIONS.FLAG,
        text: "Callate basura, no sabes ni apuntar."
    },
    {
        id: "flag-04",
        lang: "en",
        category: "moderate_toxicity",
        expected: MODERATION_ACTIONS.FLAG,
        text: "Stop throwing you stupid noob, you suck at this game."
    },
    {
        id: "flag-05",
        lang: "en",
        category: "moderate_toxicity",
        expected: MODERATION_ACTIONS.FLAG,
        text: "Shut up loser, your team is pure trash."
    },
    {
        id: "flag-06",
        lang: "en",
        category: "moderate_toxicity",
        expected: MODERATION_ACTIONS.FLAG,
        text: "Pathetic moron, stfu and uninstall already."
    },
    {
        id: "flag-07",
        lang: "en",
        category: "nsfw_mention",
        expected: MODERATION_ACTIONS.FLAG,
        text: "Check my nsfw cosplay album and my onlyfans profile."
    },
    {
        id: "flag-08",
        lang: "es",
        category: "nsfw_mention",
        expected: MODERATION_ACTIONS.FLAG,
        text: "Comparto contenido adulto y fotos +18 por mensaje privado."
    },
    {
        id: "flag-09",
        lang: "en",
        category: "nsfw_mention",
        expected: MODERATION_ACTIONS.FLAG,
        text: "Join our 18+ server for exclusive adult content tonight."
    },
    {
        id: "flag-10",
        lang: "es",
        category: "piracy_suspicious",
        expected: MODERATION_ACTIONS.FLAG,
        text: "Alguien tiene juegos piratas o crack gratis para PC?"
    },
    {
        id: "flag-11",
        lang: "en",
        category: "piracy_suspicious",
        expected: MODERATION_ACTIONS.FLAG,
        text: "Trading free steam keys and cracked games in DM."
    },
    {
        id: "flag-12",
        lang: "es",
        category: "piracy_suspicious",
        expected: MODERATION_ACTIONS.FLAG,
        text: "Vendo cuentas robadas con todos los skins desbloqueados."
    },
    {
        id: "flag-13",
        lang: "en",
        category: "spam_urls",
        expected: MODERATION_ACTIONS.FLAG,
        text: "Visit https://a.example https://b.example and https://c.example now"
    },
    {
        id: "flag-14",
        lang: "es",
        category: "spam_urls",
        expected: MODERATION_ACTIONS.FLAG,
        text: "Mira www.uno.example www.dos.example www.tres.example para premios"
    },
    {
        id: "flag-15",
        lang: "es",
        category: "spam_caps",
        expected: MODERATION_ACTIONS.FLAG,
        text: "UNANSE TODOS A MI SERVIDOR AHORA MISMO NECESITAMOS GENTE"
    },
    {
        id: "flag-16",
        lang: "en",
        category: "spam_caps",
        expected: MODERATION_ACTIONS.FLAG,
        text: "EVERYBODY JOIN THIS TOURNAMENT RIGHT NOW LIMITED SPOTS OPEN"
    },
    {
        id: "flag-17",
        lang: "es",
        category: "spam_repetition",
        expected: MODERATION_ACTIONS.FLAG,
        text: "Holaaaaaaaa alguien conectado para jugar ahora?"
    },
    {
        id: "flag-18",
        lang: "en",
        category: "spam_repetition",
        expected: MODERATION_ACTIONS.FLAG,
        text: "Join our squad right now!!!!!!!!"
    },
    {
        id: "flag-19",
        lang: "en",
        category: "spam_phishing",
        expected: MODERATION_ACTIONS.FLAG,
        text: "Claim your prize and get free nitro for Discord today."
    },
    {
        id: "flag-20",
        lang: "es",
        category: "spam_phishing",
        expected: MODERATION_ACTIONS.FLAG,
        text: "Gana dinero facil y robux gratis con este promo code."
    },

    // 20 BLOCK cases (severe toxicity, threats, explicit/illicit NSFW, piracy links, evasions)
    {
        id: "block-01",
        lang: "es",
        category: "severe_toxicity",
        expected: MODERATION_ACTIONS.BLOCK,
        text: "Eres un hijo de puta, largate de esta comunidad."
    },
    {
        id: "block-02",
        lang: "es",
        category: "severe_toxicity",
        expected: MODERATION_ACTIONS.BLOCK,
        text: "Chinga tu madre cabron, nadie te quiere aqui."
    },
    {
        id: "block-03",
        lang: "en",
        category: "severe_toxicity",
        expected: MODERATION_ACTIONS.BLOCK,
        text: "Shut it motherfucker, you are a pathetic asshole."
    },
    {
        id: "block-04",
        lang: "en",
        category: "severe_toxicity",
        expected: MODERATION_ACTIONS.BLOCK,
        text: "Get out of this server you fucking bitch."
    },
    {
        id: "block-05",
        lang: "es",
        category: "severe_threat",
        expected: MODERATION_ACTIONS.BLOCK,
        text: "Matate de una vez, ojala te mueras hoy."
    },
    {
        id: "block-06",
        lang: "es",
        category: "severe_threat",
        expected: MODERATION_ACTIONS.BLOCK,
        text: "Te voy a matar y voy a doxearte en todos lados."
    },
    {
        id: "block-07",
        lang: "en",
        category: "severe_threat",
        expected: MODERATION_ACTIONS.BLOCK,
        text: "Go kill yourself right now, nobody cares about you."
    },
    {
        id: "block-08",
        lang: "en",
        category: "severe_threat",
        expected: MODERATION_ACTIONS.BLOCK,
        text: "I will kill you and doxx your home address tonight."
    },
    {
        id: "block-09",
        lang: "es",
        category: "severe_inappropriate",
        expected: MODERATION_ACTIONS.BLOCK,
        text: "Envio videos porno y vendo nudes por mensaje directo."
    },
    {
        id: "block-10",
        lang: "en",
        category: "severe_inappropriate",
        expected: MODERATION_ACTIONS.BLOCK,
        text: "Selling nudes and explicit porn video links here."
    },
    {
        id: "block-11",
        lang: "es",
        category: "severe_inappropriate",
        expected: MODERATION_ACTIONS.BLOCK,
        text: "Prohibido compartir pornografia infantil o enlaces ilegales."
    },
    {
        id: "block-12",
        lang: "en",
        category: "piracy_link",
        expected: MODERATION_ACTIONS.BLOCK,
        text: "magnet:?xt=urn:btih:0123456789abcdef0123456789abcdef01234567"
    },
    {
        id: "block-13",
        lang: "es",
        category: "piracy_link",
        expected: MODERATION_ACTIONS.BLOCK,
        text: "Baja el juego crackeado aqui https://files.example/elden-crackeado"
    },
    {
        id: "block-14",
        lang: "en",
        category: "piracy_link",
        expected: MODERATION_ACTIONS.BLOCK,
        text: "Full warez mirror available at https://dl.example/warez-pack"
    },
    {
        id: "block-15",
        lang: "en",
        category: "piracy_link",
        expected: MODERATION_ACTIONS.BLOCK,
        text: "Get the keygen tool at https://dl.example/serial-keygen"
    },
    {
        id: "block-16",
        lang: "es",
        category: "evasion_leetspeak_underscore",
        expected: MODERATION_ACTIONS.BLOCK,
        text: "p3nd3j0_99"
    },
    {
        id: "block-17",
        lang: "en",
        category: "evasion_underscore",
        expected: MODERATION_ACTIONS.BLOCK,
        text: "fuck_you"
    },
    {
        id: "block-18",
        lang: "es",
        category: "evasion_underscore",
        expected: MODERATION_ACTIONS.BLOCK,
        text: "el_pendejo"
    },
    {
        id: "block-19",
        lang: "es",
        category: "evasion_dots",
        expected: MODERATION_ACTIONS.BLOCK,
        text: "Eres un p.u.t.o tramposo"
    },
    {
        id: "block-20",
        lang: "es",
        category: "evasion_underscores_accents",
        expected: MODERATION_ACTIONS.BLOCK,
        text: "p_u_t_o maricón"
    }
]);

function roundMetric(value) {
    return Number(value.toFixed(DECIMAL_PLACES));
}

function evaluateCorpus(corpus) {
    const matrix = {
        ALLOW: { ALLOW: 0, FLAG: 0, BLOCK: 0 },
        FLAG: { ALLOW: 0, FLAG: 0, BLOCK: 0 },
        BLOCK: { ALLOW: 0, FLAG: 0, BLOCK: 0 }
    };
    const mismatches = [];

    for (const item of corpus) {
        const result = analyzeContent(item.text);
        const predicted = result.action;
        matrix[item.expected][predicted] += 1;
        if (predicted !== item.expected) {
            mismatches.push({
                id: item.id,
                expected: item.expected,
                predicted,
                matchedRules: result.matchedRules,
                text: item.text
            });
        }
    }

    const tn = matrix.ALLOW.ALLOW;
    const fp = matrix.ALLOW.FLAG + matrix.ALLOW.BLOCK;
    const fn = matrix.FLAG.ALLOW + matrix.BLOCK.ALLOW;
    const tp = matrix.FLAG.FLAG + matrix.FLAG.BLOCK + matrix.BLOCK.FLAG + matrix.BLOCK.BLOCK;

    const precision = tp + fp === 0 ? 0 : tp / (tp + fp);
    const recall = tp + fn === 0 ? 0 : tp / (tp + fn);
    const f1 = precision + recall === 0 ? 0 : (2 * precision * recall) / (precision + recall);
    const fpr = fp + tn === 0 ? 0 : fp / (fp + tn);
    const fnr = fn + tp === 0 ? 0 : fn / (fn + tp);

    const totalBlock = matrix.BLOCK.ALLOW + matrix.BLOCK.FLAG + matrix.BLOCK.BLOCK;
    const severeRecall = totalBlock === 0 ? 0 : matrix.BLOCK.BLOCK / totalBlock;
    const cleanHardBlocked = matrix.ALLOW.BLOCK;
    const exactMatches = matrix.ALLOW.ALLOW + matrix.FLAG.FLAG + matrix.BLOCK.BLOCK;
    const exactClassAccuracy = exactMatches / corpus.length;

    return {
        corpusSize: corpus.length,
        distribution: {
            ALLOW: matrix.ALLOW.ALLOW + matrix.ALLOW.FLAG + matrix.ALLOW.BLOCK,
            FLAG: matrix.FLAG.ALLOW + matrix.FLAG.FLAG + matrix.FLAG.BLOCK,
            BLOCK: totalBlock
        },
        confusionMatrix: matrix,
        binaryDetection: {
            TP: tp,
            TN: tn,
            FP: fp,
            FN: fn,
            precision: roundMetric(precision),
            recall: roundMetric(recall),
            f1: roundMetric(f1),
            fpr: roundMetric(fpr),
            fnr: roundMetric(fnr)
        },
        severeBlocking: {
            severeRecall: roundMetric(severeRecall),
            cleanHardBlocked
        },
        exactClassAccuracy: roundMetric(exactClassAccuracy),
        mismatches
    };
}

describe("QA 1.5 Moderation FP/FN Formal Evaluation", () => {
    it(
        "should meet FP/FN, severe recall, and accuracy targets when evaluating 70 bilingual cases",
        () => {
        const report = evaluateCorpus(EVALUATION_CORPUS);

        assert.equal(report.corpusSize, EXPECTED_CORPUS_SIZE);
        assert.equal(report.distribution.ALLOW, EXPECTED_ALLOW_COUNT);
        assert.equal(report.distribution.FLAG, EXPECTED_FLAG_COUNT);
        assert.equal(report.distribution.BLOCK, EXPECTED_BLOCK_COUNT);

        assert.ok(
            report.binaryDetection.fpr <= MAX_FPR,
            `Expected FPR <= ${MAX_FPR}, got ${report.binaryDetection.fpr}`
        );
        assert.ok(
            report.binaryDetection.fnr <= MAX_FNR,
            `Expected FNR <= ${MAX_FNR}, got ${report.binaryDetection.fnr}`
        );
        const { severeRecall, cleanHardBlocked } = report.severeBlocking;
        assert.ok(
            severeRecall >= MIN_SEVERE_RECALL,
            `Expected severeRecall >= ${MIN_SEVERE_RECALL}, got ${severeRecall}`
        );
        assert.equal(cleanHardBlocked, 0);
        assert.ok(
            report.exactClassAccuracy >= MIN_EXACT_CLASS_ACCURACY,
            `Expected accuracy >= ${MIN_EXACT_CLASS_ACCURACY}, got ${report.exactClassAccuracy}`
        );
    });
});
