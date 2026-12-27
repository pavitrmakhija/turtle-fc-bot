/**
 * Composed PostgreSQL PrismaFootballRepository backed by @turtle/database.
 * Lazily caches instances per PrismaClient and auto-seeds templates/events once.
 */

import type { PrismaClient } from "@turtle/database";
import { getTemplateCatalog } from "./catalog-data.js";
import { seedDefaultEvents } from "./events-pve-service.js";
import { createClubRepoOps } from "./prisma-repository-club.js";
import { createLiveRepoOps } from "./prisma-repository-live.js";
import type { FootballRepository } from "./repository.js";

const repoCache = new WeakMap<PrismaClient, FootballRepository>();
const seededSet = new WeakSet<PrismaClient>();
const seedInFlight = new WeakMap<PrismaClient, Promise<void>>();

/** Returns a FootballRepository backed by PostgreSQL via PrismaClient. */
export function getPrismaFootballRepository(prisma: PrismaClient): FootballRepository {
  let repo = repoCache.get(prisma);
  if (!repo) {
    repo = {
      ...createClubRepoOps(prisma),
      ...createLiveRepoOps(prisma),
    } as FootballRepository;
    repoCache.set(prisma, repo);
  }
  return repo;
}

/** Ensures templates & default seasonal events are seeded once per bot runtime with single-flight lock. */
export async function ensureFootballUniverseSeeded(prisma: PrismaClient): Promise<FootballRepository> {
  const repo = getPrismaFootballRepository(prisma);
  if (seededSet.has(prisma)) return repo;
  let pending = seedInFlight.get(prisma);
  if (!pending) {
    pending = (async () => {
      await repo.ensureTemplatesSeeded(getTemplateCatalog());
      await seedDefaultEvents(repo);
      seededSet.add(prisma);
    })();
    seedInFlight.set(prisma, pending);
  }
  try {
    await pending;
  } finally {
    seedInFlight.delete(prisma);
  }
  return repo;
}
