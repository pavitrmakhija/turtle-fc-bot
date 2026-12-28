/**
 * Stage 2: Squad Builder (11 starters + 5 subs, 8 formations, suitability rules,
 * auto-build/optimize, multiple presets, separate XI vs Bench OVR, bounded 0-100 chemistry).
 */

import { getOwnedCardViews } from "./club-service.js";
import { posToRoleGroup } from "./catalog-data.js";
import type { FootballRepository, TxResult } from "./repository.js";
import { clamp } from "./rng.js";
import type {
  OwnedCardView,
  RoleGroup,
  SquadPresetData,
  SquadSlotData,
  TacticsConfig,
} from "./types.js";

export interface FormationSlot {
  index: number;
  label: string;
  roleGroup: RoleGroup;
  allowed: string[];
  xPct: number;
  yPct: number;
}

const POS_ALLOWED: Record<string, string[]> = {
  GK: ["GK"],
  LB: ["LB", "LWB"],
  LWB: ["LWB", "LB", "LM"],
  LCB: ["CB"],
  CB: ["CB"],
  RCB: ["CB"],
  RB: ["RB", "RWB"],
  RWB: ["RWB", "RB", "RM"],
  LDM: ["CDM", "CM"],
  CDM: ["CDM", "CM"],
  RDM: ["CDM", "CM"],
  LCM: ["CM", "CAM", "CDM"],
  CM: ["CM", "CDM", "CAM"],
  RCM: ["CM", "CAM", "CDM"],
  LM: ["LM", "LW"],
  LW: ["LW", "LM"],
  LAM: ["CAM", "LW", "LM"],
  CAM: ["CAM", "CM", "CF"],
  RAM: ["CAM", "RW", "RM"],
  RM: ["RM", "RW"],
  RW: ["RW", "RM"],
  LF: ["CF", "LW", "ST"],
  RF: ["CF", "RW", "ST"],
  LST: ["ST", "CF"],
  ST: ["ST", "CF"],
  RST: ["ST", "CF"],
};

function makeSlots(defs: Array<[string, RoleGroup, number, number]>): FormationSlot[] {
  return defs.map(([label, roleGroup, xPct, yPct], index) => ({
    index,
    label,
    roleGroup,
    allowed: POS_ALLOWED[label] ?? [label],
    xPct,
    yPct,
  }));
}

export const UNIVERSE_FORMATIONS: Record<string, FormationSlot[]> = {
  "4-3-3": makeSlots([
    ["GK", "GK", 50, 89], ["LB", "DEF", 16, 71], ["LCB", "DEF", 38, 74], ["RCB", "DEF", 62, 74], ["RB", "DEF", 84, 71],
    ["LCM", "MID", 26, 48], ["CM", "MID", 50, 52], ["RCM", "MID", 74, 48],
    ["LW", "FWD", 18, 22], ["ST", "FWD", 50, 14], ["RW", "FWD", 82, 22],
  ]),
  "4-2-3-1": makeSlots([
    ["GK", "GK", 50, 89], ["LB", "DEF", 16, 71], ["LCB", "DEF", 38, 74], ["RCB", "DEF", 62, 74], ["RB", "DEF", 84, 71],
    ["LDM", "MID", 36, 55], ["RDM", "MID", 64, 55], ["LAM", "MID", 18, 35], ["CAM", "MID", 50, 36], ["RAM", "MID", 82, 35],
    ["ST", "FWD", 50, 15],
  ]),
  "4-4-2": makeSlots([
    ["GK", "GK", 50, 89], ["LB", "DEF", 16, 71], ["LCB", "DEF", 38, 74], ["RCB", "DEF", 62, 74], ["RB", "DEF", 84, 71],
    ["LM", "MID", 16, 45], ["LCM", "MID", 39, 49], ["RCM", "MID", 61, 49], ["RM", "MID", 84, 45],
    ["LST", "FWD", 35, 17], ["RST", "FWD", 65, 17],
  ]),
  "3-5-2": makeSlots([
    ["GK", "GK", 50, 89], ["LCB", "DEF", 24, 73], ["CB", "DEF", 50, 75], ["RCB", "DEF", 76, 73],
    ["LM", "MID", 14, 45], ["LDM", "MID", 36, 53], ["CAM", "MID", 50, 34], ["RDM", "MID", 64, 53], ["RM", "MID", 86, 45],
    ["LST", "FWD", 35, 17], ["RST", "FWD", 65, 17],
  ]),
  "3-4-3": makeSlots([
    ["GK", "GK", 50, 89], ["LCB", "DEF", 24, 73], ["CB", "DEF", 50, 75], ["RCB", "DEF", 76, 73],
    ["LM", "MID", 16, 47], ["LCM", "MID", 38, 50], ["RCM", "MID", 62, 50], ["RM", "MID", 84, 47],
    ["LW", "FWD", 20, 21], ["ST", "FWD", 50, 14], ["RW", "FWD", 80, 21],
  ]),
  "5-3-2": makeSlots([
    ["GK", "GK", 50, 89], ["LWB", "DEF", 12, 66], ["LCB", "DEF", 31, 74], ["CB", "DEF", 50, 76], ["RCB", "DEF", 69, 74], ["RWB", "DEF", 88, 66],
    ["LCM", "MID", 28, 46], ["CM", "MID", 50, 50], ["RCM", "MID", 72, 46],
    ["LST", "FWD", 36, 18], ["RST", "FWD", 64, 18],
  ]),
  "4-1-2-1-2": makeSlots([
    ["GK", "GK", 50, 89], ["LB", "DEF", 16, 71], ["LCB", "DEF", 38, 74], ["RCB", "DEF", 62, 74], ["RB", "DEF", 84, 71],
    ["CDM", "MID", 50, 58], ["LM", "MID", 22, 43], ["RM", "MID", 78, 43], ["CAM", "MID", 50, 32],
    ["LST", "FWD", 36, 17], ["RST", "FWD", 64, 17],
  ]),
  "4-3-2-1": makeSlots([
    ["GK", "GK", 50, 89], ["LB", "DEF", 16, 71], ["LCB", "DEF", 38, 74], ["RCB", "DEF", 62, 74], ["RB", "DEF", 84, 71],
    ["LCM", "MID", 28, 52], ["CM", "MID", 50, 55], ["RCM", "MID", 72, 52],
    ["LF", "FWD", 33, 30], ["RF", "FWD", 67, 30], ["ST", "FWD", 50, 14],
  ]),
};

export const FORMATION_NAMES = Object.keys(UNIVERSE_FORMATIONS);

/** Evaluates position suitability multiplier for a card inside a formation slot. */
export function evaluatePositionSuitability(card: OwnedCardView, slot: FormationSlot): { score: number; status: "NATURAL" | "ALTERNATE" | "PARTIAL" | "OUT_OF_POS" } {
  if (slot.allowed.includes(card.template.primaryPos)) return { score: 1.0, status: "NATURAL" };
  if (card.template.secondaryPositions.some((p) => slot.allowed.includes(p))) return { score: 0.92, status: "ALTERNATE" };
  if (posToRoleGroup(card.template.primaryPos) === slot.roleGroup) return { score: 0.8, status: "PARTIAL" };
  return { score: 0.65, status: "OUT_OF_POS" };
}

export interface ChemistryBreakdown {
  total: number;
  positionFit: number;
  clubLinks: number;
  leagueLinks: number;
  nationLinks: number;
  playstyleSynergy: number;
  explanations: string[];
}

export interface SquadEvaluation {
  preset: SquadPresetData;
  starters: Array<{ slot: FormationSlot; card: OwnedCardView; suitability: ReturnType<typeof evaluatePositionSuitability> }>;
  bench: Array<{ slotIndex: number; card: OwnedCardView }>;
  startingXiOvr: number;
  benchOvr: number;
  chemistry: ChemistryBreakdown;
  isMatchReady: boolean;
  missingSlots: string[];
}

/**
 * Evaluates a squad preset with documented formulas:
 * - startingXiOvr = rounded mean of effective OVR across starting XI slots (0..10), bench never inflates it!
 * - benchOvr = rounded mean across bench slots (11..15).
 * - chemistry = bounded [0..100] from position fit + club/league/nation links + complementary playstyles.
 */
export function evaluateSquadPreset(preset: SquadPresetData, ownedViews: readonly OwnedCardView[]): SquadEvaluation {
  const byId = new Map(ownedViews.map((c) => [c.id, c]));
  const formationDefs = UNIVERSE_FORMATIONS[preset.formation] ?? UNIVERSE_FORMATIONS["4-3-3"]!;
  const starters: SquadEvaluation["starters"] = [];
  const bench: SquadEvaluation["bench"] = [];
  const missingSlots: string[] = [];

  for (const def of formationDefs) {
    const slot = preset.slots.find((s) => s.slotIndex === def.index);
    const card = slot ? byId.get(slot.ownedCardId) : undefined;
    if (card) {
      starters.push({ slot: def, card, suitability: evaluatePositionSuitability(card, def) });
    } else {
      missingSlots.push(def.label);
    }
  }
  for (let i = 11; i < 16; i++) {
    const slot = preset.slots.find((s) => s.slotIndex === i);
    const card = slot ? byId.get(slot.ownedCardId) : undefined;
    if (card) bench.push({ slotIndex: i, card });
  }

  const startingXiOvr =
    starters.length > 0
      ? Math.round(starters.reduce((sum, s) => sum + s.card.effectiveOvr, 0) / starters.length)
      : 0;
  const benchOvr =
    bench.length > 0
      ? Math.round(bench.reduce((sum, b) => sum + b.card.effectiveOvr, 0) / bench.length)
      : 0;

  // Bounded Chemistry 0-100: mixed squads stay competitive (base position fit up to 55).
  const fitAvg = starters.length > 0 ? starters.reduce((sum, s) => sum + s.suitability.score, 0) / 11 : 0;
  const positionFit = Math.round(fitAvg * 55);

  const clubs = new Map<string, number>();
  const leagues = new Map<string, number>();
  const nations = new Map<string, number>();
  const styles = new Set<string>();
  for (const s of starters) {
    clubs.set(s.card.template.club, (clubs.get(s.card.template.club) ?? 0) + 1);
    leagues.set(s.card.template.league, (leagues.get(s.card.template.league) ?? 0) + 1);
    nations.set(s.card.template.nationality, (nations.get(s.card.template.nationality) ?? 0) + 1);
    for (const ps of s.card.template.playstyles) styles.add(ps);
  }

  let clubLinks = 0;
  const explanations: string[] = [];
  for (const [club, count] of clubs) {
    if (count >= 2 && club !== "Icons") {
      clubLinks += (count - 1) * 4;
      explanations.push(`${count}× ${club}`);
    }
  }
  clubLinks = Math.min(18, clubLinks);

  let leagueLinks = 0;
  for (const [league, count] of leagues) {
    if (count >= 2) leagueLinks += (count - 1) * 2;
  }
  leagueLinks = Math.min(12, leagueLinks);

  let nationLinks = 0;
  for (const [nation, count] of nations) {
    if (count >= 2) {
      nationLinks += (count - 1) * 2;
      if (count >= 3) explanations.push(`${count}× ${nation}`);
    }
  }
  nationLinks = Math.min(10, nationLinks);

  const complementaryPairs: Array<[string, string]> = [
    ["Deep Playmaker", "Explosive Winger"],
    ["Overlapping Fullback", "Clinical Finisher"],
    ["Ball Winner", "Advanced Creator"],
    ["Stopper", "Ball-Playing Defender"],
    ["Target Forward", "Inverted Winger"],
  ];
  let playstyleSynergy = 0;
  for (const [a, b] of complementaryPairs) {
    if (styles.has(a) && styles.has(b)) {
      playstyleSynergy += 2;
      explanations.push(`${a} + ${b}`);
    }
  }
  playstyleSynergy = Math.min(5, playstyleSynergy);

  const total = clamp(positionFit + clubLinks + leagueLinks + nationLinks + playstyleSynergy, 0, 100);
  if (explanations.length === 0 && starters.length > 0) {
    explanations.push("Balanced mixed squad — base positional chemistry active.");
  }

  return {
    preset,
    starters,
    bench,
    startingXiOvr,
    benchOvr,
    chemistry: { total, positionFit, clubLinks, leagueLinks, nationLinks, playstyleSynergy, explanations: explanations.slice(0, 5) },
    isMatchReady: starters.length === 11,
    missingSlots,
  };
}

function footballerIdentityKey(card: OwnedCardView): string {
  return card.template.playerId ?? card.template.id;
}

/** Validates ownership, reservation, and uniqueness of all card instances and footballer identities inside a preset. */
export function validateSquadAssignments(slots: readonly SquadSlotData[], ownedViews: readonly OwnedCardView[]): TxResult<true> {
  const byId = new Map(ownedViews.map((c) => [c.id, c]));
  const seenCards = new Set<string>();
  const seenFootballers = new Set<string>();
  const seenIdx = new Set<number>();
  for (const s of slots) {
    if (s.slotIndex < 0 || s.slotIndex > 15) return { ok: false, error: `Invalid slot index ${s.slotIndex}` };
    if (seenIdx.has(s.slotIndex)) return { ok: false, error: `Duplicate slot index ${s.slotIndex}` };
    if (seenCards.has(s.ownedCardId)) return { ok: false, error: "Same card instance cannot occupy multiple slots." };
    const card = byId.get(s.ownedCardId);
    if (!card) return { ok: false, error: "Squad contains a card you do not own." };
    if (card.reservedReason) return { ok: false, error: `${card.template.name} is reserved (${card.reservedReason}).` };
    const footballerKey = footballerIdentityKey(card);
    if (seenFootballers.has(footballerKey)) {
      return { ok: false, error: `Only one version of ${card.template.name} may appear in the same squad (including substitutes).` };
    }
    seenIdx.add(s.slotIndex);
    seenCards.add(s.ownedCardId);
    seenFootballers.add(footballerKey);
  }
  return { ok: true, data: true };
}

/** Automatically selects 11 starters + 5 substitutes optimizing either OVR or TACTICAL_FIT. */
export function autoBuildSquadSlots(
  ownedViews: readonly OwnedCardView[],
  formation: string,
  mode: "OVR" | "TACTICAL_FIT" = "TACTICAL_FIT",
): SquadSlotData[] {
  const available = ownedViews.filter((c) => !c.reservedReason);
  const defs = UNIVERSE_FORMATIONS[formation] ?? UNIVERSE_FORMATIONS["4-3-3"]!;
  const usedCards = new Set<string>();
  const usedFootballers = new Set<string>();
  const slots: SquadSlotData[] = [];

  for (const def of defs) {
    const scored = available
      .filter((c) => !usedCards.has(c.id) && !usedFootballers.has(footballerIdentityKey(c)))
      .map((card) => {
        const suit = evaluatePositionSuitability(card, def).score;
        const score = mode === "OVR" ? card.effectiveOvr + suit * 12 : card.effectiveOvr * (0.45 + 0.55 * suit) + suit * 20;
        return { card, score };
      })
      .sort((a, b) => b.score - a.score);
    const pick = scored[0]?.card;
    if (pick) {
      usedCards.add(pick.id);
      usedFootballers.add(footballerIdentityKey(pick));
      slots.push({ slotIndex: def.index, slotLabel: def.label, roleGroup: def.roleGroup, ownedCardId: pick.id });
    }
  }

  // Fill 5 bench spots with highest remaining distinct footballers.
  const benchCandidates = available
    .filter((c) => !usedCards.has(c.id) && !usedFootballers.has(footballerIdentityKey(c)))
    .sort((a, b) => b.effectiveOvr - a.effectiveOvr);
  let subSlot = 0;
  for (const c of benchCandidates) {
    if (subSlot >= 5) break;
    const fKey = footballerIdentityKey(c);
    if (usedFootballers.has(fKey)) continue;
    usedCards.add(c.id);
    usedFootballers.add(fKey);
    slots.push({ slotIndex: 11 + subSlot, slotLabel: `SUB${subSlot + 1}`, roleGroup: posToRoleGroup(c.template.primaryPos), ownedCardId: c.id });
    subSlot += 1;
  }
  return slots;
}

/** Loads a user's active squad preset (or creates slot 1 fallback) and evaluates it. */
export async function getActiveSquadEvaluation(repo: FootballRepository, userId: string): Promise<TxResult<SquadEvaluation>> {
  const [presets, views] = await Promise.all([repo.listSquadPresets(userId), getOwnedCardViews(repo, userId)]);
  const active = presets.find((p) => p.isActive) ?? presets[0];
  if (!active) return { ok: false, error: "No squad found. Run `/football start` first!" };
  return { ok: true, data: evaluateSquadPreset(active, views) };
}

/** Switches formation, reassigns slots, updates tactics, or saves preset. */
export async function updateActiveSquad(
  repo: FootballRepository,
  userId: string,
  patch: Partial<Pick<SquadPresetData, "name" | "formation" | "captainCardId" | "penaltyCardId" | "freeKickCardId" | "cornerCardId">> & Partial<TacticsConfig> & { slots?: SquadSlotData[]; slotNumber?: number },
): Promise<TxResult<SquadEvaluation>> {
  const [presets, views] = await Promise.all([repo.listSquadPresets(userId), getOwnedCardViews(repo, userId)]);
  const slotNum = patch.slotNumber ?? presets.find((p) => p.isActive)?.slotNumber ?? 1;
  if (slotNum < 1 || slotNum > 5) return { ok: false, error: "Preset slot must be between 1 and 5." };

  const base = presets.find((p) => p.slotNumber === slotNum) ?? presets[0];
  if (!base) return { ok: false, error: "No squad found. Run `/football start` first!" };

  const formation = patch.formation ?? base.formation;
  if (!UNIVERSE_FORMATIONS[formation]) return { ok: false, error: `Unknown formation: ${formation}` };

  const slots = patch.slots ?? base.slots;
  const check = validateSquadAssignments(slots, views);
  if (!check.ok) return { ok: false, error: check.error };

  const saved = await repo.saveSquadPreset({
    ...base,
    ...patch,
    slotNumber: slotNum,
    formation,
    slots,
    isActive: true,
  });
  await repo.updateClub(userId, { activePresetSlot: slotNum });
  return { ok: true, data: evaluateSquadPreset(saved, views) };
}
