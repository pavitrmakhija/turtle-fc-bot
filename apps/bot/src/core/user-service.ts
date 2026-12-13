import type { GuildConfig, PrismaClient, User } from "@turtle/database";

/** Ensures a Discord user exists in the database and refreshes their username. */
export async function ensureUser(
  prisma: PrismaClient,
  userId: string,
  username: string,
): Promise<User> {
  return prisma.user.upsert({
    where: { id: userId },
    update: { username },
    create: { id: userId, username },
  });
}

/** Ensures a guild configuration row exists in the database. */
export async function ensureGuildConfig(
  prisma: PrismaClient,
  guildId: string,
): Promise<GuildConfig> {
  return prisma.guildConfig.upsert({
    where: { guildId },
    update: {},
    create: { guildId },
  });
}
