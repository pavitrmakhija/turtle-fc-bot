/**
 * Stage 6: Data-driven seasonal events, PvE CPU clubs & campaigns with daily
 * diminishing returns, and audited Football Universe administration controls.
 */

import { ECONOMY_CONFIG } from "./balance.js";
import type { FootballRepository, TxResult } from "./repository.js";
import type { FootballEventData, ResourceBundle, SpawnConfigData, SpawnKind, TacticsConfig } from "./types.js";

export const DEFAULT_EVENTS: ReadonlyArray<Omit<FootballEventData, "updatedAt">> = [
  {
    key: "continental_clash",
    name: "Continental Clash",
    kind: "TOURNAMENT",
    description: "Build a national-team XI and battle for Continent Glory rewards!",
    configJson: { bonusResource: "STARS", spawnBoost: "EVENT" },
    enabled: true, startsAt: null, endsAt: null,
  },
  {
    key: "derby_weekend",
    name: "Derby Weekend",
    kind: "RIVALRY",
    description: "Club rivalry objectives & boosted derby player spawns.",
    configJson: { spawnKind: "CLUB", bonusCoins: 200 },
    enabled: true, startsAt: null, endsAt: null,
  },
  {
    key: "rising_xi",
    name: "Rising XI",
    kind: "DEVELOPMENT",
    description: "Extra Training XP from matches featuring Rising Star prospects.",
    configJson: { xpMult: 1.5 },
    enabled: true, startsAt: null, endsAt: null,
  },
  {
    key: "tactical_trials",
    name: "Tactical Trials",
    kind: "CHALLENGE",
    description: "Win using 3-back formations or Possession play for bonus Rank Tokens.",
    configJson: { requiredFormation: "3-5-2", bonusTokens: 15 },
    enabled: true, startsAt: null, endsAt: null,
  },
  {
    key: "legends_circuit",
    name: "Legends Circuit",
    kind: "PVE",
    description: "Challenge historically inspired CPU squads up the Legend ladder.",
    configJson: { bossOvr: 92 },
    enabled: true, startsAt: null, endsAt: null,
  },
  {
    key: "road_to_glory",
    name: "Road to Glory",
    kind: "SEASON",
    description: "Seasonal progression climb against progressively stronger CPU rivals.",
    configJson: { stages: 6 },
    enabled: true, startsAt: null, endsAt: null,
  },
];

export interface CpuClubProfile {
  key: string;
  mode: "TRAINING" | "ACADEMY_CUP" | "LEAGUE_TOUR" | "TACTICAL_CHALLENGE" | "BOSS_CLUB" | "CAMPAIGN";
  name: string;
  ovr: number;
  difficulty: "EASY" | "NORMAL" | "HARD";
  tactics: TacticsConfig;
  baseReward: ResourceBundle;
}

export const PVE_CPU_CLUBS: readonly CpuClubProfile[] = [
  { key: "training_xi", mode: "TRAINING", name: "🤖 Training Academy XI", ovr: 62, difficulty: "EASY", tactics: { mentality: "BALANCED", buildUp: "SHORT_PASSING", defensiveApproach: "MID_BLOCK", width: "BALANCED", defensiveLine: "BALANCED" }, baseReward: { COINS: 160, TRAINING_XP: 120 } },
  { key: "academy_cup", mode: "ACADEMY_CUP", name: "🤖 Northside Scholars", ovr: 69, difficulty: "EASY", tactics: { mentality: "BALANCED", buildUp: "DIRECT_PASSING", defensiveApproach: "MID_BLOCK", width: "WIDE", defensiveLine: "BALANCED" }, baseReward: { COINS: 240, RANK_TOKENS: 6, TRAINING_XP: 150 } },
  { key: "league_tour", mode: "LEAGUE_TOUR", name: "🤖 Metro United CPU", ovr: 76, difficulty: "NORMAL", tactics: { mentality: "ATTACKING", buildUp: "COUNTERATTACK", defensiveApproach: "HIGH_PRESS", width: "WIDE", defensiveLine: "HIGH" }, baseReward: { COINS: 320, GEMS: 10, RANK_TOKENS: 10 } },
  { key: "tactical_challenge", mode: "TACTICAL_CHALLENGE", name: "🤖 Iron Wall Athletic", ovr: 82, difficulty: "NORMAL", tactics: { mentality: "DEFENSIVE", buildUp: "COUNTERATTACK", defensiveApproach: "LOW_BLOCK", width: "NARROW", defensiveLine: "DEEP" }, baseReward: { COINS: 420, RANK_TOKENS: 16, STARS: 2 } },
  { key: "boss_club", mode: "BOSS_CLUB", name: "🤖 Royal Classics Boss XI", ovr: 89, difficulty: "HARD", tactics: { mentality: "ATTACKING", buildUp: "POSSESSION", defensiveApproach: "HIGH_PRESS", width: "BALANCED", defensiveLine: "HIGH" }, baseReward: { COINS: 650, GEMS: 25, RANK_TOKENS: 24, STARS: 4 } },
  { key: "campaign_champions", mode: "CAMPAIGN", name: "🤖 Eternal Legends XI", ovr: 93, difficulty: "HARD", tactics: { mentality: "BALANCED", buildUp: "POSSESSION", defensiveApproach: "MID_BLOCK", width: "WIDE", defensiveLine: "BALANCED" }, baseReward: { COINS: 800, GEMS: 35, RANK_TOKENS: 30, STARS: 5 } },
];

/** Ensures default configurable events exist inside persistence. */
export async function seedDefaultEvents(repo: FootballRepository): Promise<FootballEventData[]> {
  const existing = await repo.listEvents();
  const keys = new Set(existing.map((e) => e.key));
  for (const ev of DEFAULT_EVENTS) {
    if (!keys.has(ev.key)) await repo.upsertEvent(ev);
  }
  return repo.listEvents();
}

/** Applies diminishing returns on PvE rewards after N daily matches to prevent inflation. */
export function scalePveReward(base: ResourceBundle, dailyMatchesAlreadyPlayed: number): ResourceBundle {
  const mult = dailyMatchesAlreadyPlayed < ECONOMY_CONFIG.pveDailyFullRewardMatches ? 1.0 : dailyMatchesAlreadyPlayed < 10 ? 0.5 : 0.25;
  const out: ResourceBundle = {};
  for (const [k, v] of Object.entries(base) as Array<[keyof ResourceBundle, number | undefined]>) {
    if (v) out[k] = Math.max(1, Math.round(v * mult));
  }
  return out;
}

/** Checks whether a football feature is paused by guild admins. */
export async function isFeaturePaused(repo: FootballRepository, guildId: string, feature: string): Promise<boolean> {
  const cfg = await repo.getSpawnConfig(guildId);
  return cfg.pausedFeatures.includes(feature.toLowerCase());
}

/** Audited admin actions (caller must verify Discord Administrator/owner permission first). */
export async function adminConfigureSpawns(
  repo: FootballRepository,
  guildId: string,
  actorId: string,
  patch: {
    enabled?: boolean | undefined;
    channelIds?: string[] | undefined;
    messagesPerSpawn?: number | undefined;
    cooldownSec?: number | undefined;
    activeEventKey?: string | null | undefined;
    autoSpawnChannelId?: string | null | undefined;
    autoSpawnIntervalMin?: number | undefined;
    autoSpawnEnabled?: boolean | undefined;
    lastAutoSpawnAt?: Date | null | undefined;
  },
) {
  const cleanPatch: Partial<SpawnConfigData> = { updatedBy: actorId };
  if (patch.enabled !== undefined) cleanPatch.enabled = patch.enabled;
  if (patch.channelIds !== undefined) cleanPatch.channelIds = patch.channelIds;
  if (patch.messagesPerSpawn !== undefined) cleanPatch.messagesPerSpawn = Math.max(5, Math.min(200, patch.messagesPerSpawn));
  if (patch.cooldownSec !== undefined) cleanPatch.cooldownSec = Math.max(30, Math.min(3600, patch.cooldownSec));
  if (patch.activeEventKey !== undefined) cleanPatch.activeEventKey = patch.activeEventKey;
  if (patch.autoSpawnChannelId !== undefined) cleanPatch.autoSpawnChannelId = patch.autoSpawnChannelId;
  if (patch.autoSpawnIntervalMin !== undefined) cleanPatch.autoSpawnIntervalMin = Math.max(1, Math.min(1440, patch.autoSpawnIntervalMin));
  if (patch.autoSpawnEnabled !== undefined) cleanPatch.autoSpawnEnabled = patch.autoSpawnEnabled;
  if (patch.lastAutoSpawnAt !== undefined) cleanPatch.lastAutoSpawnAt = patch.lastAutoSpawnAt;
  const updated = await repo.upsertSpawnConfig(guildId, cleanPatch);
  await repo.appendAdminAudit(guildId, actorId, "SPAWN_CONFIG_UPDATE", patch);
  return updated;
}

export async function adminToggleFeaturePause(
  repo: FootballRepository,
  guildId: string,
  actorId: string,
  feature: string,
  pause: boolean,
) {
  const cfg = await repo.getSpawnConfig(guildId);
  const f = feature.toLowerCase();
  const next = pause ? Array.from(new Set([...cfg.pausedFeatures, f])) : cfg.pausedFeatures.filter((x) => x !== f);
  const updated = await repo.upsertSpawnConfig(guildId, { pausedFeatures: next, updatedBy: actorId });
  await repo.appendAdminAudit(guildId, actorId, pause ? "FEATURE_PAUSE" : "FEATURE_RESUME", { feature: f });
  return updated;
}

export async function adminFixCardOwnership(
  repo: FootballRepository,
  guildId: string,
  actorId: string,
  cardId: string,
  newOwnerId: string,
): Promise<TxResult<true>> {
  const card = await repo.getOwnedCard(cardId);
  if (!card) return { ok: false, error: "Card not found." };
  const prevOwner = card.ownerId;
  await repo.updateOwnedCard(cardId, { reservedReason: null, ownerId: newOwnerId, acquiredVia: "ADMIN_FIX" });
  await repo.recordDiscovery(newOwnerId, card.templateId, "ADMIN_FIX");
  await repo.appendAdminAudit(guildId, actorId, "FIX_CARD_OWNER", { cardId, prevOwner, newOwnerId });
  return { ok: true, data: true };
}

export async function adminToggleEvent(
  repo: FootballRepository,
  guildId: string,
  actorId: string,
  eventKey: string,
  enabled: boolean,
): Promise<TxResult<FootballEventData>> {
  await seedDefaultEvents(repo);
  const ev = (await repo.listEvents()).find((e) => e.key === eventKey);
  if (!ev) return { ok: false, error: `Unknown event \`${eventKey}\`.` };
  const updated = await repo.upsertEvent({ ...ev, enabled });
  await repo.appendAdminAudit(guildId, actorId, "EVENT_TOGGLE", { eventKey, enabled });
  return { ok: true, data: updated };
}

export function isValidSpawnKind(value: string): value is SpawnKind {
  return ["STANDARD", "RARE", "MYSTERY", "EVENT", "LEGEND", "CLUB", "COMMUNITY"].includes(value);
}
