import assert from "node:assert/strict";
import test from "node:test";
import { ButtonStyle } from "discord.js";
import type { Player } from "@turtle/database";
import { SEED_PLAYERS } from "@turtle/database";
import { pickAsymmetricDraftCandidates } from "../src/modules/football/draft-pool.js";
import { duelCommand } from "../src/modules/football/duel.js";
import {
  DUEL_COIN_REWARDS,
  formatVoteSlots,
  resolveWinningVoteIndex,
} from "../src/modules/football/duel-lobby.js";
import {
  buildDraftRoundView,
  type ActiveDraftRound,
  type DuelLobbySession,
} from "../src/modules/football/duel-lobby-ui.js";
import {
  OPEN_PLAY_MOVES,
  renderGoalFrame,
  resolveOpenPlayMoment,
  resolveSetPieceMoment,
} from "../src/modules/football/real-duel-rules.js";
import {
  buildRealDuelBroadcastView,
  buildSecretControlView,
  type RealDuelTurnState,
} from "../src/modules/football/real-duel-ui.js";
import type { MatchSimulationResult } from "../src/modules/football/embeds.js";
import {
  buildMatchTimelineSteps,
  LIVE_MATCH_TICK_MS,
  streamLiveMatchSimulation,
} from "../src/modules/football/live-match.js";

test("DUEL_COIN_REWARDS scale cleanly from 1v1 to 5v5", () => {
  assert.equal(DUEL_COIN_REWARDS[1], 50);
  assert.equal(DUEL_COIN_REWARDS[2], 75);
  assert.equal(DUEL_COIN_REWARDS[3], 100);
  assert.equal(DUEL_COIN_REWARDS[4], 125);
  assert.equal(DUEL_COIN_REWARDS[5], 150);
});

test("resolveWinningVoteIndex picks majority option and falls back safely", () => {
  assert.equal(resolveWinningVoteIndex([1, 2, 1, 0, 1]), 1);
  assert.equal(resolveWinningVoteIndex([], 0), 0);
});

test("formatVoteSlots creates slots matching team player count with green ticks", () => {
  assert.equal(formatVoteSlots(0, 3), "⬜ ⬜ ⬜");
  assert.equal(formatVoteSlots(1, 3), "✅ ⬜ ⬜");
  assert.equal(formatVoteSlots(3, 3), "✅ ✅ ✅");
  assert.equal(formatVoteSlots(2, 5), "✅ ✅ ⬜ ⬜ ⬜");
  assert.equal(formatVoteSlots(0, 0), "🤖 *AI Auto-Pick*");
});

test("buildDraftRoundView turns voted player row and button green with team-sized tick slots", () => {
  const mkPlayer = (id: number, shortName: string): Player =>
    ({ id, name: shortName, shortName, overall: 89, exactPos: "ST", club: "Real Madrid" }) as Player;

  const session: DuelLobbySession = {
    id: "abc",
    guildId: "g1",
    channelId: "c1",
    messageId: "m1",
    hostId: "u1",
    teamSize: 3,
    status: "DRAFTING",
    homeTeam: [
      { userId: "u1", username: "P1" },
      { userId: "u2", username: "P2" },
      { userId: "u3", username: "P3" },
    ],
    awayTeam: [{ userId: "u4", username: "P4" }],
    homePicks: [],
    awayPicks: [],
    homeManager: null,
    awayManager: null,
    currentRound: null,
  };

  const round: ActiveDraftRound = {
    roundIndex: 0,
    label: "ST (FWD)",
    deadlineUnix: 1700000000,
    homeChoices: [
      { id: 1, name: "Mbappe", meta: "91 ST • Real Madrid", raw: mkPlayer(1, "Mbappe") },
      { id: 2, name: "Haaland", meta: "91 ST • Man City", raw: mkPlayer(2, "Haaland") },
      { id: 3, name: "Kane", meta: "90 ST • Bayern", raw: mkPlayer(3, "Kane") },
    ],
    awayChoices: [
      { id: 4, name: "Lewandowski", meta: "89 ST • Barcelona", raw: mkPlayer(4, "Lewandowski") },
      { id: 5, name: "Osimhen", meta: "87 ST • Napoli", raw: mkPlayer(5, "Osimhen") },
      { id: 6, name: "Isak", meta: "86 ST • Newcastle", raw: mkPlayer(6, "Isak") },
    ],
    homeVotes: new Map([["u1", 1]]),
    awayVotes: new Map(),
  };

  const view = buildDraftRoundView(session, round);
  const homeField = view.embeds[0]!.data.fields![0]!;
  assert.ok(homeField.value.includes("🟢 **2. Haaland**"));
  assert.ok(homeField.value.includes("✅ ⬜ ⬜"));
  assert.ok(!homeField.value.includes("vote(s)"));

  const buttons = view.components[0]!.components.map((b) => b.toJSON());
  assert.equal(buttons[0]!.style, ButtonStyle.Secondary);
  assert.equal(buttons[1]!.style, ButtonStyle.Success);
  assert.equal(buttons[2]!.style, ButtonStyle.Secondary);
});

test("buildMatchTimelineSteps + streamLiveMatchSimulation advance chronologically with 3s default tick", async () => {
  assert.equal(LIVE_MATCH_TICK_MS, 3000);
  const sim: MatchSimulationResult = {
    homeScore: 2,
    awayScore: 1,
    winner: "HOME",
    homeXG: 2.1,
    awayXG: 1.0,
    homePossession: 56,
    awayPossession: 44,
    homeRatings: { overall: 89, attack: 90, midfield: 88, defense: 87, goalkeeping: 88, chemistry: 95 },
    awayRatings: { overall: 87, attack: 86, midfield: 87, defense: 86, goalkeeping: 87, chemistry: 90 },
    motm: { team: "HOME", playerName: "Mbappe", rating: 9.2, goals: 2, assists: 0 },
    events: [
      { minute: 68, team: "HOME", type: "GOAL", playerName: "Mbappe", description: "⚽ **68'** — **Mbappe** scores!" },
      { minute: 19, team: "HOME", type: "GOAL", playerName: "Mbappe", description: "⚽ **19'** — **Mbappe** scores!" },
      { minute: 33, team: "AWAY", type: "GOAL", playerName: "Kane", description: "⚽ **33'** — **Kane** scores!" },
    ],
  };

  const steps = buildMatchTimelineSteps(sim);
  assert.equal(steps[0]!.minute, 19);
  assert.equal(steps[0]!.homeScore, 1);
  assert.equal(steps[0]!.awayScore, 0);
  assert.ok(steps.some((s) => s.isHalfTime && s.minute === 45));
  assert.equal(steps.at(-1)!.homeScore, 2);
  assert.equal(steps.at(-1)!.awayScore, 1);

  const frames: Array<{ title: string; gif: string }> = [];
  await streamLiveMatchSimulation({
    homeName: "Blue FC",
    awayName: "Red FC",
    sim,
    tickMs: 1,
    editMessage: async (payload) => {
      frames.push({
        title: payload.embeds[0]?.data.title ?? "",
        gif: payload.embeds[0]?.data.image?.url ?? "",
      });
    },
  });
  assert.ok(frames[0]!.title.includes("KICKOFF"));
  assert.ok(frames.at(-1)!.title.includes("2 — 1"));
  assert.ok(frames.every((f) => f.gif.endsWith(".gif")));
});

test("pickAsymmetricDraftCandidates produces wide unfair OVR spreads without balancing teams", () => {
  const dbSample = SEED_PLAYERS.map((p, i) => ({ ...p, id: i + 1 })) as Player[];
  let sawUnderdog = false;
  let sawElite = false;
  let sawAsymmetricGap = false;

  for (let i = 0; i < 20; i++) {
    const home = pickAsymmetricDraftCandidates(dbSample, "ST", new Set());
    const away = pickAsymmetricDraftCandidates(dbSample, "ST", new Set());
    assert.equal(home.length, 3);
    assert.equal(away.length, 3);
    assert.equal(new Set(home.map((p) => p.id)).size, 3);
    if (home.some((p) => p.overall <= 77) || away.some((p) => p.overall <= 77)) sawUnderdog = true;
    if (home.some((p) => p.overall >= 86) || away.some((p) => p.overall >= 86)) sawElite = true;
    const hMax = Math.max(...home.map((p) => p.overall));
    const aMax = Math.max(...away.map((p) => p.overall));
    if (Math.abs(hMax - aMax) >= 8) sawAsymmetricGap = true;
  }

  assert.ok(sawUnderdog, "expected sub-78 underdog picks");
  assert.ok(sawElite, "expected 86+ elite picks");
  assert.ok(sawAsymmetricGap, "expected asymmetric OVR gaps between teams");
});

test("duelCommand exposes draft, real-duel, and squad subcommands", () => {
  const json = duelCommand.toJSON();
  const subs = (json.options ?? []).map((o) => o.name);
  assert.deepEqual(subs, ["draft", "real-duel", "squad"]);
});

test("Real-Duel open-play RPS counters stop matching attacks across Attack, Midfield, and Defense", () => {
  const mkPlayer = (shortName: string, overall: number): Player =>
    ({ id: 1, name: shortName, shortName, overall, exactPos: "ST", sho: overall, pac: overall, pas: overall, dri: overall, def: overall, phy: overall }) as Player;

  const atk = mkPlayer("Mbappe", 91);
  const def = mkPlayer("Saliba", 87);
  const gk = mkPlayer("Courtois", 90);

  for (const zone of ["ATTACK", "MIDFIELD", "DEFENSE"] as const) {
    for (const defMove of OPEN_PLAY_MOVES[zone].defense) {
      const res = resolveOpenPlayMoment({
        zone,
        attackMoveId: defMove.beats!,
        defenseMoveId: defMove.id,
        attacker: atk,
        defender: def,
        goalkeeper: gk,
      });
      assert.equal(res.scored, false);
      assert.equal(res.wonPossession, false);
      assert.equal(res.headline, "COUNTERED!");
    }
  }

  const foulRes = resolveOpenPlayMoment({
    zone: "ATTACK",
    attackMoveId: "skill",
    defenseMoveId: "slide_tackle",
    attacker: atk,
    defender: def,
    goalkeeper: gk,
    rng: () => 0.2,
  });
  assert.equal(foulRes.triggeredSetPiece, "PENALTY");
});

test("Real-Duel penalty/freekick visual goal grid turns green privately and hides from broadcast", () => {
  const mkPlayer = (shortName: string, overall: number): Player =>
    ({ id: 1, name: shortName, shortName, overall, exactPos: "ST", sho: overall }) as Player;

  const shooter = mkPlayer("Messi", 93);
  const defender = mkPlayer("Rudiger", 88);
  const gk = mkPlayer("Alisson", 89);

  const frame = renderGoalFrame("upper_right");
  assert.ok(frame.includes("🟩"));

  const turn: RealDuelTurnState = {
    id: "t1",
    turnNumber: 3,
    totalTurns: 8,
    minuteLabel: "35'",
    attackSide: "HOME",
    kind: "PENALTY",
    attacker: shooter,
    defender,
    goalkeeper: gk,
    homeScore: 1,
    awayScore: 1,
    homeName: "Blue",
    awayName: "Red",
    deadlineUnix: 1700000000,
    atkChoice: null,
    shotType: "chip",
    atkCorner: "upper_right",
    defChoice: null,
    history: [],
  };

  const secretShooter = buildSecretControlView(turn, "HOME");
  assert.ok(secretShooter.embeds[0]!.data.description!.includes("Upper Right"));
  const shotButtons = secretShooter.components[0]!.components.map((c) => c.toJSON());
  assert.equal(shotButtons[1]!.style, ButtonStyle.Success); // chip turned green
  const topCornerButtons = secretShooter.components[1]!.components.map((c) => c.toJSON());
  assert.equal(topCornerButtons[2]!.style, ButtonStyle.Success); // upper_right turned green

  const broadcast = buildRealDuelBroadcastView(turn);
  const broadcastJson = JSON.stringify(broadcast.embeds[0]!.toJSON());
  assert.ok(!broadcastJson.includes("Upper Right"));
  assert.ok(!broadcastJson.includes("Chip Keeper"));
  const broadcastBtns = broadcast.components[0]!.components.map((c) => c.toJSON());
  assert.equal(broadcastBtns.length, 2);
  assert.equal(broadcastBtns[0]!.style, ButtonStyle.Success); // Home Attack locked green
  assert.equal(broadcastBtns[1]!.style, ButtonStyle.Danger);  // Away GK Dive unlocked

  const chipCaught = resolveSetPieceMoment({
    kind: "PENALTY",
    shotType: "chip",
    shooterCorner: "upper_right",
    keeperCorner: "middle",
    shooter,
    goalkeeper: gk,
  });
  assert.equal(chipCaught.scored, false);

  const chipScored = resolveSetPieceMoment({
    kind: "PENALTY",
    shotType: "chip",
    shooterCorner: "upper_right",
    keeperCorner: "lower_left",
    shooter,
    goalkeeper: gk,
  });
  assert.equal(chipScored.scored, true);
});
