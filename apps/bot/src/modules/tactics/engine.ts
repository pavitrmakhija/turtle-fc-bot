export type TacticsPhase = "BUILD_UP" | "ATTACK_BOX" | "FINISHED";

export type BuildUpAction = "through" | "cross" | "dribble" | "tikitaka";
export type DefenseSetup = "press" | "block" | "trap" | "swarm";
export type ShotType = "finesse" | "chip" | "power" | "trivela" | "driven";
export type KeeperReaction = "rush" | "farpost" | "line" | "sweep";

export interface PitchStar {
  name: string;
  overall: number;
  exactPos: string;
  playStyle: string;
  trait: string;
  pac: number;
  sho: number;
  pas: number;
  dri: number;
  def: number;
}

export interface TacticsSide {
  userId: string;
  username: string;
  clubName: string;
  isAi: boolean;
  stars: {
    fwd: PitchStar;
    mid: PitchStar;
    def: PitchStar;
    gk: PitchStar;
  };
  score: number;
  shots: number;
  shotsOnTarget: number;
  saves: number;
  corners: number;
  yellowCards: number;
  xg: number;
  stamina: number;
  momentum: number; // 0-3 (3 = Power Play Ready)
  usedPowerPlayGoal: boolean;
}

export type HighlightGifKey =
  | "kickoff"
  | "finesse"
  | "chip"
  | "power"
  | "trivela"
  | "driven"
  | "save"
  | "woodwork";

export interface TacticsMatchState {
  id: string;
  guildId: string;
  channelId: string;
  messageId?: string;
  home: TacticsSide;
  away: TacticsSide;
  possession: "HOME" | "AWAY";
  phase: TacticsPhase;
  turn: number;
  maxTurns: number;
  minute: number;
  homePossTicks: number;
  awayPossTicks: number;
  lastGifKey: HighlightGifKey;
  pendingPicks: {
    HOME?: string;
    AWAY?: string;
  };
  log: string[];
}

export const BUILDUP_OPTIONS: Array<{ id: BuildUpAction; label: string; emoji: string }> = [
  { id: "through", label: "Through Ball", emoji: "🎯" },
  { id: "cross", label: "Whipped Cross", emoji: "⚡" },
  { id: "dribble", label: "Skill Dribble", emoji: "🌀" },
  { id: "tikitaka", label: "Tiki-Taka", emoji: "🧠" },
];

export const DEFENSE_OPTIONS: Array<{ id: DefenseSetup; label: string; emoji: string }> = [
  { id: "press", label: "Gegenpress", emoji: "🔥" },
  { id: "block", label: "Low Block", emoji: "🧱" },
  { id: "trap", label: "Wing Trap", emoji: "🛡️" },
  { id: "swarm", label: "Double-Team", emoji: "⚔️" },
];

export const SHOT_OPTIONS: Array<{ id: ShotType; label: string; emoji: string }> = [
  { id: "finesse", label: "Finesse Shot", emoji: "🌀" },
  { id: "chip", label: "Chip Shot", emoji: "🪶" },
  { id: "power", label: "Power Shot", emoji: "💥" },
  { id: "trivela", label: "Trivela", emoji: "🎯" },
  { id: "driven", label: "Low Driven", emoji: "⚡" },
];

export const KEEPER_OPTIONS: Array<{ id: KeeperReaction; label: string; emoji: string }> = [
  { id: "rush", label: "GK Rush", emoji: "🏃" },
  { id: "farpost", label: "Read Far Post", emoji: "🧤" },
  { id: "line", label: "Stay on Line", emoji: "🧱" },
  { id: "sweep", label: "Low Sweep", emoji: "🦅" },
];

const BUILDUP_COUNTERS: Record<BuildUpAction, { beats: DefenseSetup; losesTo: DefenseSetup }> = {
  through: { beats: "press", losesTo: "block" },
  cross: { beats: "block", losesTo: "trap" },
  dribble: { beats: "trap", losesTo: "swarm" },
  tikitaka: { beats: "swarm", losesTo: "press" },
};

const SHOT_MATCHUPS: Record<
  ShotType,
  { baseXG: number; crushes: KeeperReaction; stoppedBy: KeeperReaction; trait: string }
> = {
  finesse: { baseXG: 0.34, crushes: "line", stoppedBy: "farpost", trait: "Finesse Expert" },
  chip: { baseXG: 0.24, crushes: "rush", stoppedBy: "line", trait: "Chip Master" },
  power: { baseXG: 0.36, crushes: "line", stoppedBy: "rush", trait: "Long Shot Taker" },
  trivela: { baseXG: 0.33, crushes: "sweep", stoppedBy: "farpost", trait: "Outside Foot" },
  driven: { baseXG: 0.37, crushes: "farpost", stoppedBy: "sweep", trait: "Clinical Finisher" },
};

export function pickRandomAction(list: ReadonlyArray<{ id: string }>, rng = Math.random): string {
  return list[Math.floor(rng() * list.length)]!.id;
}

function flipPossession(current: "HOME" | "AWAY"): "HOME" | "AWAY" {
  return current === "HOME" ? "AWAY" : "HOME";
}

function advanceTurn(state: TacticsMatchState): boolean {
  state.turn += 1;
  state.possession = flipPossession(state.possession);
  const finished = state.turn > state.maxTurns;
  state.minute = finished ? 90 : Math.min(89, Math.round(((state.turn - 1) / state.maxTurns) * 86) + 4);
  state.phase = finished ? "FINISHED" : "BUILD_UP";
  return finished;
}

/** Resolves one Build-Up or EA FC 26 Box Shot phase using real tactical counters, stats, and xG. */
export function resolveTacticsPhase(
  state: TacticsMatchState,
  homeAction: string,
  awayAction: string,
  rng = Math.random,
): { line: string; finished: boolean } {
  const atkKey = state.possession;
  const defKey = flipPossession(atkKey);
  const attacker = atkKey === "HOME" ? state.home : state.away;
  const defender = defKey === "HOME" ? state.home : state.away;
  const atkPick = atkKey === "HOME" ? homeAction : awayAction;
  const defPick = defKey === "HOME" ? homeAction : awayAction;

  state.pendingPicks = {};

  if (atkKey === "HOME") state.homePossTicks += 1;
  else state.awayPossTicks += 1;

  if (state.phase === "BUILD_UP") {
    const move = (atkPick in BUILDUP_COUNTERS ? atkPick : "through") as BuildUpAction;
    const setup = (defPick as DefenseSetup) || "block";
    const rule = BUILDUP_COUNTERS[move];

    const midStat = (attacker.stars.mid.pas + attacker.stars.mid.dri) / 2;
    const defStat = (defender.stars.def.def + defender.stars.mid.def) / 2;
    const staminaMod = (attacker.stamina - defender.stamina) * 0.002;

    let breakChance = 0.56 + (midStat - defStat) * 0.008 + staminaMod;
    let counterTag = "";
    if (rule.beats === setup) {
      breakChance += 0.24;
      counterTag = " *(Tactical Counter!)*";
    } else if (rule.losesTo === setup) {
      breakChance -= 0.24;
      counterTag = " *(Read by Defense)*";
    }
    breakChance = Math.max(0.18, Math.min(0.88, breakChance));

    attacker.stamina = Math.max(52, attacker.stamina - 4);
    defender.stamina = Math.max(52, defender.stamina - 5);

    const moveLabel = BUILDUP_OPTIONS.find((o) => o.id === move)?.label ?? move;
    const defLabel = DEFENSE_OPTIONS.find((o) => o.id === setup)?.label ?? setup;

    if (rng() < breakChance) {
      attacker.momentum = Math.min(3, attacker.momentum + 1);
      state.phase = "ATTACK_BOX";
      state.minute = Math.min(90, state.minute + 3);
      state.lastGifKey = "kickoff";
      const line = `⚡ **${state.minute}'** — **${attacker.stars.mid.name}** slices through **${defLabel}** with a **${moveLabel}**${counterTag}! Into the box!`;
      state.log.push(line);
      return { line, finished: false };
    }

    defender.momentum = Math.min(3, defender.momentum + 1);
    attacker.momentum = Math.max(0, attacker.momentum - 1);
    state.lastGifKey = "save";
    let foulNote = "";
    if (rng() < 0.14) {
      defender.yellowCards += 1;
      foulNote = ` 🟨 Tactical foul!`;
    }
    const line = `🛡️ **${state.minute}'** — **${defender.stars.def.name}** shuts down **${moveLabel}** using **${defLabel}**${counterTag}!${foulNote}`;
    state.log.push(line);
    return { line, finished: advanceTurn(state) };
  }

  // ATTACK_BOX: EA FC 26 Shot Resolution
  const shot = (atkPick in SHOT_MATCHUPS ? atkPick : "finesse") as ShotType;
  const react = (defPick as KeeperReaction) || "line";
  const profile = SHOT_MATCHUPS[shot];
  const powerPlay = attacker.momentum >= 3;

  const shooter = attacker.stars.fwd;
  const gk = defender.stars.gk;
  const traitBonus = shooter.playStyle === profile.trait ? 0.12 : 0;
  const statDiff = (shooter.sho * 0.65 + shooter.dri * 0.35 - gk.overall) * 0.006;

  let xg = profile.baseXG + traitBonus + statDiff + (attacker.stamina - 75) * 0.002;
  let note = "";

  if (profile.crushes === react) {
    xg += 0.38;
    note = " *(Perfect Counter!)*";
  } else if (profile.stoppedBy === react && !powerPlay) {
    xg -= 0.22;
    note = " *(GK Anticipated)*";
  }
  if (powerPlay) {
    xg += 0.20;
    note = " 🔥 *(Power Play Boost!)*";
  }

  xg = Math.max(0.08, Math.min(0.92, xg));
  attacker.shots += 1;
  attacker.xg += xg;
  attacker.stamina = Math.max(48, attacker.stamina - 5);

  const shotLabel = SHOT_OPTIONS.find((o) => o.id === shot)?.label ?? shot;
  const reactLabel = KEEPER_OPTIONS.find((o) => o.id === react)?.label ?? react;
  const roll = rng();

  if (roll < xg) {
    attacker.score += 1;
    attacker.shotsOnTarget += 1;
    state.lastGifKey = shot;
    if (powerPlay) {
      attacker.usedPowerPlayGoal = true;
      attacker.momentum = 0;
    } else {
      attacker.momentum = Math.min(3, attacker.momentum + 1);
    }
    const line = `⚽ **${state.minute}' GOAL!** **${shooter.name}** buries a **${shotLabel}** past **${gk.name}** (${reactLabel}) [${xg.toFixed(2)} xG]${note}`;
    state.log.push(line);
    return { line, finished: advanceTurn(state) };
  }

  if (roll < xg + 0.12) {
    attacker.momentum = Math.max(0, attacker.momentum - 1);
    state.lastGifKey = "woodwork";
    const line = `🪵 **${state.minute}'** — **${shooter.name}**'s **${shotLabel}** rattles the woodwork! [${xg.toFixed(2)} xG]`;
    state.log.push(line);
    return { line, finished: advanceTurn(state) };
  }

  attacker.shotsOnTarget += 1;
  attacker.corners += rng() < 0.45 ? 1 : 0;
  defender.saves += 1;
  defender.momentum = Math.min(3, defender.momentum + 1);
  attacker.momentum = 0;
  state.lastGifKey = "save";
  const line = `🧤 **${state.minute}' SAVE!** **${gk.name}** (${reactLabel}) denies **${shooter.name}**'s **${shotLabel}**! [${xg.toFixed(2)} xG]${note}`;
  state.log.push(line);
  return { line, finished: advanceTurn(state) };
}

/** Calculates Elo change for PvP matches. */
export function computeEloDelta(
  ratingA: number,
  ratingB: number,
  actualScoreA: 0 | 0.5 | 1,
  kFactor = 24,
): number {
  const expectedA = 1 / (1 + Math.pow(10, (ratingB - ratingA) / 400));
  return Math.round(kFactor * (actualScoreA - expectedA));
}

/** Computes newly earned tactical badges for a manager after a match. */
export function collectEarnedBadges(
  existing: string[],
  stats: {
    won: boolean;
    goalsScored: number;
    goalsConceded: number;
    beatAi: boolean;
    usedPowerPlayGoal: boolean;
  },
): string[] {
  const next = new Set(existing);
  if (stats.won) next.add("🏆 First Tactics Win");
  if (stats.won && stats.goalsConceded === 0) next.add("🧱 Clean Sheet");
  if (stats.goalsScored >= 3) next.add("🔥 Hat-Trick Tactician");
  if (stats.won && stats.beatAi) next.add("🤖 Outsmarted Coach Shell");
  if (stats.usedPowerPlayGoal) next.add("⚡ Power Play Finisher");
  return Array.from(next);
}
