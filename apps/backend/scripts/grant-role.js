const { createPrismaClient } = require("../src/db/prisma");

const VALID_ROLES = new Set(["USER", "MODERATOR", "ADMIN"]);

/**
 * Grants a persisted role (USER, MODERATOR, ADMIN) to an account by username.
 * Usage: npm run grant-role -- <username> [ADMIN|MODERATOR|USER]
 */
async function main() {
    const [, , rawUsername, rawRole = "ADMIN"] = process.argv;
    if (!rawUsername) {
        console.error("Usage: npm run grant-role -- <username> [ADMIN|MODERATOR|USER]");
        process.exit(1);
    }

    const role = rawRole.toUpperCase();
    if (!VALID_ROLES.has(role)) {
        console.error(`Invalid role "${rawRole}". Expected USER, MODERATOR, or ADMIN.`);
        process.exit(1);
    }

    const prisma = createPrismaClient();
    try {
        const user = await prisma.user.findFirst({
            where: { username: { equals: rawUsername.trim(), mode: "insensitive" } },
            select: { id_user: true, username: true, role: true }
        });
        if (!user) {
            console.error(`User "${rawUsername}" not found.`);
            process.exit(1);
        }

        const updated = await prisma.user.update({
            where: { id_user: user.id_user },
            data: { role, updated_at: new Date() },
            select: { id_user: true, username: true, role: true }
        });
        console.log(`Updated @${updated.username}: ${user.role} -> ${updated.role}`);
    } finally {
        await prisma.$disconnect();
    }
}

main().catch((error) => {
    console.error("Failed to update user role:", error);
    process.exit(1);
});
