const PROFILE_USER_SELECT = {
    id_user: true,
    username: true,
    display_name: true,
    description: true,
    profile_photo_url: true,
    UserVideogames: {
        where: {
            Videogames: {
                status: "ACTIVE"
            }
        },
        select: {
            Videogames: {
                select: {
                    id_videogame: true,
                    name: true,
                    genre: true,
                    platform: true,
                    cover_url: true
                }
            }
        },
        orderBy: {
            added_at: "asc"
        }
    }
};

/**
 * Maps a Prisma User row with UserVideogames into the API profile payload.
 *
 * @param {object|null} user - User row selected with PROFILE_USER_SELECT.
 * @returns {object|null} Mapped profile or null when user is absent.
 */
function mapProfile(user) {
    if (!user) {
        return null;
    }

    const videogames = (user.UserVideogames || []).map((entry) => entry.Videogames);
    const visibleName = user.display_name || "";

    return {
        id_user: user.id_user,
        username: user.username,
        visibleName,
        bio: user.description || "",
        avatarUrl: user.profile_photo_url || "",
        videogames,
        selectedVideogames: videogames.map((game) => game.id_videogame),
        isCompleted: visibleName.trim() !== "" && videogames.length >= 1
    };
}

/**
 * Creates the profile repository owning profile reads and updates for the signed-in user.
 *
 * @param {import("@prisma/client").PrismaClient} prisma - Prisma client instance.
 * @returns {{ findProfileByUserId: Function, updateProfile: Function }} Profile repository operations.
 */
function createProfileRepository(prisma) {
    async function findProfileByUserId(userId) {
        const user = await prisma.user.findUnique({
            where: { id_user: userId },
            select: PROFILE_USER_SELECT
        });
        return mapProfile(user);
    }

    /**
     * Updates the user's profile fields and replaces their personal videogame library
     * inside a single transaction after verifying all videogames are active.
     *
     * @param {string} userId - Account uuid.
     * @param {{ visibleName: string, bio: string, avatarUrl: string, selectedVideogames: string[] }} profileData - Validated profile payload.
     * @returns {Promise<object|{ error: string }|null>} Updated profile, validation error marker, or null if missing.
     */
    async function updateProfile(userId, profileData) {
        return prisma.$transaction(async (tx) => {
            const existingUser = await tx.user.findUnique({
                where: { id_user: userId },
                select: { id_user: true }
            });
            if (!existingUser) {
                return null;
            }

            const activeGames = await tx.videogames.findMany({
                where: {
                    id_videogame: { in: profileData.selectedVideogames },
                    status: "ACTIVE"
                },
                select: { id_videogame: true }
            });
            if (activeGames.length !== profileData.selectedVideogames.length) {
                return { error: "INVALID_VIDEOGAMES" };
            }

            await tx.user.update({
                where: { id_user: userId },
                data: {
                    display_name: profileData.visibleName,
                    description: profileData.bio || null,
                    profile_photo_url: profileData.avatarUrl || null,
                    updated_at: new Date()
                },
                select: { id_user: true }
            });

            await tx.userVideogames.deleteMany({
                where: { id_user: userId }
            });

            await tx.userVideogames.createMany({
                data: profileData.selectedVideogames.map((videogameId) => ({
                    id_user: userId,
                    id_videogame: videogameId
                }))
            });

            const updated = await tx.user.findUnique({
                where: { id_user: userId },
                select: PROFILE_USER_SELECT
            });
            return mapProfile(updated);
        });
    }

    return {
        findProfileByUserId,
        updateProfile
    };
}

module.exports = {
    createProfileRepository,
    mapProfile
};
