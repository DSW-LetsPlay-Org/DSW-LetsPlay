const crypto = require("node:crypto");
const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { createApp } = require("../src/app");
const { calculateCompatibilityScore } = require("../src/repositories/lfgRepository");

const ALLOWED_ORIGIN = "http://localhost:5173";
const SESSION_COOKIE = "letsplay_session=qa-catalog-token";

const USER_MAIN_ID = "11111111-1111-4111-8111-111111111111";
const USER_CANDIDATE_A_ID = "22222222-2222-4222-8222-222222222222";
const USER_CANDIDATE_B_ID = "33333333-3333-4333-8333-333333333333";

const GAME_ELDEN_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1";
const GAME_VAL_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2";
const GAME_HALO_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3";
const GAME_ZELDA_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa4";
const GAME_SF6_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa5";
const GAME_FIFA_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa6";
const GAME_ARCHIVED_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa7";
const GAME_UNKNOWN_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa9";

function createCatalogFixtures() {
    return [
        {
            id_videogame: GAME_ELDEN_ID,
            name: "Elden Ring",
            genre: "RPG",
            platform: "PC",
            cover_url: "https://example.com/elden.jpg",
            status: "ACTIVE"
        },
        {
            id_videogame: GAME_VAL_ID,
            name: "Valorant",
            genre: "Shooter / FPS",
            platform: "PC",
            cover_url: "https://example.com/valorant.jpg",
            status: "ACTIVE"
        },
        {
            id_videogame: GAME_HALO_ID,
            name: "Halo Infinite",
            genre: "Shooter / FPS",
            platform: "Xbox Series X|S",
            cover_url: "https://example.com/halo.jpg",
            status: "ACTIVE"
        },
        {
            id_videogame: GAME_ZELDA_ID,
            name: "Zelda Tears of the Kingdom",
            genre: "RPG",
            platform: "Nintendo Switch",
            cover_url: "https://example.com/zelda.jpg",
            status: "ACTIVE"
        },
        {
            id_videogame: GAME_SF6_ID,
            name: "Street Fighter 6",
            genre: "Fighting",
            platform: "PlayStation 5",
            cover_url: "https://example.com/sf6.jpg",
            status: "ACTIVE"
        },
        {
            id_videogame: GAME_FIFA_ID,
            name: "EA FC 25",
            genre: "Sports",
            platform: "PlayStation 5",
            cover_url: "https://example.com/eafc.jpg",
            status: "ACTIVE"
        },
        {
            id_videogame: GAME_ARCHIVED_ID,
            name: "Legacy Discontinued Game",
            genre: "RPG",
            platform: "PC",
            cover_url: "https://example.com/legacy.jpg",
            status: "INACTIVE"
        }
    ];
}

function createStatefulCatalogStore() {
    const games = createCatalogFixtures();
    const communitiesByGame = new Map([
        [GAME_ELDEN_ID, [
            {
                id_community: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1",
                name: "Tarnished Co-op",
                id_videogame: GAME_ELDEN_ID
            }
        ]]
    ]);
    const posts = [];
    const comments = [];
    const lfgPosts = [];
    const userProfiles = new Map([
        [USER_MAIN_ID, {
            id_user: USER_MAIN_ID,
            username: "main_gamer",
            display_name: "Main Gamer",
            description: "Looking for co-op buddies",
            profile_photo_url: "",
            selectedVideogames: []
        }]
    ]);
    const preferencesByUser = new Map();
    const candidates = [
        {
            id_user: USER_CANDIDATE_A_ID,
            username: "night_coop",
            display_name: "Night Coop",
            profile_photo_url: "",
            description: "PC co-op player",
            favorite_genres: ["RPG", "Shooter / FPS"],
            active_platforms: ["PC", "PlayStation 5"],
            availability: ["Weeknights (20:00-23:00)"],
            preferred_style: "COOPERATIVE",
            looking_to_play: true,
            games: [GAME_ELDEN_ID, GAME_VAL_ID]
        },
        {
            id_user: USER_CANDIDATE_B_ID,
            username: "weekend_comp",
            display_name: "Weekend Comp",
            profile_photo_url: "",
            description: "Competitive Xbox player",
            favorite_genres: ["Shooter / FPS"],
            active_platforms: ["Xbox Series X|S"],
            availability: ["Weekends (10:00-14:00)"],
            preferred_style: "COMPETITIVE",
            looking_to_play: false,
            games: [GAME_VAL_ID, GAME_HALO_ID]
        }
    ];

    const findActiveGame = (id) => games.find(
        (game) => game.id_videogame === id && game.status === "ACTIVE"
    ) || null;

    const authRepository = {
        async findActiveSessionUser(tokenHash) {
            if (!tokenHash) {
                return null;
            }
            return {
                id_user: USER_MAIN_ID,
                username: "main_gamer",
                email: "main@example.com",
                birth_date: "1997-08-15",
                gender: "MALE",
                account_status: "ACTIVE"
            };
        }
    };

    const videogameRepository = {
        async findPublicVideogames({ genre, platform, search } = {}) {
            return games.filter((game) => {
                if (game.status !== "ACTIVE") {
                    return false;
                }
                if (genre && game.genre.toLowerCase() !== genre.toLowerCase()) {
                    return false;
                }
                if (platform && game.platform.toLowerCase() !== platform.toLowerCase()) {
                    return false;
                }
                if (search && !game.name.toLowerCase().includes(search.toLowerCase())) {
                    return false;
                }
                return true;
            });
        },
        async findPublicVideogameFilters() {
            const active = games.filter((game) => game.status === "ACTIVE");
            return {
                genres: Array.from(new Set(active.map((g) => g.genre))).sort(),
                platforms: Array.from(new Set(active.map((g) => g.platform))).sort()
            };
        },
        async findPublicVideogameById(id) {
            return findActiveGame(id);
        },
        async findRelatedCommunitiesByVideogameId(id) {
            return communitiesByGame.get(id) || [];
        },
        async findPublicPostsByVideogameId(id) {
            return posts.filter((post) => post.id_videogame === id);
        },
        async findCommentsByPostId(postId) {
            return comments.filter((comment) => comment.id_post === postId);
        },
        async createPublicPostForVideogame(payload) {
            if (!findActiveGame(payload.videogameId)) {
                return null;
            }
            const created = {
                id_post: crypto.randomUUID(),
                id_user: payload.userId || USER_MAIN_ID,
                id_videogame: payload.videogameId,
                content: payload.content,
                image_url: payload.imageUrl,
                is_spoiler: payload.isSpoiler,
                status: "ACTIVE",
                created_at: new Date().toISOString()
            };
            posts.push(created);
            return created;
        }
    };

    const commentRepository = {
        async findCommentsByPostId(postId) {
            return comments.filter((comment) => comment.id_post === postId);
        },
        async createComment(payload) {
            const targetPost = posts.find((post) => post.id_post === payload.postId);
            if (!targetPost) {
                return null;
            }
            const created = {
                id_comment: crypto.randomUUID(),
                id_post: payload.postId,
                id_user: payload.viewerId || payload.userId || USER_MAIN_ID,
                content: payload.content,
                is_spoiler: payload.isSpoiler,
                created_at: new Date().toISOString()
            };
            comments.push(created);
            return created;
        }
    };

    const profileRepository = {
        async findProfileByUserId(userId) {
            const profile = userProfiles.get(userId);
            if (!profile) {
                return null;
            }
            const videogames = profile.selectedVideogames
                .map((id) => findActiveGame(id))
                .filter(Boolean);
            return {
                id_user: profile.id_user,
                username: profile.username,
                visibleName: profile.display_name,
                bio: profile.description,
                avatarUrl: profile.profile_photo_url,
                videogames,
                selectedVideogames: videogames.map((g) => g.id_videogame),
                isCompleted: profile.display_name.trim() !== "" && videogames.length >= 1
            };
        },
        async updateProfile(userId, payload) {
            const profile = userProfiles.get(userId);
            if (!profile) {
                return null;
            }
            const activeMatches = payload.selectedVideogames.filter(
                (id) => Boolean(findActiveGame(id))
            );
            if (activeMatches.length !== payload.selectedVideogames.length) {
                return { error: "INVALID_VIDEOGAMES" };
            }
            profile.display_name = payload.visibleName;
            profile.description = payload.bio;
            profile.profile_photo_url = payload.avatarUrl;
            profile.selectedVideogames = [...payload.selectedVideogames];
            return profileRepository.findProfileByUserId(userId);
        }
    };

    const gamerPreferencesRepository = {
        async findGamerPreferencesByUserId(userId) {
            return preferencesByUser.get(userId) || null;
        },
        async upsertGamerPreferences(userId, stored) {
            const row = {
                favorite_genres: stored.favoriteGenres,
                active_platforms: stored.activePlatforms,
                availability: stored.availability
            };
            preferencesByUser.set(userId, row);
            return row;
        }
    };

    const lfgRepository = {
        async findCompatiblePlayers(filters = {}) {
            const currentProfile = userProfiles.get(filters.userId || USER_MAIN_ID);
            const currentPref = preferencesByUser.get(filters.userId || USER_MAIN_ID) || {};
            const currentGames = (currentProfile?.selectedVideogames || [])
                .map((id) => findActiveGame(id))
                .filter(Boolean)
                .map((g) => ({ id_videogame: g.id_videogame, name: g.name }));
            const currentPlatforms = currentPref.active_platforms || [];
            const currentAvailability = currentPref.availability || [];

            const matched = candidates
                .filter((candidate) => {
                    if (filters.onlyAvailable && !candidate.looking_to_play) {
                        return false;
                    }
                    if (filters.style && candidate.preferred_style !== filters.style) {
                        return false;
                    }
                    if (filters.gameId && !candidate.games.includes(filters.gameId)) {
                        return false;
                    }
                    if (filters.platform && !candidate.active_platforms.some(
                        (p) => p.toLowerCase() === filters.platform.toLowerCase()
                    )) {
                        return false;
                    }
                    if (filters.availability && !candidate.availability.some(
                        (a) => a.toLowerCase() === filters.availability.toLowerCase()
                    )) {
                        return false;
                    }
                    return true;
                })
                .map((candidate) => {
                    const targetGames = candidate.games
                        .map((id) => findActiveGame(id))
                        .filter(Boolean)
                        .map((g) => ({ id_videogame: g.id_videogame, name: g.name }));
                    const score = calculateCompatibilityScore({
                        currentGames,
                        currentPlatforms,
                        currentAvailability,
                        targetGames,
                        targetPlatforms: candidate.active_platforms,
                        targetAvailability: candidate.availability,
                        selectedGameId: filters.gameId
                    });
                    return {
                        id_user: candidate.id_user,
                        username: candidate.username,
                        display_name: candidate.display_name,
                        active_platforms: candidate.active_platforms,
                        availability: candidate.availability,
                        preferred_style: candidate.preferred_style,
                        looking_to_play: candidate.looking_to_play,
                        games: targetGames,
                        match_percentage: score
                    };
                })
                .sort((a, b) => b.match_percentage - a.match_percentage);

            return {
                players: matched,
                filters: {
                    platforms: ["PC", "PlayStation 5", "Xbox Series X|S"],
                    availabilities: ["Weekends (10:00-14:00)", "Weeknights (20:00-23:00)"],
                    styles: ["CASUAL", "COMPETITIVE", "COOPERATIVE", "INDIFFERENT"]
                }
            };
        },
        async findOpenLfgPosts(filters = {}) {
            return lfgPosts.filter((post) => {
                if (filters.gameId && post.id_videogame !== filters.gameId) {
                    return false;
                }
                if (filters.platform
                    && post.platform.toLowerCase() !== filters.platform.toLowerCase()) {
                    return false;
                }
                return true;
            });
        },
        async createLfgPost(payload) {
            const game = findActiveGame(payload.videogameId);
            if (!game) {
                return null;
            }
            const created = {
                id_lfg: crypto.randomUUID(),
                id_user: payload.userId || USER_MAIN_ID,
                id_videogame: payload.videogameId,
                platform: payload.platform,
                spots_available: payload.spotsAvailable,
                scheduled_time: payload.scheduledTime,
                description: payload.description,
                accepts_beginners: payload.acceptsBeginners,
                status: "OPEN",
                videogame_name: game.name,
                created_at: new Date().toISOString()
            };
            lfgPosts.push(created);
            return created;
        }
    };

    return {
        authRepository,
        videogameRepository,
        commentRepository,
        profileRepository,
        gamerPreferencesRepository,
        lfgRepository
    };
}

async function withCatalogServer(callback) {
    const store = createStatefulCatalogStore();
    const app = createApp(store);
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

function sendRequest(baseUrl, path, options = {}) {
    const { method = "GET", body, cookie = SESSION_COOKIE, origin = ALLOWED_ORIGIN } = options;
    const headers = {};
    if (body !== undefined) {
        headers["Content-Type"] = "application/json";
    }
    if (cookie) {
        headers.Cookie = cookie;
    }
    if (origin) {
        headers.Origin = origin;
    }
    return fetch(`${baseUrl}${path}`, {
        method,
        headers,
        body: body !== undefined ? JSON.stringify(body) : undefined
    });
}

describe("QA 1.5 Videogame Catalog, Posts & Comments Flow", () => {
    it(
        "should filter catalog, read details/communities, and create posts/comments when browsing",
        async () => {
        await withCatalogServer(async (baseUrl) => {
            const filteredRes = await sendRequest(
                baseUrl,
                "/api/videogames?genre=Shooter%20%2F%20FPS&platform=PC&search=Val"
            );
            const filteredBody = await filteredRes.json();
            assert.equal(filteredRes.status, 200);
            assert.equal(filteredBody.videogames.length, 1);
            assert.equal(filteredBody.videogames[0].id_videogame, GAME_VAL_ID);

            const filtersRes = await sendRequest(baseUrl, "/api/videogames/filters");
            const filtersBody = await filtersRes.json();
            assert.equal(filtersRes.status, 200);
            assert.ok(filtersBody.genres.includes("RPG"));
            assert.ok(filtersBody.platforms.includes("PC"));

            const detailRes = await sendRequest(baseUrl, `/api/videogames/${GAME_ELDEN_ID}`);
            assert.equal(detailRes.status, 200);
            assert.equal((await detailRes.json()).videogame.name, "Elden Ring");

            const badUuidRes = await sendRequest(baseUrl, "/api/videogames/not-a-uuid");
            assert.equal(badUuidRes.status, 400);

            const missingRes = await sendRequest(baseUrl, `/api/videogames/${GAME_UNKNOWN_ID}`);
            assert.equal(missingRes.status, 404);

            const communitiesRes = await sendRequest(
                baseUrl,
                `/api/videogames/${GAME_ELDEN_ID}/communities`
            );
            const communitiesBody = await communitiesRes.json();
            assert.equal(communitiesRes.status, 200);
            assert.equal(communitiesBody.communities.length, 1);
            assert.equal(communitiesBody.communities[0].name, "Tarnished Co-op");

            const createPostRes = await sendRequest(
                baseUrl,
                `/api/videogames/${GAME_ELDEN_ID}/posts`,
                {
                    method: "POST",
                    body: {
                        content: "Looking for advice on beating Malenia in co-op!",
                        isSpoiler: false
                    }
                }
            );
            const createdPostBody = await createPostRes.json();
            assert.equal(createPostRes.status, 201);
            const postId = createdPostBody.post.id_post;

            const listPostsRes = await sendRequest(
                baseUrl,
                `/api/videogames/${GAME_ELDEN_ID}/posts`
            );
            const listPostsBody = await listPostsRes.json();
            assert.equal(listPostsRes.status, 200);
            assert.equal(listPostsBody.posts.length, 1);
            assert.equal(listPostsBody.posts[0].id_post, postId);

            const createCommentRes = await sendRequest(
                baseUrl,
                `/api/posts/${postId}/comments`,
                {
                    method: "POST",
                    body: { content: "Try freeze pots for Waterfowl Dance!", isSpoiler: false }
                }
            );
            assert.equal(createCommentRes.status, 201);

            const listCommentsRes = await sendRequest(baseUrl, `/api/posts/${postId}/comments`);
            const listCommentsBody = await listCommentsRes.json();
            assert.equal(listCommentsRes.status, 200);
            assert.equal(listCommentsBody.comments.length, 1);
            assert.equal(
                listCommentsBody.comments[0].content,
                "Try freeze pots for Waterfowl Dance!"
            );
        });
    });
});

describe("QA 1.5 Personal Library, Gamer Preferences & LFG Recommendations Flow", () => {
    it(
        "should enforce 1 to 5 active catalog games in personal library when updating profile",
        async () => {
        await withCatalogServer(async (baseUrl) => {
            const zeroGamesRes = await sendRequest(baseUrl, "/api/me/profile", {
                method: "PUT",
                body: {
                    visibleName: "Main Gamer",
                    bio: "Co-op fan",
                    avatarUrl: "",
                    selectedVideogames: []
                }
            });
            assert.equal(zeroGamesRes.status, 400);

            const sixGamesRes = await sendRequest(baseUrl, "/api/me/profile", {
                method: "PUT",
                body: {
                    visibleName: "Main Gamer",
                    bio: "Co-op fan",
                    avatarUrl: "",
                    selectedVideogames: [
                        GAME_ELDEN_ID,
                        GAME_VAL_ID,
                        GAME_HALO_ID,
                        GAME_ZELDA_ID,
                        GAME_SF6_ID,
                        GAME_FIFA_ID
                    ]
                }
            });
            assert.equal(sixGamesRes.status, 400);

            const inactiveGameRes = await sendRequest(baseUrl, "/api/me/profile", {
                method: "PUT",
                body: {
                    visibleName: "Main Gamer",
                    bio: "Co-op fan",
                    avatarUrl: "",
                    selectedVideogames: [GAME_ELDEN_ID, GAME_ARCHIVED_ID]
                }
            });
            assert.equal(inactiveGameRes.status, 400);
            assert.deepEqual(await inactiveGameRes.json(), {
                error: "Selected videogames must belong to the active catalog"
            });

            const validUpdateRes = await sendRequest(baseUrl, "/api/me/profile", {
                method: "PUT",
                body: {
                    visibleName: "Main Gamer",
                    bio: "Ready for co-op sessions",
                    avatarUrl: "/uploads/avatar.png",
                    selectedVideogames: [GAME_ELDEN_ID, GAME_VAL_ID, GAME_ZELDA_ID]
                }
            });
            const validUpdateBody = await validUpdateRes.json();
            assert.equal(validUpdateRes.status, 200);
            assert.equal(validUpdateBody.profile.selectedVideogames.length, 3);
            assert.equal(validUpdateBody.profile.isCompleted, true);

            const getProfileRes = await sendRequest(baseUrl, "/api/me/profile");
            const getProfileBody = await getProfileRes.json();
            assert.equal(getProfileRes.status, 200);
            assert.deepEqual(getProfileBody.profile.selectedVideogames, [
                GAME_ELDEN_ID,
                GAME_VAL_ID,
                GAME_ZELDA_ID
            ]);
        });
    });

    it(
        "should persist preferences, filter LFG players, and validate LFG posts when matchmaking",
        async () => {
        await withCatalogServer(async (baseUrl) => {
            await sendRequest(baseUrl, "/api/me/profile", {
                method: "PUT",
                body: {
                    visibleName: "Main Gamer",
                    bio: "Co-op RPG player",
                    avatarUrl: "",
                    selectedVideogames: [GAME_ELDEN_ID, GAME_VAL_ID]
                }
            });

            const savePrefRes = await sendRequest(baseUrl, "/api/me/gamer-preferences", {
                method: "PUT",
                body: {
                    genres: ["rpg", "shooter"],
                    platforms: ["pc", "playstation"],
                    availability: ["weekdayNights"]
                }
            });
            assert.equal(savePrefRes.status, 200);

            const readPrefRes = await sendRequest(baseUrl, "/api/me/gamer-preferences");
            const readPrefBody = await readPrefRes.json();
            assert.equal(readPrefRes.status, 200);
            assert.deepEqual(readPrefBody.preferences, {
                genres: ["rpg", "shooter"],
                platforms: ["pc", "playstation"],
                availability: ["weekdayNights"]
            });

            const allPlayersRes = await sendRequest(baseUrl, "/api/lfg/players");
            const allPlayersBody = await allPlayersRes.json();
            assert.equal(allPlayersRes.status, 200);
            assert.equal(allPlayersBody.players.length, 2);
            assert.equal(allPlayersBody.players[0].id_user, USER_CANDIDATE_A_ID);
            assert.ok(
                allPlayersBody.players[0].match_percentage
                > allPlayersBody.players[1].match_percentage
            );

            const filteredPlayersQuery = new URLSearchParams({
                gameId: GAME_ELDEN_ID,
                platform: "PC",
                availability: "Weeknights (20:00-23:00)",
                style: "COOPERATIVE",
                onlyAvailable: "true"
            }).toString();
            const filteredPlayersRes = await sendRequest(
                baseUrl,
                `/api/lfg/players?${filteredPlayersQuery}`
            );
            const filteredPlayersBody = await filteredPlayersRes.json();
            assert.equal(filteredPlayersRes.status, 200);
            assert.equal(filteredPlayersBody.players.length, 1);
            assert.equal(filteredPlayersBody.players[0].username, "night_coop");

            const invalidScheduleRes = await sendRequest(baseUrl, "/api/lfg/posts", {
                method: "POST",
                body: {
                    videogameId: GAME_ELDEN_ID,
                    platform: "PC",
                    spotsAvailable: 3,
                    scheduledTime: "25:00-26:00",
                    description: "Co-op boss run tonight on PC"
                }
            });
            assert.equal(invalidScheduleRes.status, 400);

            const invalidSpotsLowRes = await sendRequest(baseUrl, "/api/lfg/posts", {
                method: "POST",
                body: {
                    videogameId: GAME_ELDEN_ID,
                    platform: "PC",
                    spotsAvailable: 0,
                    scheduledTime: "20:00-22:00",
                    description: "Co-op boss run tonight on PC"
                }
            });
            assert.equal(invalidSpotsLowRes.status, 400);

            const invalidSpotsHighRes = await sendRequest(baseUrl, "/api/lfg/posts", {
                method: "POST",
                body: {
                    videogameId: GAME_ELDEN_ID,
                    platform: "PC",
                    spotsAvailable: 17,
                    scheduledTime: "20:00-22:00",
                    description: "Co-op boss run tonight on PC"
                }
            });
            assert.equal(invalidSpotsHighRes.status, 400);

            const createLfgRes = await sendRequest(baseUrl, "/api/lfg/posts", {
                method: "POST",
                body: {
                    videogameId: GAME_ELDEN_ID,
                    platform: "PC",
                    spotsAvailable: 3,
                    scheduledTime: "20:00 - 22:00",
                    description: "Co-op dungeon run on PC, beginners welcome",
                    acceptsBeginners: true
                }
            });
            const createLfgBody = await createLfgRes.json();
            assert.equal(createLfgRes.status, 201);
            assert.equal(createLfgBody.post.scheduled_time, "20:00-22:00");
            assert.equal(createLfgBody.post.spots_available, 3);

            const listLfgRes = await sendRequest(
                baseUrl,
                `/api/lfg/posts?gameId=${GAME_ELDEN_ID}&platform=PC`
            );
            const listLfgBody = await listLfgRes.json();
            assert.equal(listLfgRes.status, 200);
            assert.equal(listLfgBody.posts.length, 1);
            assert.equal(listLfgBody.posts[0].id_lfg, createLfgBody.post.id_lfg);
        });
    });
});
