import fs from "node:fs";
import path from "node:path";
import dotenv from "dotenv";

export interface BotEnv {
  discordToken: string;
  clientId: string;
  ownerId: string;
  adminIds: string[];
  databaseUrl: string;
  redisUrl: string | undefined;
  matchEngineUrl: string;
  devGuildId: string | undefined;
}

/** Loads .env from apps/bot or monorepo root and validates required settings. */
export function loadEnv(): BotEnv {
  const candidates = [
    path.resolve(process.cwd(), ".env"),
    path.resolve(process.cwd(), "../../.env"),
  ];
  for (const file of candidates) {
    if (fs.existsSync(file)) {
      dotenv.config({ path: file });
      break;
    }
  }

  const requireVar = (key: string): string => {
    const val = process.env[key]?.trim();
    if (!val) {
      throw new Error(`Missing required environment variable: ${key}`);
    }
    return val;
  };

  const adminIds = (process.env["ADMIN_IDS"] ?? "")
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean);

  return {
    discordToken: requireVar("DISCORD_TOKEN"),
    clientId: requireVar("DISCORD_CLIENT_ID"),
    ownerId: requireVar("OWNER_ID"),
    adminIds,
    databaseUrl: requireVar("DATABASE_URL"),
    redisUrl: process.env["REDIS_URL"]?.trim() || undefined,
    matchEngineUrl: process.env["MATCH_ENGINE_URL"]?.trim() || "http://127.0.0.1:8080",
    devGuildId: process.env["DEV_GUILD_ID"]?.trim() || undefined,
  };
}
