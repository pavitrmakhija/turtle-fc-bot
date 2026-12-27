/**
 * Stage 6: Automated Balance Simulation Harness.
 * Runs thousands of deterministic seeded matches to verify fairness:
 * - Equally rated clubs produce balanced win/loss splits
 * - Stronger clubs gain an edge without guaranteeing victory
 * - Tactics, stamina, chemistry, and substitutions visibly impact outcomes
 */

import {
  applySubstitution,
  ATTACK_CHOICES,
  buildMatchReport,
  DEFENSE_CHOICES,
  initLiveMatchState,
  resolveMatchPhase,
} from "./match-engine.js";
import { buildCpuSide } from "./match-service.js";
import { createSeededRng, pickOne } from "./rng.js";
import type { TacticsConfig } from "./types.js";

export interface SimulationSummary {
  matchesSimulated: number;
  homeWins: number;
  awayWins: number;
  draws: number;
  homeWinRate: number;
  drawRate: number;
  avgGoalsPerMatch: number;
  avgHomeStaminaEnd: number;
}

const DEFAULT_TACTICS: TacticsConfig = {
  mentality: "BALANCED",
  buildUp: "SHORT_PASSING",
  defensiveApproach: "MID_BLOCK",
  width: "BALANCED",
  defensiveLine: "BALANCED",
};

/** Runs N deterministic seeded matches between two configurable club strengths & tactics. */
export function runBalanceSimulation(params: {
  matches: number;
  homeOvr: number;
  awayOvr: number;
  homeChem?: number;
  awayChem?: number;
  homeTactics?: TacticsConfig;
  awayTactics?: TacticsConfig;
  useHomeSubsAtHalf?: boolean;
  seedOffset?: number;
}): SimulationSummary {
  let homeWins = 0;
  let awayWins = 0;
  let draws = 0;
  let totalGoals = 0;
  let totalHomeStamina = 0;

  const baseSeed = params.seedOffset ?? 20260101;
  for (let i = 0; i < params.matches; i++) {
    const seed = (baseSeed + i * 7919) >>> 0;
    const home = buildCpuSide("sim_h", "Home Sim", params.homeOvr, params.homeTactics ?? DEFAULT_TACTICS);
    const away = buildCpuSide("sim_a", "Away Sim", params.awayOvr, params.awayTactics ?? DEFAULT_TACTICS);
    home.isCpu = false;
    away.isCpu = false;
    home.chemistry = params.homeChem ?? 70;
    away.chemistry = params.awayChem ?? 70;

    const state = initLiveMatchState(seed, home, away, false);
    const rng = createSeededRng(seed);
    while (state.status !== "FINISHED") {
      if (params.useHomeSubsAtHalf && state.phase === 6 && home.bench.length > 0 && home.subsUsed < 2) {
        const tired = [...home.starters].filter((p) => p.roleGroup === "MID" || p.roleGroup === "FWD").sort((a, b) => a.stamina - b.stamina)[0];
        if (tired && home.bench[0]) applySubstitution(home, tired.cardId, home.bench[0].cardId);
      }
      const hPick = state.possession === "HOME" ? pickOne(ATTACK_CHOICES, rng).id : pickOne(DEFENSE_CHOICES, rng).id;
      const aPick = state.possession === "AWAY" ? pickOne(ATTACK_CHOICES, rng).id : pickOne(DEFENSE_CHOICES, rng).id;
      resolveMatchPhase(state, hPick, aPick);
    }

    const report = buildMatchReport(state);
    if (report.winner === "HOME") homeWins += 1;
    else if (report.winner === "AWAY") awayWins += 1;
    else draws += 1;
    totalGoals += state.home.score + state.away.score;
    totalHomeStamina += state.home.starters.reduce((s, p) => s + p.stamina, 0) / state.home.starters.length;
  }

  return {
    matchesSimulated: params.matches,
    homeWins,
    awayWins,
    draws,
    homeWinRate: Number(((homeWins / params.matches) * 100).toFixed(1)),
    drawRate: Number(((draws / params.matches) * 100).toFixed(1)),
    avgGoalsPerMatch: Number((totalGoals / params.matches).toFixed(2)),
    avgHomeStaminaEnd: Number((totalHomeStamina / params.matches).toFixed(1)),
  };
}
