/**
 * Stage 3: Pure, deterministic, seeded interactive football match engine.
 * Zero Discord dependencies. Outcomes emerge dynamically from attributes, position
 * suitability, tactics, playstyles, stamina, chemistry, substitutions, Manager Decisions,
 * and bounded randomness — never hardcoded or decided before user choices.
 */

import { MATCH_BALANCE } from "./balance.js";
import { getPlaystyleModifier } from "./progression-service.js";
import { clamp, createSeededRng, pickOne, type RngFn } from "./rng.js";
import type {
  EffectiveStats,
  FootballMatchEventData,
  RoleGroup,
  TacticsConfig,
} from "./types.js";

export type AttackAction = "through_ball" | "switch_play" | "carry_forward" | "retain_possession" | "shoot_first";
export type DefenseAction = "press_high" | "hold_shape" | "track_runners" | "compact_block" | "tackle_hard";
export type ManagerDilemmaChoice = "sub_midfield" | "compact_shift" | "keep_pressing" | "counter_shape" | "fullback_stay" | "double_flank";
export type PenaltyDir = "left" | "center" | "right";

export interface MatchPlayerSlot {
  cardId: string;
  name: string;
  primaryPos: string;
  roleGroup: RoleGroup;
  effectiveOvr: number;
  suitability: number;
  stats: EffectiveStats;
  playstyles: string[];
  stamina: number;
  goals: number;
  assists: number;
  saves: number;
  keyPasses: number;
  rating: number;
  yellowCard: boolean;
}

export interface MatchSideState {
  userId: string;
  teamName: string;
  isCpu: boolean;
  starters: MatchPlayerSlot[];
  bench: MatchPlayerSlot[];
  tactics: TacticsConfig;
  chemistry: number;
  squadOvr: number;
  score: number;
  shots: number;
  shotsOnTarget: number;
  saves: number;
  keyPasses: number;
  possTicks: number;
  subsUsed: number;
  momentum: number; // -3 to +3
  flankConcededCount: number;
  countersWon: number;
  trailedAtAnyPoint: boolean;
  dilemmaBonus: { attack: number; defense: number; staminaDrainMult: number };
  pendingAction?: string | undefined;
}

export interface ManagerDilemma {
  side: "HOME" | "AWAY";
  minute: number;
  prompt: string;
  choices: Array<{ id: ManagerDilemmaChoice; label: string }>;
}

export interface LiveMatchState {
  seed: number;
  rngStep: number;
  knockout: boolean;
  phase: number;
  maxPhases: number;
  minute: number;
  possession: "HOME" | "AWAY";
  status: "ACTIVE" | "EXTRA_TIME" | "PENALTIES" | "FINISHED";
  home: MatchSideState;
  away: MatchSideState;
  currentPrompt: string;
  activeDilemma: ManagerDilemma | null;
  dilemmasTriggered: number;
  penaltyRound: number;
  homePens: number;
  awayPens: number;
  penLog: string[];
  lastEvents: FootballMatchEventData[];
}

export const ATTACK_CHOICES: ReadonlyArray<{ id: AttackAction; label: string }> = [
  { id: "through_ball", label: "Through Ball" },
  { id: "switch_play", label: "Switch Play" },
  { id: "carry_forward", label: "Carry Forward" },
  { id: "retain_possession", label: "Retain Possession" },
  { id: "shoot_first", label: "Early Shot" },
];

export const DEFENSE_CHOICES: ReadonlyArray<{ id: DefenseAction; label: string }> = [
  { id: "press_high", label: "High Press" },
  { id: "hold_shape", label: "Hold Shape" },
  { id: "track_runners", label: "Track Runners" },
  { id: "compact_block", label: "Compact Block" },
  { id: "tackle_hard", label: "Aggressive Tackle" },
];

const ACTION_COUNTERS: Record<AttackAction, { beats: DefenseAction; losesTo: DefenseAction }> = {
  through_ball: { beats: "press_high", losesTo: "compact_block" },
  switch_play: { beats: "compact_block", losesTo: "track_runners" },
  carry_forward: { beats: "track_runners", losesTo: "tackle_hard" },
  retain_possession: { beats: "tackle_hard", losesTo: "press_high" },
  shoot_first: { beats: "hold_shape", losesTo: "compact_block" },
};

function stepRng(state: LiveMatchState): RngFn {
  const rng = createSeededRng((state.seed + state.rngStep * 2654435761) >>> 0);
  state.rngStep += 1;
  return rng;
}

function avgStat(players: MatchPlayerSlot[], fn: (p: MatchPlayerSlot) => number): number {
  if (players.length === 0) return 60;
  return players.reduce((s, p) => s + fn(p) * p.suitability * staminaFactor(p.stamina), 0) / players.length;
}

function staminaFactor(stamina: number): number {
  return MATCH_BALANCE.staminaPenaltyFloor + (1 - MATCH_BALANCE.staminaPenaltyFloor) * (clamp(stamina, 0, 100) / 100);
}

/** Calculates tactical interaction bonuses with genuine trade-offs. */
function computeTacticalTradeoff(atk: MatchSideState, def: MatchSideState): { atkMod: number; defMod: number; staminaCost: number; note: string } {
  let atkMod = 0;
  let defMod = 0;
  let staminaCost = 5;
  const notes: string[] = [];

  if (atk.tactics.mentality === "ATTACKING") { atkMod += 0.05; defMod -= 0.04; staminaCost += 1.5; }
  if (atk.tactics.mentality === "DEFENSIVE") { atkMod -= 0.04; defMod += 0.05; staminaCost -= 1; }
  if (def.tactics.defensiveApproach === "HIGH_PRESS") {
    defMod += 0.03;
    if (atk.tactics.buildUp === "COUNTERATTACK") { atkMod += 0.1; notes.push("Counter exploits high press!"); }
    if (atk.tactics.buildUp === "POSSESSION") { defMod += 0.02; }
  }
  if (def.tactics.defensiveApproach === "LOW_BLOCK") {
    defMod += 0.04;
    if (atk.tactics.width === "WIDE") { atkMod += 0.06; notes.push("Wide play stretches the low block."); }
    if (atk.tactics.buildUp === "SHORT_PASSING") { atkMod -= 0.03; }
  }
  if (def.tactics.defensiveLine === "HIGH" && atk.tactics.buildUp === "DIRECT_PASSING") {
    atkMod += 0.05;
    notes.push("Direct ball in behind high line!");
  }
  if (atk.tactics.buildUp === "POSSESSION" && atk.chemistry >= 65) atkMod += 0.03;
  return { atkMod, defMod, staminaCost: Math.max(3, staminaCost), note: notes[0] ?? "" };
}

function buildScenarioPrompt(state: LiveMatchState): string {
  const atk = state.possession === "HOME" ? state.home : state.away;
  const def = state.possession === "HOME" ? state.away : state.home;
  const mid = pickOne(atk.starters.filter((p) => p.roleGroup === "MID").concat(atk.starters), createSeededRng(state.seed + state.phase * 17));
  const wing = atk.starters.find((p) => p.roleGroup === "FWD") ?? atk.starters[0]!;
  return `${state.minute}' | **${state.home.teamName} ${state.home.score}–${state.away.score} ${state.away.teamName}** — **${mid.name}** wins possession near midfield as **${wing.name}** makes a run against **${def.teamName}**'s back line.`;
}

/** Creates an initial recoverable LiveMatchState from two prepared sides. */
export function initLiveMatchState(
  seed: number,
  home: MatchSideState,
  away: MatchSideState,
  knockout = false,
  maxPhases = MATCH_BALANCE.maxInteractivePhases,
): LiveMatchState {
  const state: LiveMatchState = {
    seed,
    rngStep: 1,
    knockout,
    phase: 1,
    maxPhases,
    minute: 6,
    possession: "HOME",
    status: "ACTIVE",
    home,
    away,
    currentPrompt: "",
    activeDilemma: null,
    dilemmasTriggered: 0,
    penaltyRound: 0,
    homePens: 0,
    awayPens: 0,
    penLog: [],
    lastEvents: [],
  };
  state.currentPrompt = buildScenarioPrompt(state);
  return state;
}

/** Substitutes a tired starter with a fresh bench player (up to 5 subs per match). */
export function applySubstitution(side: MatchSideState, outCardId: string, inCardId: string): { ok: boolean; error?: string; line?: string } {
  if (side.subsUsed >= MATCH_BALANCE.maxSubsPerMatch) return { ok: false, error: "Maximum 5 substitutions already used." };
  const outIdx = side.starters.findIndex((p) => p.cardId === outCardId);
  const inIdx = side.bench.findIndex((p) => p.cardId === inCardId);
  if (outIdx === -1 || inIdx === -1) return { ok: false, error: "Player not eligible for substitution." };
  const outPlayer = side.starters[outIdx]!;
  const inPlayer = side.bench[inIdx]!;
  inPlayer.stamina = 100;
  side.starters[outIdx] = inPlayer;
  side.bench.splice(inIdx, 1);
  side.subsUsed += 1;
  return { ok: true, line: `🔄 ${side.teamName} Sub: **${inPlayer.name}** replaces **${outPlayer.name}**` };
}

/** Signature Feature: Generates real state-driven Manager Decisions (max 2 per match). */
function maybeGenerateDilemma(state: LiveMatchState): ManagerDilemma | null {
  if (state.dilemmasTriggered >= 2 || state.status === "FINISHED" || state.status === "PENALTIES") return null;
  const homeAvgStam = state.home.starters.reduce((s, p) => s + p.stamina, 0) / Math.max(1, state.home.starters.length);
  if (state.minute >= 66 && state.home.score > state.away.score && homeAvgStam < 78) {
    state.dilemmasTriggered += 1;
    return {
      side: "HOME",
      minute: state.minute,
      prompt: `${state.minute}' — Leading **${state.home.score}–${state.away.score}**, your midfield is tiring (${Math.round(homeAvgStam)}% avg stamina).`,
      choices: [
        { id: "sub_midfield", label: "Bring on fresh midfielder" },
        { id: "compact_shift", label: "Drop into compact block" },
        { id: "keep_pressing", label: "Keep pressing" },
        { id: "counter_shape", label: "Switch to counterattack" },
      ],
    };
  }
  if (state.minute >= 32 && state.minute <= 58 && state.away.flankConcededCount + state.home.flankConcededCount >= 1) {
    const side: "HOME" | "AWAY" = state.home.flankConcededCount >= state.away.flankConcededCount ? "HOME" : "AWAY";
    state.dilemmasTriggered += 1;
    return {
      side,
      minute: state.minute,
      prompt: `${state.minute}' — Opponent is repeatedly attacking your flank!`,
      choices: [
        { id: "fullback_stay", label: "Fullback stays back" },
        { id: "double_flank", label: "Shift midfielder wide" },
        { id: "keep_pressing", label: "Press their winger" },
        { id: "compact_shift", label: "Keep current compact shape" },
      ],
    };
  }
  return null;
}

/** Applies a Manager Decision dilemma choice with tangible engine effects. */
export function resolveManagerDilemma(state: LiveMatchState, sideKey: "HOME" | "AWAY", choice: ManagerDilemmaChoice): string {
  const side = sideKey === "HOME" ? state.home : state.away;
  state.activeDilemma = null;
  if (choice === "sub_midfield") {
    const tiredMid = [...side.starters].filter((p) => p.roleGroup === "MID").sort((a, b) => a.stamina - b.stamina)[0];
    const freshSub = side.bench.find((p) => p.roleGroup === "MID") ?? side.bench[0];
    if (tiredMid && freshSub && side.subsUsed < MATCH_BALANCE.maxSubsPerMatch) {
      applySubstitution(side, tiredMid.cardId, freshSub.cardId);
      side.dilemmaBonus.staminaDrainMult *= 0.85;
      return `🧠 Manager Decision: **${freshSub.name}** brings fresh legs to midfield.`;
    }
    side.dilemmaBonus.defense += 0.02;
    return `🧠 Manager Decision: No fresh sub left — midfield ordered to conserve energy.`;
  }
  if (choice === "compact_shift") {
    side.tactics.defensiveApproach = "LOW_BLOCK";
    side.dilemmaBonus.defense += 0.06;
    side.dilemmaBonus.attack -= 0.02;
    return `🧠 Manager Decision: **${side.teamName}** drops into a compact block (+DEF, -ATT).`;
  }
  if (choice === "keep_pressing") {
    side.tactics.defensiveApproach = "HIGH_PRESS";
    side.dilemmaBonus.attack += 0.05;
    side.dilemmaBonus.staminaDrainMult *= 1.18;
    return `🧠 Manager Decision: **${side.teamName}** keeps pressing high (+ATT, faster fatigue).`;
  }
  if (choice === "counter_shape") {
    side.tactics.buildUp = "COUNTERATTACK";
    side.dilemmaBonus.attack += 0.04;
    side.dilemmaBonus.defense += 0.02;
    return `🧠 Manager Decision: **${side.teamName}** shifts to a sharp counterattacking shape.`;
  }
  if (choice === "fullback_stay") {
    side.tactics.width = "NARROW";
    side.dilemmaBonus.defense += 0.05;
    return `🧠 Manager Decision: Fullback tucked in to shut down the wing.`;
  }
  side.dilemmaBonus.defense += 0.04;
  side.dilemmaBonus.staminaDrainMult *= 1.08;
  return `🧠 Manager Decision: Midfielder shifted wide to double-team the winger.`;
}

/** Resolves one interactive phase using hidden simultaneous choices from HOME and AWAY. */
export function resolveMatchPhase(
  state: LiveMatchState,
  homePick: string,
  awayPick: string,
): FootballMatchEventData[] {
  const rng = stepRng(state);
  const atkKey = state.possession;
  const atk = atkKey === "HOME" ? state.home : state.away;
  const def = atkKey === "HOME" ? state.away : state.home;
  const atkAction = ((atkKey === "HOME" ? homePick : awayPick) in ACTION_COUNTERS
    ? (atkKey === "HOME" ? homePick : awayPick)
    : "retain_possession") as AttackAction;
  const defAction = (["press_high", "hold_shape", "track_runners", "compact_block", "tackle_hard"].includes(
    atkKey === "HOME" ? awayPick : homePick,
  )
    ? (atkKey === "HOME" ? awayPick : homePick)
    : "hold_shape") as DefenseAction;

  atk.possTicks += 1;
  const seqBase = state.lastEvents.length + 1;
  const newEvents: FootballMatchEventData[] = [];

  const attackers = atk.starters.filter((p) => p.roleGroup === "FWD" || p.roleGroup === "MID");
  const defenders = def.starters.filter((p) => p.roleGroup === "DEF" || p.roleGroup === "MID");
  const gk = def.starters.find((p) => p.roleGroup === "GK") ?? def.starters[0]!;
  const shooter = pickOne(atk.starters.filter((p) => p.roleGroup === "FWD").concat(attackers.slice(0, 2)), rng);
  const creator = pickOne(atk.starters.filter((p) => p.roleGroup === "MID").concat(attackers), rng);

  const statOr = (val: number | null | undefined, fallback = 20) => val ?? fallback;
  const atkPower = avgStat(attackers, (p) => (statOr(p.stats.pac) + statOr(p.stats.sho) + statOr(p.stats.pas) + statOr(p.stats.dri)) / 4);
  const defPower = avgStat(defenders, (p) => (statOr(p.stats.def) + statOr(p.stats.phy) + statOr(p.stats.pac) * 0.4) / 2.4);
  const gkPower = ((statOr(gk.stats.gkReflexes) + statOr(gk.stats.gkPositioning) + statOr(gk.stats.gkDiving) + statOr(gk.stats.gkHandling)) / 4) * staminaFactor(gk.stamina);
  const tactics = computeTacticalTradeoff(atk, def);
  const rule = ACTION_COUNTERS[atkAction];

  let chance =
    MATCH_BALANCE.baseGoalScale +
    (atkPower - defPower) * MATCH_BALANCE.ovrDiffScale +
    (atk.squadOvr - def.squadOvr) * 0.0025 +
    (atk.chemistry - def.chemistry) * MATCH_BALANCE.chemistryDiffScale +
    (atkPower - gkPower) * 0.0018 +
    tactics.atkMod - tactics.defMod +
    atk.dilemmaBonus.attack - def.dilemmaBonus.defense +
    atk.momentum * 0.02 +
    getPlaystyleModifier(creator.playstyles, atkAction === "carry_forward" ? "carry" : atkAction) +
    getPlaystyleModifier(shooter.playstyles, "shoot") -
    getPlaystyleModifier(gk.playstyles, "save") +
    (rng() - 0.5) * MATCH_BALANCE.randomSpread;

  let counterTag = "";
  if (rule.beats === defAction) { chance += 0.14; atk.countersWon += 1; counterTag = " *(Tactical Counter!)*"; }
  else if (rule.losesTo === defAction) { chance -= 0.13; counterTag = " *(Read by Defense)*"; }
  if (atkAction === "switch_play") def.flankConcededCount += 1;
  if (atkAction === "shoot_first") chance += 0.04;
  if (atkAction === "retain_possession") { chance -= 0.06; atk.momentum = Math.min(3, atk.momentum + 1); }

  const goalProb = clamp(chance, 0.04, 0.72);
  const shotOnTarget = rng() < clamp(goalProb + 0.3, 0.25, 0.88);
  atk.shots += 1;
  creator.keyPasses += 1;
  atk.keyPasses += 1;

  // Apply stamina drain dynamically scaled by tactics & Manager Decisions.
  const atkDrain = tactics.staminaCost * atk.dilemmaBonus.staminaDrainMult * (atk.tactics.defensiveApproach === "HIGH_PRESS" ? 1.2 : 1);
  const defDrain = (tactics.staminaCost - 0.5) * def.dilemmaBonus.staminaDrainMult * (def.tactics.defensiveApproach === "HIGH_PRESS" ? 1.25 : 1);
  for (const p of atk.starters) p.stamina = Math.max(30, p.stamina - atkDrain);
  for (const p of def.starters) p.stamina = Math.max(30, p.stamina - defDrain);

  const roll = rng();
  if (roll < goalProb) {
    atk.score += 1;
    atk.shotsOnTarget += 1;
    shooter.goals += 1;
    shooter.rating = clamp(shooter.rating + 0.8, 5, 10);
    if (creator.cardId !== shooter.cardId) { creator.assists += 1; creator.rating = clamp(creator.rating + 0.4, 5, 10); }
    atk.momentum = Math.min(3, atk.momentum + 1);
    def.momentum = Math.max(-3, def.momentum - 1);
    if (def.score < atk.score) def.trailedAtAnyPoint = true;
    const assistText = creator.cardId !== shooter.cardId ? ` (ast. ${creator.name})` : "";
    newEvents.push({
      seq: seqBase, minute: state.minute, phase: state.phase, kind: "GOAL", actorName: shooter.name,
      description: `⚽ **${state.minute}' GOAL!** **${shooter.name}** finishes past **${gk.name}**${assistText}!${counterTag}${tactics.note ? ` ${tactics.note}` : ""}`,
      dataJson: { team: atkKey, atkAction, defAction, prob: Number(goalProb.toFixed(2)) },
    });
  } else if (shotOnTarget) {
    atk.shotsOnTarget += 1;
    def.saves += 1;
    gk.saves += 1;
    gk.rating = clamp(gk.rating + 0.5, 5, 10);
    newEvents.push({
      seq: seqBase, minute: state.minute, phase: state.phase, kind: "SAVE", actorName: gk.name,
      description: `🧤 **${state.minute}' SAVE!** **${gk.name}** denies **${shooter.name}**!${counterTag}`,
      dataJson: { team: atkKey, atkAction, defAction },
    });
  } else if (roll < goalProb + 0.14) {
    newEvents.push({
      seq: seqBase, minute: state.minute, phase: state.phase, kind: "MISS", actorName: shooter.name,
      description: `💨 **${state.minute}'** — **${shooter.name}** fires just wide of the post.${counterTag}`,
      dataJson: { team: atkKey, atkAction, defAction },
    });
  } else {
    const stopper = pickOne(defenders, rng);
    stopper.rating = clamp(stopper.rating + 0.3, 5, 10);
    def.momentum = Math.min(3, def.momentum + 1);
    newEvents.push({
      seq: seqBase, minute: state.minute, phase: state.phase, kind: "TACKLE", actorName: stopper.name,
      description: `🛡️ **${state.minute}'** — **${stopper.name}** intercepts **${creator.name}**'s move.${counterTag}`,
      dataJson: { team: atkKey, atkAction, defAction },
    });
  }

  state.lastEvents.push(...newEvents);
  state.home.pendingAction = undefined;
  state.away.pendingAction = undefined;

  // Advance clock & possession.
  state.phase += 1;
  state.possession = atkKey === "HOME" ? "AWAY" : "HOME";
  const totalRegular = state.maxPhases;
  if (state.status === "ACTIVE") {
    state.minute = Math.min(90, Math.round(((state.phase - 1) / totalRegular) * 86) + 4);
    if (state.phase > totalRegular) {
      if (state.knockout && state.home.score === state.away.score) {
        state.status = "EXTRA_TIME";
        state.minute = 94;
      } else {
        state.status = "FINISHED";
        state.minute = 90;
      }
    }
  } else if (state.status === "EXTRA_TIME") {
    state.minute = Math.min(120, 90 + (state.phase - totalRegular) * 14);
    if (state.phase > totalRegular + MATCH_BALANCE.extraTimePhases) {
      if (state.home.score === state.away.score) {
        state.status = "PENALTIES";
        state.minute = 120;
      } else {
        state.status = "FINISHED";
        state.minute = 120;
      }
    }
  }

  state.activeDilemma = state.status === "ACTIVE" ? maybeGenerateDilemma(state) : null;
  state.currentPrompt = state.status === "PENALTIES" ? "120' — Penalty Shootout! Pick Left, Center, or Right." : buildScenarioPrompt(state);
  return newEvents;
}

/** Resolves one penalty shootout round (shooter direction vs keeper dive). */
export function resolvePenaltyRound(state: LiveMatchState, shooterDir: PenaltyDir, keeperDir: PenaltyDir, side: "HOME" | "AWAY"): string {
  const rng = stepRng(state);
  const atk = side === "HOME" ? state.home : state.away;
  const def = side === "HOME" ? state.away : state.home;
  const taker = atk.starters.find((p) => p.roleGroup === "FWD") ?? atk.starters[0]!;
  const gk = def.starters.find((p) => p.roleGroup === "GK") ?? def.starters[0]!;
  const guessedRight = shooterDir === keeperDir;
  const baseScore = guessedRight ? 0.42 : 0.88;
  const mod = (((taker.stats.sho ?? 50) - (gk.stats.gkReflexes ?? 50)) * 0.004) + getPlaystyleModifier(gk.playstyles, "penalty") * -1;
  const scored = rng() < clamp(baseScore + mod, 0.2, 0.96);
  if (scored) {
    if (side === "HOME") state.homePens += 1; else state.awayPens += 1;
  }
  const line = scored ? `✅ ${atk.teamName} (${taker.name}) scores [${shooterDir}]!` : `🧤 ${gk.name} saves ${taker.name}'s shot [${keeperDir}]!`;
  state.penLog.push(line);
  if (side === "AWAY") {
    state.penaltyRound += 1;
    const h = state.homePens;
    const a = state.awayPens;
    const remaining = Math.max(0, 5 - state.penaltyRound);
    if ((state.penaltyRound >= 5 && h !== a) || h > a + remaining || a > h + remaining) {
      state.status = "FINISHED";
    }
  }
  return line;
}

/** Generates a complete structured Match Report after full time. */
export function buildMatchReport(state: LiveMatchState) {
  const totalPoss = Math.max(1, state.home.possTicks + state.away.possTicks);
  const homePoss = Math.round((state.home.possTicks / totalPoss) * 100);
  const all = [...state.home.starters, ...state.away.starters].sort((a, b) => b.rating - a.rating);
  const winner: "HOME" | "AWAY" | "DRAW" =
    state.home.score > state.away.score || state.homePens > state.awayPens
      ? "HOME"
      : state.away.score > state.home.score || state.awayPens > state.homePens
        ? "AWAY"
        : "DRAW";
  return {
    winner,
    scoreline: `${state.home.score}–${state.away.score}${state.penLog.length > 0 ? ` (${state.homePens}–${state.awayPens} pens)` : ""}`,
    homePossession: homePoss,
    awayPossession: 100 - homePoss,
    homeShots: state.home.shots,
    awayShots: state.away.shots,
    homeOnTarget: state.home.shotsOnTarget,
    awayOnTarget: state.away.shotsOnTarget,
    homeSaves: state.home.saves,
    awaySaves: state.away.saves,
    homeKeyPasses: state.home.keyPasses,
    awayKeyPasses: state.away.keyPasses,
    homeSubs: state.home.subsUsed,
    awaySubs: state.away.subsUsed,
    motm: all[0] ? { name: all[0].name, rating: Number(all[0].rating.toFixed(1)), goals: all[0].goals, assists: all[0].assists } : null,
    goalscorers: state.lastEvents.filter((e) => e.kind === "GOAL").map((e) => `${e.minute}' ${e.actorName}`),
  };
}

/** Fair CPU tactical decision chooser (no hidden dice manipulation). */
export function chooseCpuAction(state: LiveMatchState, isAttacking: boolean, difficulty: "EASY" | "NORMAL" | "HARD" = "NORMAL"): string {
  const rng = createSeededRng(state.seed + state.phase * 97);
  if (difficulty === "EASY" || rng() < (difficulty === "NORMAL" ? 0.55 : 0.25)) {
    return isAttacking ? pickOne(ATTACK_CHOICES, rng).id : pickOne(DEFENSE_CHOICES, rng).id;
  }
  return isAttacking ? "through_ball" : "compact_block";
}
