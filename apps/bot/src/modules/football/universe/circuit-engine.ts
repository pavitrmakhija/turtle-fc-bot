/**
 * Stage 3: Chance Circuit — Original VSA alternative designed for Discord.
 * 5 rounds × 2 attacking decisions per manager with equivalent scenario difficulties
 * and automatic sudden-death rounds on a tie.
 */

import { clamp, createSeededRng, pickOne } from "./rng.js";
import type { EffectiveStats } from "./types.js";

export type CircuitScenarioKind =
  | "ONE_ON_ONE"
  | "TWO_VS_ONE"
  | "WING_CROSS"
  | "EDGE_OF_BOX"
  | "COUNTERATTACK"
  | "BOX_SCRAMBLE"
  | "FREE_KICK"
  | "THROUGH_BALL";

export type CircuitAction = "shoot_first" | "take_touch" | "pass_across" | "skill_move";

export interface CircuitScenario {
  round: number;
  step: number; // 1 or 2
  kind: CircuitScenarioKind;
  difficulty: number; // 0.1..0.45
  prompt: string;
  bestAction: CircuitAction;
}

export interface CircuitRunState {
  seed: number;
  scenarios: CircuitScenario[];
  cursor: number;
  goals: number;
  attempts: number;
  saves: number;
  blocks: number;
  misses: number;
  bestDecisionHits: number;
  log: string[];
  finished: boolean;
}

export const CIRCUIT_ACTIONS: ReadonlyArray<{ id: CircuitAction; label: string }> = [
  { id: "shoot_first", label: "Shoot First Time" },
  { id: "take_touch", label: "Take a Touch" },
  { id: "pass_across", label: "Pass Across Goal" },
  { id: "skill_move", label: "Skill Move" },
];

const SCENARIO_TEMPLATES: ReadonlyArray<{ kind: CircuitScenarioKind; prompt: string; best: CircuitAction; difficulty: number }> = [
  { kind: "ONE_ON_ONE", prompt: "One-on-one with the goalkeeper rushing out!", best: "skill_move", difficulty: 0.18 },
  { kind: "TWO_VS_ONE", prompt: "Two attackers vs one backtracking defender!", best: "pass_across", difficulty: 0.14 },
  { kind: "WING_CROSS", prompt: "Whipped cross arrives at the far post under pressure!", best: "shoot_first", difficulty: 0.24 },
  { kind: "EDGE_OF_BOX", prompt: "Space opens up right at the edge of the box!", best: "take_touch", difficulty: 0.26 },
  { kind: "COUNTERATTACK", prompt: "3-on-2 counterattack racing into the final third!", best: "pass_across", difficulty: 0.16 },
  { kind: "BOX_SCRAMBLE", prompt: "Loose ball bounces inside a crowded penalty area!", best: "shoot_first", difficulty: 0.28 },
  { kind: "FREE_KICK", prompt: "Direct free-kick 21 yards out, wall set!", best: "take_touch", difficulty: 0.3 },
  { kind: "THROUGH_BALL", prompt: "Killer through ball puts your striker behind the line!", best: "skill_move", difficulty: 0.2 },
];

/** Generates an identical, fair 5×2 scenario sequence for both managers from one seed. */
export function generateCircuitScenarios(seed: number, rounds = 5): CircuitScenario[] {
  const rng = createSeededRng(seed);
  const scenarios: CircuitScenario[] = [];
  for (let r = 1; r <= rounds; r++) {
    for (let s = 1; s <= 2; s++) {
      const tpl = pickOne(SCENARIO_TEMPLATES, rng);
      scenarios.push({ round: r, step: s, kind: tpl.kind, difficulty: tpl.difficulty, prompt: `Round ${r}.${s} — ${tpl.prompt}`, bestAction: tpl.best });
    }
  }
  return scenarios;
}

/** Creates a new Chance Circuit run state from a shared seed. */
export function initCircuitRun(seed: number, rounds = 5): CircuitRunState {
  return {
    seed,
    scenarios: generateCircuitScenarios(seed, rounds),
    cursor: 0,
    goals: 0,
    attempts: 0,
    saves: 0,
    blocks: 0,
    misses: 0,
    bestDecisionHits: 0,
    log: [],
    finished: false,
  };
}

/** Resolves the current attacking decision inside Chance Circuit using striker attributes & controlled RNG. */
export function resolveCircuitStep(
  run: CircuitRunState,
  action: CircuitAction,
  attackerStats: Pick<EffectiveStats, "sho" | "dri" | "pas" | "pac">,
  defenderOvr = 78,
): { scored: boolean; outcome: "GOAL" | "SAVE" | "BLOCK" | "MISS"; line: string } {
  const scenario = run.scenarios[run.cursor];
  if (!scenario || run.finished) {
    return { scored: false, outcome: "MISS", line: "Circuit already completed." };
  }
  const rng = createSeededRng((run.seed + run.cursor * 4099) >>> 0);
  const sho = attackerStats.sho ?? 60;
  const dri = attackerStats.dri ?? 60;
  const pas = attackerStats.pas ?? 60;
  const relevantStat =
    action === "shoot_first"
      ? sho
      : action === "skill_move"
        ? dri
        : action === "pass_across"
          ? pas
          : (sho + dri) / 2;

  const isBest = action === scenario.bestAction;
  if (isBest) run.bestDecisionHits += 1;

  const prob = clamp(
    0.42 - scenario.difficulty * 0.5 + (relevantStat - defenderOvr) * 0.008 + (isBest ? 0.22 : -0.05) + (rng() - 0.5) * 0.14,
    0.1,
    0.88,
  );
  const roll = rng();
  run.attempts += 1;
  run.cursor += 1;

  let outcome: "GOAL" | "SAVE" | "BLOCK" | "MISS";
  let line: string;
  if (roll < prob) {
    outcome = "GOAL";
    run.goals += 1;
    line = `⚽ **R${scenario.round}.${scenario.step} GOAL!** ${scenario.kind} converted with \`${action}\`${isBest ? " *(Best Read!)*" : ""}`;
  } else if (roll < prob + 0.2) {
    outcome = "SAVE";
    run.saves += 1;
    line = `🧤 **R${scenario.round}.${scenario.step} SAVED** — keeper stops \`${action}\``;
  } else if (roll < prob + 0.34) {
    outcome = "BLOCK";
    run.blocks += 1;
    line = `🛡️ **R${scenario.round}.${scenario.step} BLOCKED** — defender shuts down \`${action}\``;
  } else {
    outcome = "MISS";
    run.misses += 1;
    line = `💨 **R${scenario.round}.${scenario.step} WIDE** — shot flashes past the post`;
  }
  run.log.push(line);

  if (run.cursor >= run.scenarios.length) run.finished = true;
  return { scored: outcome === "GOAL", outcome, line };
}

/** Appends equal sudden-death round scenarios on a tied Chance Circuit match. */
export function appendSuddenDeathRound(run: CircuitRunState): void {
  const extra = generateCircuitScenarios(run.seed + run.cursor * 1337, 1).map((s) => ({
    ...s,
    round: Math.floor(run.cursor / 2) + 1,
    prompt: `Sudden Death — ${s.prompt.split("— ")[1] ?? s.prompt}`,
  }));
  run.scenarios.push(...extra);
  run.finished = false;
}

/** Returns conversion rate percentage (0..100). */
export function circuitConversionRate(run: CircuitRunState): number {
  return run.attempts > 0 ? Math.round((run.goals / run.attempts) * 100) : 0;
}
