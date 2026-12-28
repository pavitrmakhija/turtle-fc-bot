/**
 * Stage 1: Club creation (randomized balanced 11+5 beginner squad),
 * profile management, XP leveling, achievements, and Football Dex progression.
 */

import {
  DEX_MILESTONES,
  ECONOMY_CONFIG,
  divisionIndex,
  xpForNextLevel,
} from "./balance.js";
import { computeEffectiveCard, getTemplateCatalog, posToRoleGroup } from "./catalog-data.js";
import type { FootballRepository, TxResult } from "./repository.js";
import { createSeededRng, hashSeed, shuffle } from "./rng.js";
import type {
  FootballClubData,
  FootballDivision,
  FootballRarity,
  OwnedCardView,
  PlayerTemplateData,
  SquadSlotData,
} from "./types.js";

export const STARTER_433_SLOTS: ReadonlyArray<{ label: string; group: "GK" | "DEF" | "MID" | "FWD"; accept: string[] }> = [
  { label: "GK", group: "GK", accept: ["GK"] },
  { label: "LB", group: "DEF", accept: ["LB", "LWB"] },
  { label: "LCB", group: "DEF", accept: ["CB"] },
  { label: "RCB", group: "DEF", accept: ["CB"] },
  { label: "RB", group: "DEF", accept: ["RB", "RWB"] },
  { label: "LCM", group: "MID", accept: ["CM", "CDM", "CAM"] },
  { label: "CM", group: "MID", accept: ["CDM", "CM"] },
  { label: "RCM", group: "MID", accept: ["CM", "CAM", "CDM"] },
  { label: "LW", group: "FWD", accept: ["LW", "LM"] },
  { label: "ST", group: "FWD", accept: ["ST", "CF"] },
  { label: "RW", group: "FWD", accept: ["RW", "RM"] },
  // 5 Substitutes
  { label: "SUB1", group: "GK", accept: ["GK"] },
  { label: "SUB2", group: "DEF", accept: ["CB", "LB", "RB"] },
  { label: "SUB3", group: "MID", accept: ["CM", "CDM", "CAM"] },
  { label: "SUB4", group: "FWD", accept: ["LW", "RW", "LM", "RM"] },
  { label: "SUB5", group: "FWD", accept: ["ST", "CF"] },
];

/** Builds a balanced, non-identical 16-player beginner squad (11 starters + 5 subs). */
export function pickStarterSquadTemplates(seedInput: string): PlayerTemplateData[] {
  const rng = createSeededRng(hashSeed(seedInput));
  const pool = getTemplateCatalog().filter((t) => t.isBeginnerPool);
  const usedIds = new Set<string>();
  const picked: PlayerTemplateData[] = [];

  for (const slot of STARTER_433_SLOTS) {
    const exact = shuffle(
      pool.filter((t) => !usedIds.has(t.id) && slot.accept.includes(t.primaryPos)),
      rng,
    );
    const fallback = shuffle(
      pool.filter((t) => !usedIds.has(t.id) && posToRoleGroup(t.primaryPos) === slot.group),
      rng,
    );
    const chosen = exact[0] ?? fallback[0] ?? shuffle(pool.filter((t) => !usedIds.has(t.id)), rng)[0]!;
    usedIds.add(chosen.id);
    picked.push(chosen);
  }
  return picked;
}

/** Creates a user's persistent FootballClub with randomized 11+5 starter squad and wallet. */
export async function startFootballClub(
  repo: FootballRepository,
  userId: string,
  username: string,
  options?: { name?: string | undefined; badge?: string | undefined; abbreviation?: string | undefined; seed?: string | undefined },
): Promise<TxResult<{ club: FootballClubData; starterCount: number }>> {
  const existing = await repo.getClub(userId);
  if (existing) return { ok: false, error: "You already manage a football club!" };

  const cleanName = (options?.name?.trim() || `${username} FC`).slice(0, 28);
  const abbr = (options?.abbreviation?.trim() || cleanName.replace(/[^A-Za-z]/g, "").slice(0, 3) || "TFC").toUpperCase();
  const badge = options?.badge?.trim() || "⚽";
  const templates = pickStarterSquadTemplates(options?.seed ?? `${userId}:${Date.now()}`);

  const now = new Date();
  const club: FootballClubData = {
    userId,
    name: cleanName,
    badge,
    abbreviation: abbr,
    level: 1,
    xp: 0,
    division: "ROOKIE",
    highestDivision: "ROOKIE",
    mmr: 1000,
    seasonStars: 0,
    matchesPlayed: 0,
    wins: 0,
    draws: 0,
    losses: 0,
    goalsFor: 0,
    goalsAgainst: 0,
    cleanSheets: 0,
    currentStreak: 0,
    bestStreak: 0,
    tournamentWins: 0,
    playersTrained: 0,
    successfulTrades: 0,
    circuitWins: 0,
    circuitGoals: 0,
    circuitAttempts: 0,
    activePresetSlot: 1,
    trophies: [],
    featuredBadges: [],
    createdAt: now,
    updatedAt: now,
  };

  const slots: SquadSlotData[] = STARTER_433_SLOTS.map((def, idx) => ({
    slotIndex: idx,
    slotLabel: def.label,
    roleGroup: def.group,
    ownedCardId: templates[idx]!.id, // Replaced atomically with real OwnedCard IDs inside repo
  }));

  const res = await repo.createClubAtomic(
    club,
    ECONOMY_CONFIG.starterWallet,
    templates.map((t) => ({ templateId: t.id, acquiredVia: "STARTER" })),
    {
      userId,
      slotNumber: 1,
      name: "Main Squad",
      formation: "4-3-3",
      captainCardId: null,
      penaltyCardId: null,
      freeKickCardId: null,
      cornerCardId: null,
      mentality: "BALANCED",
      buildUp: "SHORT_PASSING",
      defensiveApproach: "MID_BLOCK",
      width: "BALANCED",
      defensiveLine: "BALANCED",
      isActive: true,
      slots,
    },
  );
  if (!res.ok) return { ok: false, error: res.error };

  // Assign default captain/set-piece takers to top starter cards.
  const presets = await repo.listSquadPresets(userId);
  if (presets[0] && res.data) {
    const firstCards = res.data.cards;
    await repo.saveSquadPreset({
      ...presets[0],
      captainCardId: firstCards[6]?.id ?? firstCards[0]?.id ?? null,
      penaltyCardId: firstCards[9]?.id ?? firstCards[0]?.id ?? null,
      freeKickCardId: firstCards[8]?.id ?? firstCards[0]?.id ?? null,
      cornerCardId: firstCards[10]?.id ?? firstCards[0]?.id ?? null,
    });
  }

  await repo.unlockAchievement(userId, "FIRST_SIGNING");
  return { ok: true, data: { club: res.data!.club, starterCount: templates.length } };
}

/** Customizes club name, badge emoji, or abbreviation. */
export async function customizeClub(
  repo: FootballRepository,
  userId: string,
  patch: { name?: string | undefined; badge?: string | undefined; abbreviation?: string | undefined },
): Promise<TxResult<FootballClubData>> {
  const club = await repo.getClub(userId);
  if (!club) return { ok: false, error: "Found a club first with `/football start`." };
  const next = await repo.updateClub(userId, {
    ...(patch.name ? { name: patch.name.trim().slice(0, 28) } : {}),
    ...(patch.badge ? { badge: patch.badge.trim().slice(0, 8) } : {}),
    ...(patch.abbreviation ? { abbreviation: patch.abbreviation.trim().toUpperCase().slice(0, 4) } : {}),
  });
  return { ok: true, data: next };
}

/** Grants Club XP and handles level-ups cleanly. */
export async function grantClubXp(
  repo: FootballRepository,
  userId: string,
  xpAmount: number,
): Promise<{ club: FootballClubData; leveledUp: boolean }> {
  const club = await repo.getClub(userId);
  if (!club) throw new Error(`Club not found: ${userId}`);
  let { level, xp } = club;
  xp += xpAmount;
  let leveledUp = false;
  while (xp >= xpForNextLevel(level)) {
    xp -= xpForNextLevel(level);
    level += 1;
    leveledUp = true;
  }
  const updated = await repo.updateClub(userId, { level, xp });
  if (level >= 10) await repo.unlockAchievement(userId, "CLUB_LEGEND");
  return { club: updated, leveledUp };
}

/** Updates highest division reached if promoted. */
export function resolveHighestDivision(current: FootballDivision, candidate: FootballDivision): FootballDivision {
  return divisionIndex(candidate) > divisionIndex(current) ? candidate : current;
}

/** Returns owned cards hydrated with template metadata, effective OVR, and stats. */
export async function getOwnedCardViews(repo: FootballRepository, userId: string): Promise<OwnedCardView[]> {
  const [cards, templates] = await Promise.all([repo.listOwnedCards(userId), repo.listTemplates()]);
  const map = new Map(templates.map((t) => [t.id, t]));
  const views: OwnedCardView[] = [];
  for (const c of cards) {
    const template = map.get(c.templateId) ?? (await repo.getTemplate(c.templateId));
    if (!template) continue;
    const { effectiveOvr, effectiveStats } = computeEffectiveCard(template, c);
    views.push({ ...c, template, effectiveOvr, effectiveStats });
  }
  return views.sort((a, b) => b.effectiveOvr - a.effectiveOvr);
}

export interface DexFilter {
  mode?: "all" | "owned" | "missing" | undefined;
  league?: string | undefined;
  club?: string | undefined;
  nationality?: string | undefined;
  rarity?: FootballRarity | undefined;
  position?: string | undefined;
  version?: string | undefined;
}

export interface DexSummary {
  totalTemplates: number;
  discoveredCount: number;
  ownedUniqueCount: number;
  totalInstances: number;
  completionPct: number;
  byLeague: Array<{ name: string; found: number; total: number; pct: number }>;
  byRarity: Array<{ name: FootballRarity; found: number; total: number }>;
  entries: Array<{ template: PlayerTemplateData; discovered: boolean; ownedCount: number }>;
  claimableMilestones: Array<{ key: string; count: number; reward: Record<string, number> }>;
}

/** Computes Football Dex discovery stats (persisted separately from current ownership). */
export async function getFootballDex(
  repo: FootballRepository,
  userId: string,
  filter?: DexFilter,
): Promise<DexSummary> {
  const [templates, discoveries, owned] = await Promise.all([
    repo.listTemplates(),
    repo.listDiscoveries(userId),
    repo.listOwnedCards(userId),
  ]);
  const discSet = new Set(discoveries.map((d) => d.templateId));
  const ownedCounts = new Map<string, number>();
  for (const c of owned) ownedCounts.set(c.templateId, (ownedCounts.get(c.templateId) ?? 0) + 1);

  const leagueTotals = new Map<string, { found: number; total: number }>();
  const rarityTotals = new Map<FootballRarity, { found: number; total: number }>();
  for (const t of templates) {
    const d = discSet.has(t.id);
    const l = leagueTotals.get(t.league) ?? { found: 0, total: 0 };
    l.total += 1;
    if (d) l.found += 1;
    leagueTotals.set(t.league, l);

    const r = rarityTotals.get(t.rarity) ?? { found: 0, total: 0 };
    r.total += 1;
    if (d) r.found += 1;
    rarityTotals.set(t.rarity, r);
  }

  const entries = templates
    .filter((t) => {
      const d = discSet.has(t.id);
      if (filter?.mode === "owned" && (ownedCounts.get(t.id) ?? 0) === 0) return false;
      if (filter?.mode === "missing" && d) return false;
      if (filter?.league && t.league.toLowerCase() !== filter.league.toLowerCase()) return false;
      if (filter?.club && t.club.toLowerCase() !== filter.club.toLowerCase()) return false;
      if (filter?.nationality && t.nationality.toLowerCase() !== filter.nationality.toLowerCase()) return false;
      if (filter?.rarity && t.rarity !== filter.rarity) return false;
      if (filter?.position && t.primaryPos.toUpperCase() !== filter.position.toUpperCase()) return false;
      if (filter?.version && t.cardVersion !== filter.version) return false;
      return true;
    })
    .sort((a, b) => b.baseOvr - a.baseOvr)
    .map((template) => ({
      template,
      discovered: discSet.has(template.id),
      ownedCount: ownedCounts.get(template.id) ?? 0,
    }));

  const claimableMilestones: DexSummary["claimableMilestones"] = [];
  for (const m of DEX_MILESTONES) {
    if (discSet.size >= m.count && !(await repo.hasRewardClaim(userId, m.key, "LIFETIME"))) {
      claimableMilestones.push({ key: m.key, count: m.count, reward: m.reward as Record<string, number> });
    }
  }

  return {
    totalTemplates: templates.length,
    discoveredCount: discSet.size,
    ownedUniqueCount: ownedCounts.size,
    totalInstances: owned.length,
    completionPct: templates.length > 0 ? Math.round((discSet.size / templates.length) * 1000) / 10 : 0,
    byLeague: Array.from(leagueTotals.entries())
      .map(([name, v]) => ({ name, ...v, pct: Math.round((v.found / v.total) * 100) }))
      .sort((a, b) => b.total - a.total),
    byRarity: Array.from(rarityTotals.entries()).map(([name, v]) => ({ name, ...v })),
    entries,
    claimableMilestones,
  };
}

/** Claims all unlocked Football Dex discovery milestone rewards deduplicated by LIFETIME key. */
export async function claimDexMilestones(repo: FootballRepository, userId: string) {
  const dex = await getFootballDex(repo, userId);
  const claimed: string[] = [];
  for (const m of dex.claimableMilestones) {
    const res = await repo.claimRewardOnce(userId, m.key, "LIFETIME", m.reward, `DEX_MILESTONE_${m.count}`);
    if (res.ok) {
      claimed.push(m.key);
      const def = DEX_MILESTONES.find((x) => x.key === m.key);
      if (def?.badge) {
        await repo.unlockAchievement(userId, "COLLECTION_MASTER");
      }
    }
  }
  return claimed;
}
