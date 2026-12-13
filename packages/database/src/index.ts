import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";
import pg from "pg";

export * from "@prisma/client";
export {
  SEED_MANAGERS,
  SEED_PLAYERS,
  type SeedManager,
  type SeedPlayer,
} from "./seed-players.js";

/** Creates a configured PrismaClient backed by @prisma/adapter-pg. */
export function createPrismaClient(connectionString = process.env["DATABASE_URL"]): {
  prisma: PrismaClient;
  pool: pg.Pool;
} {
  if (!connectionString) {
    throw new Error("DATABASE_URL is required to initialize PrismaClient");
  }
  const pool = new pg.Pool({ connectionString });
  const adapter = new PrismaPg(pool);
  const prisma = new PrismaClient({ adapter });
  return { prisma, pool };
}
