import type { Player } from "@turtle/database";

export type RealDuelZone = "ATTACK" | "MIDFIELD" | "DEFENSE";
export type SetPieceKind = "PENALTY" | "FREEKICK";
export type ShotType = "low_driven" | "chip" | "power";
export type GoalCorner = "upper_left" | "upper_right" | "middle" | "lower_left" | "lower_right";

export interface TacticalMoveDef {
  id: string;
  label: string;
  emoji: string;
  hint: string;
  beats?: string;
}

export const OPEN_PLAY_MOVES: Record<
  RealDuelZone,
  { attack: TacticalMoveDef[]; defense: TacticalMoveDef[] }
> = {
  ATTACK: {
    attack: [
      { id: "dribble", label: "Tight Dribble", emoji: "✨", hint: "Beat defender 1v1" },
      { id: "pass_run", label: "Pass to Forward", emoji: "🎯", hint: "Thread run in behind" },
      { id: "skill", label: "Skill Move", emoji: "🌀", hint: "Random flair trick" },
      { id: "pace", label: "Pace Abuse", emoji: "⚡", hint: "Knock & sprint past" },
    ],
    defense: [
      { id: "iq_defend", label: "High-IQ Defend", emoji: "🧠", hint: "Stops Dribble", beats: "dribble" },
      { id: "intercept_pass", label: "Intercept Pass", emoji: "✂️", hint: "Stops Pass Run", beats: "pass_run" },
      { id: "track_intercept", label: "Track Back & Steal", emoji: "🛡️", hint: "Stops Skill Move", beats: "skill" },
      { id: "slide_tackle", label: "Slide Tackle", emoji: "💥", hint: "Stops Pace Abuse", beats: "pace" },
    ],
  },
  MIDFIELD: {
    attack: [
      { id: "tiki_taka", label: "One-Two Tiki-Taka", emoji: "🔺", hint: "Quick wall pass" },
      { id: "switch_play", label: "Diagonal Switch", emoji: "↗️", hint: "Ping wide to wing" },
      { id: "carry_drive", label: "Midfield Drive", emoji: "🏃", hint: "Carry through press" },
      { id: "long_shot", label: "25-Yard Screamer", emoji: "🚀", hint: "Strike from range" },
    ],
    defense: [
      { id: "compact_block", label: "Compact Midblock", emoji: "🧱", hint: "Stops Tiki-Taka", beats: "tiki_taka" },
      { id: "cover_wings", label: "Cover Wide Lane", emoji: "📡", hint: "Stops Switch", beats: "switch_play" },
      { id: "gegenpress", label: "Gegenpress Trap", emoji: "🔥", hint: "Stops Carry", beats: "carry_drive" },
      { id: "close_down", label: "Rush & Block Shot", emoji: "🦵", hint: "Stops Long Shot", beats: "long_shot" },
    ],
  },
  DEFENSE: {
    attack: [
      { id: "line_breaker", label: "Line-Breaking Pass", emoji: "📌", hint: "Split midfield press" },
      { id: "overlap_run", label: "Fullback Overlap", emoji: "💨", hint: "Sprint down touchline" },
      { id: "clear_counter", label: "Long Ball Counter", emoji: "🛰️", hint: "Launch over top" },
      { id: "calm_recycle", label: "Bait Press & Spin", emoji: "🧊", hint: "Turn past striker" },
    ],
    defense: [
      { id: "cut_lane", label: "Screen Central Lane", emoji: "🕸️", hint: "Stops Line Pass", beats: "line_breaker" },
      { id: "track_runner", label: "Track Overlap", emoji: "🏃‍♂️", hint: "Stops Overlap", beats: "overlap_run" },
      { id: "drop_deep", label: "Drop Back & Sweep", emoji: "🪂", hint: "Stops Long Counter", beats: "clear_counter" },
      { id: "high_press", label: "All-Out High Press", emoji: "⚡", hint: "Stops Bait & Spin", beats: "calm_recycle" },
    ],
  },
};

export const SHOT_TYPES: Record<ShotType, { label: string; emoji: string; desc: string }> = {
  low_driven: { label: "Low Driven", emoji: "⚡", desc: "Drilled hard along the turf" },
  chip: { label: "Chip Keeper", emoji: "🪶", desc: "Beats diving keepers — weak vs Middle" },
  power: { label: "Power Shoot", emoji: "💥", desc: "Rocket strike — can overpower saves" },
};

export const GOAL_CORNERS: Record<GoalCorner, { label: string; emoji: string }> = {
  upper_left: { label: "Upper Left", emoji: "↖️" },
  upper_right: { label: "Upper Right", emoji: "↗️" },
  middle: { label: "Middle (Stand)", emoji: "🧍" },
  lower_left: { label: "Lower Left", emoji: "↙️" },
  lower_right: { label: "Lower Right", emoji: "↘️" },
};

const SKILL_NAMES = ["Elastico", "Marseille Roulette", "Heel-to-Heel", "Ronaldo Chop", "Rainbow Flick"];

/** Renders a clean visual goal frame showing selected placement in green (`🟩`). */
export function renderGoalFrame(selected?: GoalCorner): string {
  const cell = (c: GoalCorner) => (selected === c ? "🟩" : c === "middle" ? "🧍" : "⬜");
  return [
    "```",
    "┌─────────────────────┐",
    `│  ${cell("upper_left")}             ${cell("upper_right")}  │`,
    `│         ${cell("middle")}          │`,
    `│  ${cell("lower_left")}             ${cell("lower_right")}  │`,
    "└─────────────────────┘",
    "```",
  ].join("\n");
}

export interface OpenPlayOutcome {
  scored: boolean;
  wonPossession: boolean;
  triggeredSetPiece: SetPieceKind | null;
  momentumGain: number;
  headline: string;
  commentary: string;
  gifKind: "goal" | "save" | "woodwork" | "skill" | "finesse";
}

/** Resolves a Rock-Paper-Scissors open-play moment between attacker and defender. */
export function resolveOpenPlayMoment(params: {
  zone: RealDuelZone;
  attackMoveId: string;
  defenseMoveId: string;
  attacker: Player;
  defender: Player;
  goalkeeper: Player;
  momentumBonus?: number;
  rng?: () => number;
}): OpenPlayOutcome {
  const { zone, attackMoveId, defenseMoveId, attacker, defender, goalkeeper, momentumBonus = 0, rng = Math.random } = params;
  const zoneMoves = OPEN_PLAY_MOVES[zone];
  const atkDef = zoneMoves.attack.find((m) => m.id === attackMoveId) ?? zoneMoves.attack[0]!;
  const defDef = zoneMoves.defense.find((m) => m.id === defenseMoveId) ?? zoneMoves.defense[0]!;
  const skillTag = atkDef.id === "skill" ? ` (${SKILL_NAMES[Math.floor(rng() * SKILL_NAMES.length)]})` : "";

  // Exact Rock-Paper-Scissors counter!
  if (defDef.beats === atkDef.id) {
    return {
      scored: false,
      wonPossession: false,
      triggeredSetPiece: null,
      momentumGain: 0,
      headline: "COUNTERED!",
      commentary: `🛡️ **${defender.shortName}** read **${atkDef.label}${skillTag}** with **${defDef.label}** and won the ball cleanly!`,
      gifKind: "save",
    };
  }

  // Reckless Slide Tackle vs Skill Move or All-Out High Press vs Calm Spin draws a dangerous foul!
  if (
    (zone === "ATTACK" && defDef.id === "slide_tackle" && atkDef.id === "skill") ||
    (zone === "DEFENSE" && defDef.id === "high_press" && atkDef.id === "calm_recycle")
  ) {
    const setPiece: SetPieceKind = zone === "ATTACK" && rng() < 0.6 ? "PENALTY" : "FREEKICK";
    return {
      scored: false,
      wonPossession: true,
      triggeredSetPiece: setPiece,
      momentumGain: 0,
      headline: setPiece === "PENALTY" ? "PENALTY AWARDED!" : "DANGEROUS FREE KICK!",
      commentary: `🟨 **${defender.shortName}** mistimed **${defDef.label}** against **${attacker.shortName}'s ${atkDef.label}${skillTag}** — **${setPiece === "PENALTY" ? "PENALTY!" : "FREE KICK!"}**`,
      gifKind: "skill",
    };
  }

  // Defense/Midfield build-up success builds deadly momentum (or long shot scores!).
  if (zone === "DEFENSE" || (zone === "MIDFIELD" && atkDef.id !== "long_shot")) {
    return {
      scored: false,
      wonPossession: true,
      triggeredSetPiece: null,
      momentumGain: 0.16,
      headline: zone === "DEFENSE" ? "PRESS BROKEN!" : "MIDFIELD DOMINATED!",
      commentary: `🔥 **${attacker.shortName}** bypassed **${defDef.label}** with **${atkDef.label}** — surging toward the box!`,
      gifKind: "skill",
    };
  }

  // Attacking zone (or Midfield Long Shot) — finish vs Goalkeeper!
  const edge = (attacker.overall - goalkeeper.overall) * 0.012 + momentumBonus;
  const finishChance = Math.max(0.45, Math.min(0.88, (atkDef.id === "long_shot" ? 0.48 : 0.68) + edge));
  const roll = rng();

  if (roll < finishChance) {
    return {
      scored: true,
      wonPossession: true,
      triggeredSetPiece: null,
      momentumGain: 0,
      headline: "GOOOAAALLL!",
      commentary: `⚽ **${attacker.shortName}** beat **${defDef.label}** with **${atkDef.label}${skillTag}** and buried it past **${goalkeeper.shortName}**!`,
      gifKind: atkDef.id === "long_shot" || atkDef.id === "skill" ? "finesse" : "goal",
    };
  }

  const isWoodwork = roll < finishChance + 0.12;
  return {
    scored: false,
    wonPossession: false,
    triggeredSetPiece: null,
    momentumGain: 0,
    headline: isWoodwork ? "OFF THE BAR!" : "CLUTCH SAVE!",
    commentary: isWoodwork
      ? `🪵 **${attacker.shortName}** unlocked space with **${atkDef.label}${skillTag}** — CRASHES OFF THE CROSSBAR!`
      : `🧤 **${attacker.shortName}** broke free with **${atkDef.label}${skillTag}**, but **${goalkeeper.shortName}** makes a monster save!`,
    gifKind: isWoodwork ? "woodwork" : "save",
  };
}

export interface SetPieceOutcome {
  scored: boolean;
  headline: string;
  commentary: string;
  gifKind: "goal" | "save" | "woodwork";
}

/** Resolves a Penalty / Free Kick shootout using shot type, 5-direction corners, and player stats. */
export function resolveSetPieceMoment(params: {
  kind: SetPieceKind;
  shotType: ShotType;
  shooterCorner: GoalCorner;
  keeperCorner: GoalCorner;
  shooter: Player;
  goalkeeper: Player;
  rng?: () => number;
}): SetPieceOutcome {
  const { kind, shotType, shooterCorner, keeperCorner, shooter, goalkeeper, rng = Math.random } = params;
  const tag = kind === "PENALTY" ? "Penalty" : "Free Kick";
  const shotLabel = SHOT_TYPES[shotType].label;
  const sCorner = GOAL_CORNERS[shooterCorner].label;
  const kCorner = GOAL_CORNERS[keeperCorner].label;

  if (shotType === "chip") {
    if (keeperCorner === "middle") {
      return {
        scored: false,
        headline: `${tag.toUpperCase()} SAVED!`,
        commentary: `🧤 **${goalkeeper.shortName}** stood ground (**${kCorner}**) and plucked **${shooter.shortName}'s Chip** out of mid-air!`,
        gifKind: "save",
      };
    }
    return {
      scored: true,
      headline: "PANENKA GOOOAAALLL!",
      commentary: `🪶⚽ **${shooter.shortName}** chipped into **${sCorner}** while **${goalkeeper.shortName}** dived **${kCorner}**!`,
      gifKind: "goal",
    };
  }

  if (shooterCorner === keeperCorner) {
    const overpower = shotType === "power" ? Math.max(0.12, 0.24 + (shooter.sho - goalkeeper.overall) * 0.01) : 0.08;
    if (rng() < overpower) {
      return {
        scored: true,
        headline: "UNSTOPPABLE!",
        commentary: `💥⚽ **${goalkeeper.shortName}** guessed **${kCorner}**, but **${shooter.shortName}'s ${shotLabel}** blew right through!`,
        gifKind: "goal",
      };
    }
    return {
      scored: false,
      headline: `${tag.toUpperCase()} SAVED!`,
      commentary: `🧤 **${goalkeeper.shortName}** flew to **${kCorner}** and denied **${shooter.shortName}'s ${shotLabel}**!`,
      gifKind: "save",
    };
  }

  // Low driven slips under upper dive on same side frequently.
  const sameSideLeft = (shooterCorner === "lower_left" || shooterCorner === "upper_left") && (keeperCorner === "lower_left" || keeperCorner === "upper_left");
  const sameSideRight = (shooterCorner === "lower_right" || shooterCorner === "upper_right") && (keeperCorner === "lower_right" || keeperCorner === "upper_right");
  if ((sameSideLeft || sameSideRight) && shotType !== "low_driven" && rng() < 0.32) {
    return {
      scored: false,
      headline: "FINGERTIP SAVE!",
      commentary: `🧤 **${goalkeeper.shortName}** went the right side (**${kCorner}**) and tipped away **${shooter.shortName}'s ${shotLabel}**!`,
      gifKind: "save",
    };
  }

  if (shotType === "power" && (shooterCorner === "upper_left" || shooterCorner === "upper_right") && shooter.sho < 78 && rng() < 0.14) {
    return {
      scored: false,
      headline: "OFF THE WOODWORK!",
      commentary: `🪵 **${shooter.shortName}** went **${shotLabel} (${sCorner})** — SMASHES THE BAR!`,
      gifKind: "woodwork",
    };
  }

  return {
    scored: true,
    headline: `${tag.toUpperCase()} GOOOAAALLL!`,
    commentary: `⚽ **${shooter.shortName}** buried **${shotLabel}** into **${sCorner}** as **${goalkeeper.shortName}** dived **${kCorner}**!`,
    gifKind: "goal",
  };
}
