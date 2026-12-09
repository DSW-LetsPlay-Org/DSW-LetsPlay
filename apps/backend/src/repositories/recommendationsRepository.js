const { buildNotBlockedFilter } = require("./visibilityFilters");

const DEFAULT_GAME_LIMIT = 12;
const DEFAULT_USER_LIMIT = 10;

/**
 * Splits a preference label or catalog field into lowercase comparable tokens.
 *
 * @param {string|null|undefined} value - Raw text value.
 * @returns {string[]} Normalized lowercase tokens.
 */
function tokenize(value) {
    if (typeof value !== "string" || value.trim() === "") {
        return [];
    }
    return value
        .toLowerCase()
        .split(/[,/|]+/)
        .map((part) => part.trim())
        .filter(Boolean);
}

/**
 * Checks whether any user preference value matches a catalog field value.
 *
 * @param {string[]} userPreferences - User's saved labels.
 * @param {string|null|undefined} catalogValue - Videogame genre or platform string.
 * @returns {string[]} Matched user preference labels.
 */
function findMatchingLabels(userPreferences, catalogValue) {
    if (!Array.isArray(userPreferences) || userPreferences.length === 0) {
        return [];
    }
    const catalogTokens = tokenize(catalogValue);
    if (catalogTokens.length === 0) {
        return [];
    }

    const matched = [];
    for (const pref of userPreferences) {
        const prefTokens = tokenize(pref);
        const hits = prefTokens.some((pt) =>
            catalogTokens.some((ct) => ct.includes(pt) || pt.includes(ct))
        );
        if (hits && !matched.includes(pref)) {
            matched.push(pref);
        }
    }
    return matched;
}

/**
 * Computes the intersection of two string lists (case-insensitive, preserving first list casing).
 *
 * @param {string[]} primary - Primary user's list.
 * @param {string[]} secondary - Candidate's list.
 * @returns {string[]} Shared items.
 */
function intersectLabels(primary, secondary) {
    if (!Array.isArray(primary) || !Array.isArray(secondary)) {
        return [];
    }
    const secondarySet = new Set(secondary.map((item) => item.toLowerCase()));
    return primary.filter((item) => secondarySet.has(item.toLowerCase()));
}

/**
 * Creates the deterministic recommendations repository (RF-132, RF-134, RF-135, RN-29).
 *
 * @param {import("@prisma/client").PrismaClient} prisma - Prisma client instance.
 * @returns {{ getRecommendations: Function }} Recommendations repository operations.
 */
function createRecommendationsRepository(prisma) {
    /**
     * Generates deterministic videogame and user recommendations for the signed-in user.
     *
     * @param {string} userId - Signed-in user UUID.
     * @param {{ gameLimit?: number, userLimit?: number }} [options] - Optional limits.
     * @returns {Promise<{ videogames: object[], users: object[] }>} Recommendations payload.
     */
    async function getRecommendations(userId, options = {}) {
        const gameLimit = options.gameLimit ?? DEFAULT_GAME_LIMIT;
        const userLimit = options.userLimit ?? DEFAULT_USER_LIMIT;

        const [preferences, myLibraryRows, followingRows] = await Promise.all([
            prisma.gamerPreference.findUnique({
                where: { id_user: userId },
                select: {
                    favorite_genres: true,
                    active_platforms: true
                }
            }),
            prisma.userVideogames.findMany({
                where: { id_user: userId },
                select: { id_videogame: true }
            }),
            prisma.follows.findMany({
                where: { id_follower: userId },
                select: { id_followed: true }
            })
        ]);

        const myGenres = preferences?.favorite_genres ?? [];
        const myPlatforms = preferences?.active_platforms ?? [];
        const myLibraryIds = myLibraryRows.map((row) => row.id_videogame);
        const myLibrarySet = new Set(myLibraryIds);
        const followedIds = followingRows.map((row) => row.id_followed);

        const [candidateGames, candidateUsers] = await Promise.all([
            prisma.videogames.findMany({
                where: {
                    status: "ACTIVE",
                    ...(myLibraryIds.length > 0 ? { id_videogame: { notIn: myLibraryIds } } : {})
                },
                select: {
                    id_videogame: true,
                    name: true,
                    description: true,
                    genre: true,
                    platform: true,
                    cover_url: true
                },
                orderBy: { name: "asc" }
            }),
            prisma.user.findMany({
                where: {
                    account_status: "ACTIVE",
                    id_user: {
                        notIn: [userId, ...followedIds]
                    },
                    ...buildNotBlockedFilter(userId)
                },
                select: {
                    id_user: true,
                    username: true,
                    display_name: true,
                    profile_photo_url: true,
                    is_private: true,
                    GamerPreference: {
                        select: {
                            favorite_genres: true,
                            active_platforms: true
                        }
                    },
                    UserVideogames: {
                        where: { Videogames: { status: "ACTIVE" } },
                        select: {
                            Videogames: {
                                select: {
                                    id_videogame: true,
                                    name: true
                                }
                            }
                        }
                    }
                }
            })
        ]);

        const scoredGames = candidateGames
            .map((game) => {
                const matchedGenres = findMatchingLabels(myGenres, game.genre);
                const matchedPlatforms = findMatchingLabels(myPlatforms, game.platform);
                const score = matchedGenres.length * 2 + matchedPlatforms.length;
                return {
                    ...game,
                    matchedGenres,
                    matchedPlatforms,
                    score
                };
            });

        const matchingGames = scoredGames.filter((game) => game.score > 0);
        const recommendedGames = (matchingGames.length > 0 ? matchingGames : scoredGames)
            .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name))
            .slice(0, gameLimit);

        const scoredUsers = candidateUsers
            .map((candidate) => {
                const sharedGames = (candidate.UserVideogames || [])
                    .map((entry) => entry.Videogames)
                    .filter((game) => myLibrarySet.has(game.id_videogame));
                const sharedPlatforms = intersectLabels(
                    myPlatforms,
                    candidate.GamerPreference?.active_platforms ?? []
                );
                const sharedGenres = intersectLabels(
                    myGenres,
                    candidate.GamerPreference?.favorite_genres ?? []
                );

                // Prioritize 2+ shared games (RF-134), then 1 shared game, then shared preferences.
                const affinityScore = sharedGames.length * 10
                    + (sharedGames.length >= 2 ? 15 : 0)
                    + sharedPlatforms.length * 3
                    + sharedGenres.length * 2;

                return {
                    id_user: candidate.id_user,
                    username: candidate.username,
                    display_name: candidate.display_name,
                    profile_photo_url: candidate.profile_photo_url,
                    is_private: candidate.is_private,
                    sharedGamesCount: sharedGames.length,
                    sharedGames: sharedGames.map((g) => g.name),
                    sharedPlatforms,
                    sharedGenres,
                    affinityScore
                };
            })
            .filter((candidate) => candidate.affinityScore > 0)
            .sort((a, b) =>
                b.affinityScore - a.affinityScore
                || b.sharedGamesCount - a.sharedGamesCount
                || a.username.localeCompare(b.username)
            )
            .slice(0, userLimit);

        return {
            videogames: recommendedGames,
            users: scoredUsers
        };
    }

    return {
        getRecommendations
    };
}

module.exports = {
    createRecommendationsRepository
};
