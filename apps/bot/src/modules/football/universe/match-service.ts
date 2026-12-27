/**
 * Stage 3: Persistent H2H & CPU match session orchestration.
 * - Hides pending decisions until both managers submit
 * - Supports turn deadlines with default tactical actions
 * - Persists full stateJson so active matches survive bot restarts
 * - Enforces anti-farming reward caps and awards divisions/MMR/XP/achievements cleanly
 */

import {
  CURRENT_SEASON_KEY,
  ECONOMY_CONFIG,
  MATCH_BALANCE,
  divisionForMmr,
} from "./balance.js";
import { getOwnedCardViews, grantClubXp, resolveHighestDivision } from "./club-service.js";
import {
  buildMatchReport,
  chooseCpuAction,
  initLiveMatchState,
  applySubstitution,
  resolveManagerDilemma,
  resolveMatchPhase,
  resolvePenaltyRound,
  type LiveMatchState,
  type ManagerDilemmaChoice,
  type MatchPlayerSlot,
  type MatchSideState,
  type PenaltyDir,
} from "./match-engine.js";
import { recordTournamentResult } from "./competitive-service.js";
import { PVE_CPU_CLUBS, scalePveReward } from "./events-pve-service.js";
import type { FootballRepository, TxResult } from "./repository.js";
import { randomSeed } from "./rng.js";
import { getActiveSquadEvaluation } from "./squad-service.js";
import type { FootballMatchMode, FootballMatchRecord, OwnedCardView, TacticsConfig } from "./types.js";

const DEFAULT_TACTICS: TacticsConfig = {
  mentality: "BALANCED",
  buildUp: "SHORT_PASSING",
  defensiveApproach: "MID_BLOCK",
  width: "BALANCED",
  defensiveLine: "BALANCED",
};

function toMatchSlot(card: OwnedCardView, suitability = 1.0): MatchPlayerSlot {
  return {
    cardId: card.id,
    name: card.template.name,
    primaryPos: card.template.primaryPos,
    roleGroup: card.template.primaryPos === "GK" ? "GK" : ["CB", "LB", "RB", "LWB", "RWB"].includes(card.template.primaryPos) ? "DEF" : ["CDM", "CM", "CAM", "LM", "RM"].includes(card.template.primaryPos) ? "MID" : "FWD",
    effectiveOvr: card.effectiveOvr,
    suitability,
    stats: { ...card.effectiveStats },
    playstyles: [...card.template.playstyles],
    stamina: 100,
    goals: 0,
    assists: 0,
    saves: 0,
    keyPasses: 0,
    rating: 6.5,
    yellowCard: false,
  };
}

/** Builds a fair, clearly-labeled CPU side scaled to a requested target OVR. */
export function buildCpuSide(cpuKey: string, teamName: string, targetOvr: number, tactics: TacticsConfig = DEFAULT_TACTICS): MatchSideState {
  const mk = (idx: number, name: string, pos: string, roleGroup: MatchPlayerSlot["roleGroup"]): MatchPlayerSlot => ({
    cardId: `cpu_${cpuKey}_${idx}`,
    name,
    primaryPos: pos,
    roleGroup,
    effectiveOvr: targetOvr,
    suitability: 1.0,
    stats: {
      pac: targetOvr, sho: targetOvr, pas: targetOvr, dri: targetOvr, def: targetOvr, phy: targetOvr,
      gkReflexes: roleGroup === "GK" ? targetOvr + 1 : 20,
      gkPositioning: roleGroup === "GK" ? targetOvr : 20,
      gkHandling: roleGroup === "GK" ? targetOvr - 1 : 20,
      gkDiving: roleGroup === "GK" ? targetOvr + 1 : 20,
      gkDistribution: roleGroup === "GK" ? targetOvr - 6 : 20,
    },
    playstyles: roleGroup === "FWD" ? ["Clinical Finisher"] : roleGroup === "MID" ? ["Deep Playmaker"] : roleGroup === "DEF" ? ["Stopper"] : ["Shot Stopper"],
    stamina: 100, goals: 0, assists: 0, saves: 0, keyPasses: 0, rating: 6.5, yellowCard: false,
  });
  return {
    userId: `CPU:${cpuKey}`,
    teamName,
    isCpu: true,
    starters: [
      mk(0, `${teamName} GK`, "GK", "GK"), mk(1, `${teamName} LB`, "LB", "DEF"), mk(2, `${teamName} CB`, "CB", "DEF"),
      mk(3, `${teamName} CB`, "CB", "DEF"), mk(4, `${teamName} RB`, "RB", "DEF"), mk(5, `${teamName} CM`, "CM", "MID"),
      mk(6, `${teamName} CDM`, "CDM", "MID"), mk(7, `${teamName} CAM`, "CAM", "MID"), mk(8, `${teamName} LW`, "LW", "FWD"),
      mk(9, `${teamName} ST`, "ST", "FWD"), mk(10, `${teamName} RW`, "RW", "FWD"),
    ],
    bench: [mk(11, `${teamName} Sub Mid`, "CM", "MID"), mk(12, `${teamName} Sub Fwd`, "ST", "FWD")],
    tactics: { ...tactics },
    chemistry: 68,
    squadOvr: targetOvr,
    score: 0, shots: 0, shotsOnTarget: 0, saves: 0, keyPasses: 0, possTicks: 0, subsUsed: 0,
    momentum: 0, flankConcededCount: 0, countersWon: 0, trailedAtAnyPoint: false,
    dilemmaBonus: { attack: 0, defense: 0, staminaDrainMult: 1 },
  };
}

async function buildHumanSide(repo: FootballRepository, userId: string): Promise<TxResult<MatchSideState>> {
  const club = await repo.getClub(userId);
  if (!club) return { ok: false, error: "Found a club first with `/football start`." };
  const evalRes = await getActiveSquadEvaluation(repo, userId);
  if (!evalRes.ok || !evalRes.data) return { ok: false, error: evalRes.error };
  if (!evalRes.data.isMatchReady) return { ok: false, error: `Your starting XI needs 11 players! Missing: ${evalRes.data.missingSlots.join(", ")}` };

  const eq = evalRes.data;
  const side: MatchSideState = {
    userId,
    teamName: `${club.badge} ${club.name}`,
    isCpu: false,
    starters: eq.starters.map((s) => toMatchSlot(s.card, s.suitability.score)),
    bench: eq.bench.map((b) => toMatchSlot(b.card, 1.0)),
    tactics: {
      mentality: eq.preset.mentality, buildUp: eq.preset.buildUp,
      defensiveApproach: eq.preset.defensiveApproach, width: eq.preset.width, defensiveLine: eq.preset.defensiveLine,
    },
    chemistry: eq.chemistry.total,
    squadOvr: eq.startingXiOvr,
    score: 0, shots: 0, shotsOnTarget: 0, saves: 0, keyPasses: 0, possTicks: 0, subsUsed: 0,
    momentum: 0, flankConcededCount: 0, countersWon: 0, trailedAtAnyPoint: false,
    dilemmaBonus: { attack: 0, defense: 0, staminaDrainMult: 1 },
  };
  return { ok: true, data: side };
}

/** Creates a persistent, restart-recoverable H2H or CPU match. */
export async function createFootballMatch(
  repo: FootballRepository,
  params: {
    guildId: string;
    channelId?: string | null;
    mode: FootballMatchMode;
    homeUserId: string;
    awayUserId?: string | null;
    cpuOpponent?: { key: string; name: string; ovr: number; tactics?: TacticsConfig };
    knockout?: boolean;
    seed?: number;
    tournamentMatchId?: string | null;
  },
): Promise<TxResult<FootballMatchRecord>> {
  const homeRes = await buildHumanSide(repo, params.homeUserId);
  if (!homeRes.ok || !homeRes.data) return { ok: false, error: homeRes.error };

  let awaySide: MatchSideState;
  if (params.awayUserId) {
    if (params.awayUserId === params.homeUserId) return { ok: false, error: "You cannot play against yourself." };
    const awayRes = await buildHumanSide(repo, params.awayUserId);
    if (!awayRes.ok || !awayRes.data) return { ok: false, error: `Opponent squad unavailable: ${awayRes.error}` };
    awaySide = awayRes.data;
  } else {
    const cpu = params.cpuOpponent ?? { key: "rival_std", name: "🤖 Academy Rival XI", ovr: Math.max(62, homeRes.data.squadOvr - 1) };
    awaySide = buildCpuSide(cpu.key, cpu.name, cpu.ovr, cpu.tactics);
  }

  const seed = params.seed ?? randomSeed();
  const state = initLiveMatchState(seed, homeRes.data, awaySide, Boolean(params.knockout));
  const record = await repo.createMatch({
    guildId: params.guildId,
    channelId: params.channelId ?? null,
    messageId: null,
    mode: params.mode,
    status: "ACTIVE",
    seed,
    homeUserId: params.homeUserId,
    awayUserId: params.awayUserId ?? null,
    awayCpuKey: params.cpuOpponent?.key ?? (params.awayUserId ? null : "rival_std"),
    tournamentMatchId: params.tournamentMatchId ?? null,
    stateJson: state,
    phase: state.phase,
    minute: state.minute,
    homeScore: 0,
    awayScore: 0,
    winnerUserId: null,
    deadlineAt: new Date(Date.now() + MATCH_BALANCE.turnDeadlineSec * 1000),
    participants: [
      { userId: params.homeUserId, side: "HOME", isCpu: false, teamName: homeRes.data.teamName, squadOvr: homeRes.data.squadOvr, chemistry: homeRes.data.chemistry, ratingDelta: 0, rewardsClaimed: false },
      { userId: params.awayUserId ?? awaySide.userId, side: "AWAY", isCpu: awaySide.isCpu, teamName: awaySide.teamName, squadOvr: awaySide.squadOvr, chemistry: awaySide.chemistry, ratingDelta: 0, rewardsClaimed: false },
    ],
    events: [],
    decisions: [],
  });
  return { ok: true, data: record };
}

/** Settles finished match rewards, MMR, division, season stars & achievements atomically once. */
async function settleFinishedMatch(repo: FootballRepository, match: FootballMatchRecord, state: LiveMatchState): Promise<void> {
  const report = buildMatchReport(state);
  const homeWon = report.winner === "HOME";
  const awayWon = report.winner === "AWAY";
  const isDraw = report.winner === "DRAW";
  const winnerUserId = homeWon ? match.homeUserId : awayWon ? (match.awayUserId ?? null) : null;

  const isRanked = match.mode === "RANKED";
  const since = new Date(Date.now() - 86_400_000);
  const repeatCount = match.awayUserId
    ? await repo.countMatchesBetween(match.homeUserId, match.awayUserId, match.mode, since)
    : 0;
  const antiFarmBlocked = isRanked && match.awayUserId !== null && repeatCount >= ECONOMY_CONFIG.antiFarmMaxDailySameOpponent;

  const applySide = async (userId: string, isHome: boolean, won: boolean, lost: boolean, oppMmr: number) => {
    const club = await repo.getClub(userId);
    if (!club) return;
    const score = won ? 1 : isDraw ? 0.5 : 0;
    const expected = 1 / (1 + Math.pow(10, (oppMmr - club.mmr) / 400));
    const delta = isRanked && !antiFarmBlocked ? Math.round(MATCH_BALANCE.eloKFactor * (score - expected)) : 0;
    const claimed = await repo.markParticipantRewardsClaimed(match.id, userId, delta);
    if (!claimed) return;

    const mySide = isHome ? state.home : state.away;
    const oppSide = isHome ? state.away : state.home;
    const newMmr = Math.max(400, club.mmr + delta);
    const newDiv = divisionForMmr(newMmr);
    const starsEarned = match.mode === "FRIENDLY" || antiFarmBlocked ? 0 : won ? MATCH_BALANCE.winStars : isDraw ? MATCH_BALANCE.drawStars : 0;
    const cpuProfile = match.mode === "CPU" ? PVE_CPU_CLUBS.find((c) => c.key === match.awayCpuKey) : undefined;
    let rewardBundle: Partial<Record<"COINS" | "GEMS" | "STARS" | "RANK_TOKENS" | "TRAINING_XP", number>>;
    if (match.mode === "CPU" && won && cpuProfile) {
      const recentMatches = await repo.listMatchesForUser(userId, 20);
      const todayKey = new Date().toISOString().slice(0, 10);
      const dailyCpuCount = recentMatches.filter((m) => m.mode === "CPU" && m.status === "FINISHED" && m.updatedAt.toISOString().slice(0, 10) === todayKey).length;
      rewardBundle = { ...scalePveReward(cpuProfile.baseReward, Math.max(0, dailyCpuCount - 1)) };
      rewardBundle.STARS = (rewardBundle.STARS ?? 0) + starsEarned;
    } else {
      rewardBundle = {
        COINS: match.mode === "FRIENDLY" ? 40 : antiFarmBlocked ? 20 : won ? MATCH_BALANCE.winCoins : isDraw ? MATCH_BALANCE.drawCoins : MATCH_BALANCE.lossCoins,
        STARS: starsEarned,
        TRAINING_XP: match.mode === "FRIENDLY" ? 25 : won ? MATCH_BALANCE.winTrainingXp : isDraw ? MATCH_BALANCE.drawTrainingXp : MATCH_BALANCE.lossTrainingXp,
        RANK_TOKENS: match.mode === "FRIENDLY" ? 1 : won ? MATCH_BALANCE.winRankTokens : MATCH_BALANCE.lossRankTokens,
      };
    }
    const xp = match.mode === "FRIENDLY" ? 20 : won ? MATCH_BALANCE.winXp : isDraw ? MATCH_BALANCE.drawXp : MATCH_BALANCE.lossXp;

    await repo.updateClub(userId, {
      mmr: newMmr,
      division: newDiv,
      highestDivision: resolveHighestDivision(club.highestDivision, newDiv),
      seasonStars: club.seasonStars + (rewardBundle.STARS ?? 0),
      matchesPlayed: club.matchesPlayed + 1,
      wins: club.wins + (won ? 1 : 0),
      draws: club.draws + (isDraw ? 1 : 0),
      losses: club.losses + (lost ? 1 : 0),
      goalsFor: club.goalsFor + mySide.score,
      goalsAgainst: club.goalsAgainst + oppSide.score,
      cleanSheets: club.cleanSheets + (oppSide.score === 0 ? 1 : 0),
      currentStreak: won ? club.currentStreak + 1 : 0,
      bestStreak: won ? Math.max(club.bestStreak, club.currentStreak + 1) : club.bestStreak,
    });
    await repo.applyWalletDelta(userId, rewardBundle, `MATCH_${match.mode}`, match.id);
    await grantClubXp(repo, userId, xp);

    // Update season progress.
    const existingSeason = await repo.getSeasonProgress(userId, CURRENT_SEASON_KEY);
    await repo.upsertSeasonProgress({
      userId,
      seasonKey: CURRENT_SEASON_KEY,
      stars: (existingSeason?.stars ?? 0) + starsEarned,
      mmr: newMmr,
      division: newDiv,
      peakDivision: resolveHighestDivision(existingSeason?.peakDivision ?? "ROOKIE", newDiv),
      matchesPlayed: (existingSeason?.matchesPlayed ?? 0) + 1,
      claimedTier: existingSeason?.claimedTier ?? 0,
    });

    if (won) await repo.unlockAchievement(userId, "FIRST_VICTORY");
    if (won && mySide.score - oppSide.score >= 2 && mySide.countersWon >= 1) await repo.unlockAchievement(userId, "TACTICAL_GENIUS");
    if (won && mySide.trailedAtAnyPoint) await repo.unlockAchievement(userId, "COMEBACK_KING");
    if (club.seasonStars + starsEarned >= 30) await repo.unlockAchievement(userId, "GOLDEN_SEASON");
    if (newDiv === "LEGEND") await repo.unlockAchievement(userId, "CLUB_LEGEND");
  };

  const homeClub = await repo.getClub(match.homeUserId);
  const awayClub = match.awayUserId ? await repo.getClub(match.awayUserId) : null;
  await applySide(match.homeUserId, true, homeWon, awayWon, awayClub?.mmr ?? 1000);
  if (match.awayUserId) {
    await applySide(match.awayUserId, false, awayWon, homeWon, homeClub?.mmr ?? 1000);
  }
  await repo.saveMatchState(match.id, { winnerUserId });
  if (winnerUserId && match.tournamentMatchId && match.tournamentMatchId.includes(":")) {
    const [tId, bMatchId] = match.tournamentMatchId.split(":");
    if (tId && bMatchId) {
      await recordTournamentResult(repo, tId, bMatchId, winnerUserId, report.scoreline);
    }
  }
}

/**
 * Submits a private tactical decision for a phase.
 * For H2H, NEVER reveals one manager's pending pick before both sides lock!
 * For CPU matches, automatically resolves the turn with fair AI logic.
 */
export async function submitMatchDecision(
  repo: FootballRepository,
  matchId: string,
  userId: string,
  action: string,
  options?: { isDefault?: boolean; cpuDifficulty?: "EASY" | "NORMAL" | "HARD" },
): Promise<TxResult<{ match: FootballMatchRecord; resolved: boolean; events: FootballMatchRecord["events"]; report?: ReturnType<typeof buildMatchReport> }>> {
  const match = await repo.getMatch(matchId);
  if (!match) return { ok: false, error: "Match not found." };
  if (match.status === "FINISHED") return { ok: false, error: "Match has already finished." };

  const side: "HOME" | "AWAY" | null = userId === match.homeUserId ? "HOME" : userId === match.awayUserId ? "AWAY" : null;
  if (!side) return { ok: false, error: "You are not a participant in this match." };

  const state = structuredClone(match.stateJson) as LiveMatchState;
  const decRes = await repo.recordMatchDecision(matchId, {
    phase: state.phase, side, userId, action, isDefault: Boolean(options?.isDefault), isManagerDilemma: false, submittedAt: new Date(),
  });
  if (!decRes.ok) return { ok: false, error: decRes.error };

  let phasePicks = decRes.data ?? [];
  if (!match.awayUserId && side === "HOME") {
    const cpuAction = chooseCpuAction(state, state.possession === "AWAY", options?.cpuDifficulty ?? "NORMAL");
    const cpuRes = await repo.recordMatchDecision(matchId, {
      phase: state.phase, side: "AWAY", userId: null, action: cpuAction, isDefault: false, isManagerDilemma: false, submittedAt: new Date(),
    });
    if (cpuRes.ok && cpuRes.data) phasePicks = cpuRes.data;
  }

  const homePick = phasePicks.find((d) => d.side === "HOME")?.action;
  const awayPick = phasePicks.find((d) => d.side === "AWAY")?.action;
  if (!homePick || !awayPick) {
    // Still waiting for opponent — keep pending choice strictly hidden!
    return { ok: true, data: { match, resolved: false, events: [] } };
  }

  const newEvents = resolveMatchPhase(state, homePick, awayPick);
  const updated = await repo.saveMatchState(
    matchId,
    {
      status: state.status,
      stateJson: state,
      phase: state.phase,
      minute: state.minute,
      homeScore: state.home.score,
      awayScore: state.away.score,
      deadlineAt: state.status === "FINISHED" ? null : new Date(Date.now() + MATCH_BALANCE.turnDeadlineSec * 1000),
    },
    newEvents,
  );
  if (state.status === "FINISHED") {
    await settleFinishedMatch(repo, updated, state);
    const finalMatch = (await repo.getMatch(matchId))!;
    return { ok: true, data: { match: finalMatch, resolved: true, events: newEvents, report: buildMatchReport(state) } };
  }
  return { ok: true, data: { match: updated, resolved: true, events: newEvents } };
}

/** Handles a pending Manager Decision dilemma for the eligible manager. */
export async function submitManagerDilemma(
  repo: FootballRepository,
  matchId: string,
  userId: string,
  choice: ManagerDilemmaChoice,
): Promise<TxResult<{ line: string; match: FootballMatchRecord }>> {
  const match = await repo.getMatch(matchId);
  if (!match) return { ok: false, error: "Match not found." };
  const state = structuredClone(match.stateJson) as LiveMatchState;
  if (!state.activeDilemma) return { ok: false, error: "No active Manager Decision right now." };
  const expectedUser = state.activeDilemma.side === "HOME" ? match.homeUserId : match.awayUserId;
  if (userId !== expectedUser) return { ok: false, error: "This tactical dilemma belongs to the opposing manager." };
  const line = resolveManagerDilemma(state, state.activeDilemma.side, choice);
  const ev = { seq: state.lastEvents.length + 1, minute: state.minute, phase: state.phase, kind: "DILEMMA", actorName: userId, description: line, dataJson: { choice } };
  state.lastEvents.push(ev);
  const updated = await repo.saveMatchState(matchId, { stateJson: state }, [ev]);
  return { ok: true, data: { line, match: updated } };
}

/** Resolves a timed-out match phase using default tactical actions so games never stall. */
export async function processTimedOutMatch(repo: FootballRepository, matchId: string): Promise<boolean> {
  const match = await repo.getMatch(matchId);
  if (!match || match.status !== "ACTIVE" || !match.deadlineAt || match.deadlineAt > new Date()) return false;
  const state = match.stateJson as LiveMatchState;
  const homeDone = match.decisions.some((d) => d.phase === state.phase && d.side === "HOME");
  const awayDone = match.decisions.some((d) => d.phase === state.phase && d.side === "AWAY");
  if (!homeDone) await submitMatchDecision(repo, matchId, match.homeUserId, state.possession === "HOME" ? "retain_possession" : "hold_shape", { isDefault: true });
  if (!awayDone && match.awayUserId) await submitMatchDecision(repo, matchId, match.awayUserId, state.possession === "AWAY" ? "retain_possession" : "hold_shape", { isDefault: true });
  return true;
}

/** Applies an interactive bench substitution during a live match. */
export async function submitMatchSubstitution(
  repo: FootballRepository,
  matchId: string,
  userId: string,
  outCardId: string,
  inCardId: string,
): Promise<TxResult<{ line: string; match: FootballMatchRecord }>> {
  const match = await repo.getMatch(matchId);
  if (!match || match.status === "FINISHED") return { ok: false, error: "Match is not active." };
  const sideKey: "HOME" | "AWAY" | null = userId === match.homeUserId ? "HOME" : userId === match.awayUserId ? "AWAY" : null;
  if (!sideKey) return { ok: false, error: "You are not a participant in this match." };

  const state = structuredClone(match.stateJson) as LiveMatchState;
  const targetSide = sideKey === "HOME" ? state.home : state.away;
  const res = applySubstitution(targetSide, outCardId, inCardId);
  if (!res.ok || !res.line) return { ok: false, error: res.error };

  const ev = { seq: state.lastEvents.length + 1, minute: state.minute, phase: state.phase, kind: "SUB", actorName: userId, description: res.line, dataJson: { outCardId, inCardId } };
  state.lastEvents.push(ev);
  const updated = await repo.saveMatchState(matchId, { stateJson: state }, [ev]);
  return { ok: true, data: { line: res.line, match: updated } };
}

/** Handles one penalty shootout choice (simultaneous hidden pick for H2H, instant CPU response for PvE). */
export async function submitPenaltyChoice(
  repo: FootballRepository,
  matchId: string,
  userId: string,
  dir: PenaltyDir,
): Promise<TxResult<{ resolved: boolean; line?: string; match: FootballMatchRecord; report?: ReturnType<typeof buildMatchReport> }>> {
  const match = await repo.getMatch(matchId);
  if (!match) return { ok: false, error: "Match not found." };
  const state = structuredClone(match.stateJson) as LiveMatchState;
  if (state.status !== "PENALTIES") return { ok: false, error: "Match is not in a penalty shootout." };

  const userSide: "HOME" | "AWAY" | null = userId === match.homeUserId ? "HOME" : userId === match.awayUserId ? "AWAY" : null;
  if (!userSide) return { ok: false, error: "You are not a participant in this match." };

  const penPhase = 1000 + state.penLog.length;
  const lockRes = await repo.recordMatchDecision(matchId, {
    phase: penPhase, side: userSide, userId, action: dir, isDefault: false, isManagerDilemma: false, submittedAt: new Date(),
  });
  if (!lockRes.ok) return { ok: false, error: lockRes.error };

  let picks = lockRes.data ?? [];
  if (!match.awayUserId && userSide === "HOME") {
    const dirs: PenaltyDir[] = ["left", "center", "right"];
    const cpuDir = dirs[(state.seed + state.penLog.length * 13) % 3]!;
    const cpuRes = await repo.recordMatchDecision(matchId, {
      phase: penPhase, side: "AWAY", userId: null, action: cpuDir, isDefault: false, isManagerDilemma: false, submittedAt: new Date(),
    });
    if (cpuRes.ok && cpuRes.data) picks = cpuRes.data;
  }

  const hPick = picks.find((p) => p.side === "HOME")?.action as PenaltyDir | undefined;
  const aPick = picks.find((p) => p.side === "AWAY")?.action as PenaltyDir | undefined;
  if (!hPick || !aPick) return { ok: true, data: { resolved: false, match } };

  const shooterSide = state.penLog.length % 2 === 0 ? "HOME" : "AWAY";
  const line = resolvePenaltyRound(state, shooterSide === "HOME" ? hPick : aPick, shooterSide === "HOME" ? aPick : hPick, shooterSide);
  const ev = { seq: state.lastEvents.length + 1, minute: 120, phase: penPhase, kind: "PENALTY", actorName: shooterSide, description: line, dataJson: { shooterSide, hPick, aPick } };
  state.lastEvents.push(ev);
  const finished = (state as LiveMatchState).status === "FINISHED";
  state.currentPrompt = finished ? "Penalty shootout decided!" : `120' — Shootout (${state.homePens}–${state.awayPens}). Next kicker: **${state.penLog.length % 2 === 0 ? state.home.teamName : state.away.teamName}**!`;

  const updated = await repo.saveMatchState(matchId, { status: state.status, stateJson: state, homeScore: state.home.score, awayScore: state.away.score }, [ev]);
  if (finished) {
    await settleFinishedMatch(repo, updated, state);
    const finalMatch = (await repo.getMatch(matchId))!;
    return { ok: true, data: { resolved: true, line, match: finalMatch, report: buildMatchReport(state) } };
  }
  return { ok: true, data: { resolved: true, line, match: updated } };
}

/** Resolves one penalty direction pick during a knockout shootout (backwards-compatible helper). */
export async function submitPenaltyKick(repo: FootballRepository, matchId: string, shooterDir: PenaltyDir, keeperDir: PenaltyDir, side: "HOME" | "AWAY") {
  const match = (await repo.getMatch(matchId))!;
  const state = structuredClone(match.stateJson) as LiveMatchState;
  const line = resolvePenaltyRound(state, shooterDir, keeperDir, side);
  const updated = await repo.saveMatchState(matchId, { status: state.status, stateJson: state });
  if (state.status === "FINISHED") await settleFinishedMatch(repo, updated, state);
  return { line, match: (await repo.getMatch(matchId))! };
}
