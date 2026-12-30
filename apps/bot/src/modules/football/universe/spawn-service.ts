/**
 * Stage 1: Weighted Football Player Spawn System with hints, normalized alias matching,
 * rate-limiting against machine-speed guessing, expiry, atomic claims, and daily guaranteed drops.
 */

import { ECONOMY_CONFIG, SPAWN_CATEGORY_TABLES, SPAWN_RARITY_TABLES } from "./balance.js";
import { normalizeText } from "../catalog.js";
import type { FootballRepository, TxResult } from "./repository.js";
import { pickOne, pickWeighted, type RngFn } from "./rng.js";
import { getClubBadge, getCountryFlagEmoji } from "./season01-emojis.js";
import type {
  ActiveSpawnData,
  FootballRarity,
  OwnedCardData,
  PlayerTemplateData,
  SeasonCardCategory,
  SpawnConfigData,
  SpawnKind,
} from "./types.js";

const guessCooldowns = new Map<string, number>();

/** Checks whether a user's guess matches a template's name, surname, or normalized aliases. */
export function matchesTemplateGuess(guess: string, template: Pick<PlayerTemplateData, "name" | "aliases">): boolean {
  const norm = normalizeText(guess);
  if (norm.length < 2) return false;
  const accepted = new Set<string>([
    normalizeText(template.name),
    ...template.aliases.map(normalizeText),
  ]);
  const parts = normalizeText(template.name).split(" ");
  const lastName = parts[parts.length - 1];
  if (lastName && lastName.length >= 4) accepted.add(lastName);
  return accepted.has(norm);
}

/** Builds progressively clearer hints for an active spawn. */
export function buildSpawnHint(template: PlayerTemplateData, hintLevel = 0): string {
  const masked = template.name
    .trim()
    .toUpperCase()
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => {
      const chars = Array.from(word);
      if (chars.length <= 1) return chars[0] ?? "?";
      const reveal = hintLevel >= 2 ? Math.min(2, chars.length) : 1;
      return `${chars.slice(0, reveal).join("")}${"-".repeat(Math.max(0, chars.length - reveal))}`;
    })
    .join(" ");
  const extras = [
    `Position: \`${template.primaryPos}\``,
    `Country: ${getCountryFlagEmoji(template.nationality)}`,
    `League: ${template.league}`,
  ];
  if (hintLevel >= 1) extras.push(`Club: ${getClubBadge(template.club)}`);
  return `${extras.join(" • ")}\n**Name Hint:** \`${masked}\``;
}

/** Rolls a player template using the configured weighted spawn table. */
export function rollTemplateForSpawn(
  templates: readonly PlayerTemplateData[],
  kind: SpawnKind,
  rng: RngFn = Math.random,
  filter?: { club?: string | undefined; league?: string | undefined; eventOnly?: boolean | undefined },
): PlayerTemplateData {
  const filtered = templates.filter((t) => {
    if (filter?.club && t.club.toLowerCase() !== filter.club.toLowerCase()) return false;
    if (filter?.league && t.league.toLowerCase() !== filter.league.toLowerCase()) return false;
    if (filter?.eventOnly && t.cardVersion !== "EVENT_EXCLUSIVE" && t.rarity !== "CHAMPION" && t.rarity !== "WORLD_CLASS") return false;
    return true;
  });
  const pool = filtered.length > 0 ? filtered : templates;
  const catTable = SPAWN_CATEGORY_TABLES[kind];
  const catEntries = (Object.entries(catTable) as Array<[SeasonCardCategory, number | undefined]>)
    .filter(([, w]) => (w ?? 0) > 0)
    .filter(([c]) => pool.some((t) => t.category === c))
    .map(([value, weight]) => ({ value, weight: weight! }));

  if (catEntries.length > 0) {
    const category = pickWeighted(catEntries, rng);
    const candidates = pool.filter((t) => t.category === category);
    return pickOne(candidates.length > 0 ? candidates : pool, rng);
  }

  const table = SPAWN_RARITY_TABLES[kind];
  const entries = (Object.entries(table) as Array<[FootballRarity, number]>)
    .filter(([r, w]) => w > 0 && pool.some((t) => t.rarity === r))
    .map(([value, weight]) => ({ value, weight }));
  const rarity = entries.length > 0 ? pickWeighted(entries, rng) : pool[0]!.rarity;
  const candidates = pool.filter((t) => t.rarity === rarity);
  return pickOne(candidates.length > 0 ? candidates : pool, rng);
}

/** Runs one scheduled tick for every guild with an enabled auto-spawn channel (e.g. every 15 minutes). */
export async function runAutoSpawnTick(
  repo: FootballRepository,
  onSpawnReady: (cfg: SpawnConfigData, spawn: ActiveSpawnData, template: PlayerTemplateData) => Promise<void>,
  now = new Date(),
  rng: RngFn = Math.random,
): Promise<number> {
  const configs = await repo.listAutoSpawnConfigs();
  let spawnedCount = 0;
  for (const cfg of configs) {
    if (!cfg.autoSpawnEnabled || !cfg.autoSpawnChannelId || cfg.pausedFeatures.includes("spawns")) continue;
    const intervalMs = Math.max(1, cfg.autoSpawnIntervalMin || 15) * 60_000;
    const lastMs = cfg.lastAutoSpawnAt ? new Date(cfg.lastAutoSpawnAt).getTime() : 0;
    if (lastMs > 0 && now.getTime() - lastMs < intervalMs) continue;

    await repo.upsertSpawnConfig(cfg.guildId, { lastAutoSpawnAt: now });
    const { spawn, template } = await createSpawnInChannel(repo, cfg.guildId, cfg.autoSpawnChannelId, "STANDARD", { rng });
    await onSpawnReady(cfg, spawn, template);
    spawnedCount += 1;
  }
  return spawnedCount;
}

/** Spawns a player into a channel using guild spawn config and returns spawn + template. */
export async function createSpawnInChannel(
  repo: FootballRepository,
  guildId: string,
  channelId: string,
  kind: SpawnKind = "STANDARD",
  options?: { club?: string; league?: string; ttlSec?: number; rng?: RngFn },
): Promise<{ spawn: ActiveSpawnData; template: PlayerTemplateData }> {
  const [cfg, templates] = await Promise.all([repo.getSpawnConfig(guildId), repo.listTemplates()]);
  const template = rollTemplateForSpawn(templates, kind, options?.rng ?? Math.random, {
    club: options?.club,
    league: options?.league,
    eventOnly: kind === "EVENT",
  });
  const ttl = options?.ttlSec ?? cfg.spawnTtlSec ?? ECONOMY_CONFIG.spawnDefaultTtlSec;
  const spawn = await repo.createActiveSpawn({
    guildId,
    channelId,
    messageId: null,
    templateId: template.id,
    spawnKind: kind,
    hintLevel: kind === "MYSTERY" ? 0 : 1,
    expiresAt: new Date(Date.now() + ttl * 1000),
  });
  return { spawn, template };
}

/** Checks anti-spam guessing cooldown; returns true if user is allowed to guess right now. */
export function checkGuessRateLimit(userId: string, channelId: string, now = Date.now()): boolean {
  const key = `${userId}:${channelId}`;
  const last = guessCooldowns.get(key) ?? 0;
  if (now - last < ECONOMY_CONFIG.guessCooldownSec * 1000) return false;
  guessCooldowns.set(key, now);
  return true;
}

export function resetGuessRateLimits(): void {
  guessCooldowns.clear();
}

/** Atomically claims an active spawn if the normalized name guess matches. */
export async function attemptClaimSpawn(
  repo: FootballRepository,
  channelId: string,
  userId: string,
  guess: string,
  options?: { bypassRateLimit?: boolean; now?: number },
): Promise<TxResult<{ spawn: ActiveSpawnData; card: OwnedCardData; template: PlayerTemplateData; coinsEarned: number }>> {
  const club = await repo.getClub(userId);
  if (!club) return { ok: false, error: "Found a club first with `/fc start`!" };

  if (!options?.bypassRateLimit && !checkGuessRateLimit(userId, channelId, options?.now)) {
    return { ok: false, error: `Slow down! Wait ${ECONOMY_CONFIG.guessCooldownSec}s between guesses.` };
  }

  const spawn = await repo.getActiveSpawn(channelId);
  if (!spawn) return { ok: false, error: "There is no active player spawn in this channel right now." };

  const template = await repo.getTemplate(spawn.templateId);
  if (!template) return { ok: false, error: "Spawned player template no longer exists." };

  if (!matchesTemplateGuess(guess, template)) {
    return { ok: false, error: `❌ **${guess}** isn't correct! Check the clues and try again.` };
  }

  const coinsEarned =
    template.rarity === "LEGENDARY"
      ? 250
      : template.rarity === "WORLD_CLASS"
        ? 180
        : template.rarity === "CHAMPION"
          ? 140
          : 90;

  const claimRes = await repo.claimSpawnAtomic(spawn.id, userId, coinsEarned);
  if (!claimRes.ok) return { ok: false, error: claimRes.error };

  return {
    ok: true,
    data: { spawn: claimRes.data!.spawn, card: claimRes.data!.card, template, coinsEarned },
  };
}

/** Grants one guaranteed daily player acquisition so casual players always progress. */
export async function claimDailyGuaranteedPlayer(
  repo: FootballRepository,
  userId: string,
  rng: RngFn = Math.random,
  now = new Date(),
): Promise<TxResult<{ template: PlayerTemplateData; card: OwnedCardData }>> {
  const club = await repo.getClub(userId);
  if (!club) return { ok: false, error: "Found a club first with `/fc start`!" };

  const periodKey = now.toISOString().slice(0, 10);
  const claimRes = await repo.claimRewardOnce(
    userId,
    "daily_player",
    periodKey,
    { COINS: 150, TRAINING_XP: 100 },
    "DAILY_PLAYER_BONUS",
  );
  if (!claimRes.ok) return { ok: false, error: "You already claimed today's guaranteed player! Come back after 00:00 UTC." };

  const templates = await repo.listTemplates();
  const template = rollTemplateForSpawn(templates, "RARE", rng);
  const card = await repo.grantCard(userId, template.id, "DAILY_GUARANTEED");
  return { ok: true, data: { template, card } };
}
