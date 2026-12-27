/**
 * Stage 4: Matchmaking (expanding ranges, never secretly substitutes bots),
 * divisions/seasons, separated leaderboards, and tournaments (single/double elim,
 * round robin, group+knockout) with system-funded rewards and bracket progression.
 */

import { CURRENT_SEASON_KEY, DIVISION_LADDER } from "./balance.js";
import { getFootballDex } from "./club-service.js";
import type { FootballRepository, TxResult } from "./repository.js";
import { getActiveSquadEvaluation } from "./squad-service.js";
import type {
  FootballMatchMode,
  FootballTournamentData,
  FootballTournamentFormat,
  ResourceBundle,
  TournamentEntryData,
} from "./types.js";

/** Attempts to pair a user with a fair human opponent; expands MMR/OVR bands over wait time. */
export async function joinMatchmakingQueue(
  repo: FootballRepository,
  guildId: string,
  userId: string,
  mode: FootballMatchMode = "RANKED",
): Promise<TxResult<{ matched: boolean; opponentUserId?: string; queueSize: number; offerCpuLabel?: string }>> {
  const club = await repo.getClub(userId);
  if (!club) return { ok: false, error: "Found a club first with `/football start`." };
  const squad = await getActiveSquadEvaluation(repo, userId);
  if (!squad.ok || !squad.data?.isMatchReady) return { ok: false, error: "Complete your starting XI (11 players) before queueing." };

  const myMmr = club.mmr;
  const myOvr = squad.data.startingXiOvr;
  const queue = await repo.listMatchmakingQueue(mode);
  const now = Date.now();

  let best: { userId: string; diff: number } | null = null;
  for (const entry of queue) {
    if (entry.userId === userId) continue;
    const waitSec = Math.max(0, (now - entry.joinedAt.getTime()) / 1000);
    const mmrBand = 120 + Math.min(400, Math.floor(waitSec / 15) * 40);
    const ovrBand = 6 + Math.min(18, Math.floor(waitSec / 20) * 2);
    const mmrDiff = Math.abs(entry.mmr - myMmr);
    const ovrDiff = Math.abs(entry.squadOvr - myOvr);
    if (mmrDiff <= mmrBand && ovrDiff <= ovrBand) {
      if (!best || mmrDiff < best.diff) best = { userId: entry.userId, diff: mmrDiff };
    }
  }

  if (best) {
    await repo.dequeueMatchmaking(best.userId);
    await repo.dequeueMatchmaking(userId);
    return { ok: true, data: { matched: true, opponentUserId: best.userId, queueSize: Math.max(0, queue.length - 1) } };
  }

  await repo.enqueueMatchmaking({ userId, guildId, mmr: myMmr, squadOvr: myOvr, mode });
  return {
    ok: true,
    data: {
      matched: false,
      queueSize: queue.length + 1,
      offerCpuLabel: "No human opponent found yet — stay in queue or play a clearly labeled CPU match with `/football match cpu`.",
    },
  };
}

/** Returns strictly non-wealth-skewed leaderboards across 5 categories. */
export async function getFootballLeaderboard(
  repo: FootballRepository,
  category: "rating" | "stars" | "tournaments" | "collection" | "level",
  limit = 10,
): Promise<Array<{ rank: number; userId: string; clubName: string; badge: string; value: string }>> {
  if (category === "stars") {
    const rows = await repo.listSeasonLeaderboard(CURRENT_SEASON_KEY, limit);
    const out = [];
    for (let i = 0; i < rows.length; i++) {
      const c = await repo.getClub(rows[i]!.userId);
      out.push({ rank: i + 1, userId: rows[i]!.userId, clubName: c?.name ?? rows[i]!.userId, badge: c?.badge ?? "⚽", value: `${rows[i]!.stars} ⭐ (${rows[i]!.division})` });
    }
    return out;
  }
  const sortField = category === "rating" ? "mmr" : category === "tournaments" ? "tournamentWins" : "level";
  const clubs = await repo.listClubs(sortField, category === "collection" ? 50 : limit);
  if (category === "collection") {
    const withDex = await Promise.all(clubs.map(async (c) => ({ c, dex: await getFootballDex(repo, c.userId) })));
    return withDex
      .sort((a, b) => b.dex.discoveredCount - a.dex.discoveredCount)
      .slice(0, limit)
      .map((item, i) => ({ rank: i + 1, userId: item.c.userId, clubName: item.c.name, badge: item.c.badge, value: `${item.dex.discoveredCount}/${item.dex.totalTemplates} (${item.dex.completionPct}%)` }));
  }
  return clubs.map((c, i) => ({
    rank: i + 1,
    userId: c.userId,
    clubName: c.name,
    badge: c.badge,
    value:
      category === "rating"
        ? `${c.mmr} MMR • ${DIVISION_LADDER.find((d) => d.division === c.division)?.label ?? c.division} (${c.wins}W-${c.draws}D-${c.losses}L)`
        : category === "tournaments"
          ? `${c.tournamentWins} 🏆`
          : `Lv.${c.level} (${c.xp} XP)`,
  }));
}

export interface BracketPairing {
  round: number;
  matchId: string;
  homeUserId: string;
  awayUserId: string | null;
  winnerUserId: string | null;
  score?: string;
}

/** Creates an official or user-hosted tournament with system-funded rewards (no player wagering). */
export async function createFootballTournament(
  repo: FootballRepository,
  params: {
    guildId: string;
    createdBy: string;
    name: string;
    format: FootballTournamentFormat;
    maxParticipants?: number;
    maxOvr?: number | null;
    requiredFormation?: string | null;
    requiredNation?: string | null;
    rewards?: { first: ResourceBundle; second: ResourceBundle };
  },
): Promise<TxResult<FootballTournamentData>> {
  const maxP = Math.max(2, Math.min(32, params.maxParticipants ?? 8));
  const rec = await repo.createTournament({
    guildId: params.guildId,
    name: params.name.trim().slice(0, 48),
    format: params.format,
    status: "OPEN",
    mode: "TOURNAMENT",
    maxParticipants: maxP,
    maxOvr: params.maxOvr ?? null,
    requiredFormation: params.requiredFormation ?? null,
    requiredNation: params.requiredNation ?? null,
    createdBy: params.createdBy,
    bracketJson: { pairings: [] },
    rewardsJson: params.rewards ?? {
      first: { COINS: 2500, GEMS: 100, RANK_TOKENS: 40, STARS: 10 },
      second: { COINS: 1200, GEMS: 45, RANK_TOKENS: 20, STARS: 5 },
    },
    startsAt: null,
    matchDeadlineSec: 86_400,
    entries: [],
  });
  return { ok: true, data: rec };
}

/** Registers a user into an open tournament after validating squad restrictions. */
export async function registerTournamentEntry(
  repo: FootballRepository,
  tournamentId: string,
  userId: string,
): Promise<TxResult<FootballTournamentData>> {
  const t = await repo.getTournament(tournamentId);
  if (!t || t.status !== "OPEN") return { ok: false, error: "Tournament is not open for registration." };
  if (t.entries.some((e) => e.userId === userId)) return { ok: false, error: "Already registered." };
  if (t.entries.length >= t.maxParticipants) return { ok: false, error: "Tournament is full." };

  const squad = await getActiveSquadEvaluation(repo, userId);
  if (!squad.ok || !squad.data?.isMatchReady) return { ok: false, error: "Build a full 11-player starting XI first." };
  if (t.maxOvr && squad.data.startingXiOvr > t.maxOvr) {
    return { ok: false, error: `Squad OVR (${squad.data.startingXiOvr}) exceeds tournament cap (${t.maxOvr}).` };
  }
  if (t.requiredFormation && squad.data.preset.formation !== t.requiredFormation) {
    return { ok: false, error: `This Formation Cup requires **${t.requiredFormation}**.` };
  }
  if (t.requiredNation) {
    const offNation = squad.data.starters.filter((s) => s.card.template.nationality.toLowerCase() !== t.requiredNation!.toLowerCase());
    if (offNation.length > 0) return { ok: false, error: `This National Cup requires all 11 starters from **${t.requiredNation}**.` };
  }

  const nextEntries: TournamentEntryData[] = [
    ...t.entries,
    { userId, seed: t.entries.length + 1, status: "ACTIVE", points: 0, wins: 0, draws: 0, losses: 0, goalsFor: 0, goalsAgainst: 0 },
  ];
  return { ok: true, data: await repo.updateTournament(tournamentId, { entries: nextEntries }) };
}

/** Generates Round 1 pairings (single/double elim, round robin, or group stage) and starts tournament. */
export async function startTournament(
  repo: FootballRepository,
  tournamentId: string,
): Promise<TxResult<{ tournament: FootballTournamentData; pairings: BracketPairing[] }>> {
  const t = await repo.getTournament(tournamentId);
  if (!t || t.status !== "OPEN") return { ok: false, error: "Tournament cannot be started." };
  if (t.entries.length < 2) return { ok: false, error: "Need at least 2 registered clubs." };

  const pairings: BracketPairing[] = [];
  if (t.format === "ROUND_ROBIN" || t.format === "GROUP_KNOCKOUT") {
    let idx = 1;
    for (let i = 0; i < t.entries.length; i++) {
      for (let j = i + 1; j < t.entries.length; j++) {
        pairings.push({ round: 1, matchId: `RR-${idx++}`, homeUserId: t.entries[i]!.userId, awayUserId: t.entries[j]!.userId, winnerUserId: null });
      }
    }
  } else {
    for (let i = 0; i < t.entries.length; i += 2) {
      const home = t.entries[i]!;
      const away = t.entries[i + 1] ?? null;
      pairings.push({
        round: 1,
        matchId: `R1-M${Math.floor(i / 2) + 1}`,
        homeUserId: home.userId,
        awayUserId: away?.userId ?? null,
        winnerUserId: away ? null : home.userId, // Automatic bye
      });
    }
  }

  const updated = await repo.updateTournament(tournamentId, { status: "IN_PROGRESS", bracketJson: { pairings } });
  return { ok: true, data: { tournament: updated, pairings } };
}

/** Records a tournament match result or no-show walkover and advances rounds / awards system-funded prizes. */
export async function recordTournamentResult(
  repo: FootballRepository,
  tournamentId: string,
  matchId: string,
  winnerUserId: string,
  score = "W/O",
): Promise<TxResult<FootballTournamentData>> {
  const t = await repo.getTournament(tournamentId);
  if (!t || t.status !== "IN_PROGRESS") return { ok: false, error: "Tournament is not in progress." };
  const pairings = ((t.bracketJson as { pairings?: BracketPairing[] }).pairings ?? []).map((p) => ({ ...p }));
  const target = pairings.find((p) => p.matchId === matchId);
  if (!target) return { ok: false, error: "Bracket match not found." };
  if (target.winnerUserId) return { ok: false, error: "Result already recorded." };
  if (winnerUserId !== target.homeUserId && winnerUserId !== target.awayUserId) {
    return { ok: false, error: "Winner must be one of the scheduled clubs." };
  }
  target.winnerUserId = winnerUserId;
  target.score = score;

  const loserId = winnerUserId === target.homeUserId ? target.awayUserId : target.homeUserId;
  const entries = t.entries.map((e) => {
    if (e.userId === winnerUserId) return { ...e, wins: e.wins + 1, points: e.points + 3 };
    if (loserId && e.userId === loserId) {
      return { ...e, losses: e.losses + 1, status: t.format === "SINGLE_ELIM" ? ("ELIMINATED" as const) : e.status };
    }
    return e;
  });

  let status: FootballTournamentData["status"] = t.status;
  const currentRound = Math.max(...pairings.map((p) => p.round));
  const curMatches = pairings.filter((p) => p.round === currentRound);
  if (curMatches.every((p) => p.winnerUserId !== null)) {
    if (t.format === "ROUND_ROBIN") {
      status = "COMPLETED";
    } else {
      const winners = curMatches.map((p) => p.winnerUserId!).filter(Boolean);
      if (winners.length <= 1) {
        status = "COMPLETED";
        const champId = winners[0]!;
        const rewards = t.rewardsJson as { first?: ResourceBundle; second?: ResourceBundle };
        if (rewards.first) await repo.claimRewardOnce(champId, `tourn_${t.id}_1st`, "TOURNAMENT", rewards.first, "TOURNAMENT_WIN");
        if (loserId && rewards.second) await repo.claimRewardOnce(loserId, `tourn_${t.id}_2nd`, "TOURNAMENT", rewards.second, "TOURNAMENT_RUNNERUP");
        const champ = await repo.getClub(champId);
        if (champ) {
          await repo.updateClub(champId, {
            tournamentWins: champ.tournamentWins + 1,
            trophies: [...champ.trophies, `🏆 ${t.name}`],
          });
        }
      } else {
        for (let i = 0; i < winners.length; i += 2) {
          pairings.push({
            round: currentRound + 1,
            matchId: `R${currentRound + 1}-M${Math.floor(i / 2) + 1}`,
            homeUserId: winners[i]!,
            awayUserId: winners[i + 1] ?? null,
            winnerUserId: winners[i + 1] ? null : winners[i]!,
          });
        }
      }
    }
  }

  return { ok: true, data: await repo.updateTournament(tournamentId, { status, entries, bracketJson: { pairings } }) };
}
