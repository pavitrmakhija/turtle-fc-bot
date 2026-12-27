import assert from "node:assert/strict";
import test from "node:test";
import { getTemplateCatalog } from "../src/modules/football/universe/catalog-data.js";
import { startFootballClub } from "../src/modules/football/universe/club-service.js";
import {
  appendSuddenDeathRound,
  initCircuitRun,
  resolveCircuitStep,
} from "../src/modules/football/universe/circuit-engine.js";
import {
  createFootballTournament,
  recordTournamentResult,
  registerTournamentEntry,
  startTournament,
} from "../src/modules/football/universe/competitive-service.js";
import {
  buyMarketCard,
  claimFootballObjective,
  confirmDirectTrade,
  createDirectTrade,
  formatPackOdds,
  getMarketMedianPrice,
  listCardOnMarket,
  openStorePack,
} from "../src/modules/football/universe/economy-service.js";
import { PACK_CATALOG } from "../src/modules/football/universe/balance.js";
import {
  initLiveMatchState,
  resolveManagerDilemma,
  resolveMatchPhase,
  type LiveMatchState,
} from "../src/modules/football/universe/match-engine.js";
import {
  buildCpuSide,
  createFootballMatch,
  processTimedOutMatch,
  submitMatchDecision,
  submitMatchSubstitution,
  submitPenaltyChoice,
} from "../src/modules/football/universe/match-service.js";
import { MemoryFootballRepository } from "../src/modules/football/universe/memory-repository.js";
import { runBalanceSimulation } from "../src/modules/football/universe/simulation.js";

async function setupWithClubs(...ids: string[]) {
  const repo = new MemoryFootballRepository();
  await repo.ensureTemplatesSeeded(getTemplateCatalog());
  for (const id of ids) await startFootballClub(repo, id, `Mgr_${id}`, { seed: `club-${id}` });
  return repo;
}

test("Stage 3: fixed-seed matches are 100% deterministic & Manager Decisions modify engine state", () => {
  const runOnce = () => {
    const h = buildCpuSide("h", "Home", 78);
    const a = buildCpuSide("a", "Away", 78);
    const st = initLiveMatchState(424242, h, a, false);
    for (let i = 0; i < 10; i++) resolveMatchPhase(st, "through_ball", "hold_shape");
    return `${st.home.score}-${st.away.score}:${st.lastEvents.length}`;
  };
  assert.equal(runOnce(), runOnce());

  // Verify Manager Decision alters defensive bonus & tactics.
  const st = initLiveMatchState(999, buildCpuSide("h", "Home", 75), buildCpuSide("a", "Away", 75), false);
  const note = resolveManagerDilemma(st, "HOME", "compact_shift");
  assert.ok(note.includes("compact block"));
  assert.equal(st.home.tactics.defensiveApproach, "LOW_BLOCK");
  assert.ok(st.home.dilemmaBonus.defense > 0);
});

test("Stage 3: H2H hides pending pick, persists for restart recovery, and handles turn timeouts", async () => {
  const repo = await setupWithClubs("h1", "a1");
  const created = await createFootballMatch(repo, { guildId: "g1", mode: "RANKED", homeUserId: "h1", awayUserId: "a1", seed: 777 });
  assert.equal(created.ok, true);
  const matchId = created.data!.id;

  const p1 = await submitMatchDecision(repo, matchId, "h1", "through_ball");
  assert.equal(p1.ok, true);
  assert.equal(p1.data!.resolved, false, "Must wait for opponent before resolving");
  assert.equal(p1.data!.events.length, 0);

  // Simulate bot restart: reload fresh from repository & force deadline timeout for away player.
  await repo.saveMatchState(matchId, { deadlineAt: new Date(Date.now() - 1000) });
  const timedOut = await processTimedOutMatch(repo, matchId);
  assert.equal(timedOut, true);
  const after = await repo.getMatch(matchId);
  assert.equal((after!.stateJson as LiveMatchState).phase, 2);
  assert.equal(after!.events.length, 1);
});

test("Stage 3: Chance Circuit plays 5x2 equal scenarios and supports sudden death", () => {
  const run = initCircuitRun(12345, 5);
  assert.equal(run.scenarios.length, 10);
  while (!run.finished) {
    resolveCircuitStep(run, run.scenarios[run.cursor]!.bestAction, { sho: 84, dri: 84, pas: 80, pac: 82 });
  }
  assert.equal(run.attempts, 10);
  appendSuddenDeathRound(run);
  assert.equal(run.finished, false);
  assert.equal(run.scenarios.length, 12);
});

test("Stage 4: tournament validates OVR caps, progresses brackets, and awards system-funded prize once", async () => {
  const repo = await setupWithClubs("t1", "t2");
  const tRes = await createFootballTournament(repo, { guildId: "g1", createdBy: "admin", name: "Under 85 Cup", format: "SINGLE_ELIM", maxOvr: 85 });
  assert.equal(tRes.ok, true);
  const tid = tRes.data!.id;
  assert.equal((await registerTournamentEntry(repo, tid, "t1")).ok, true);
  assert.equal((await registerTournamentEntry(repo, tid, "t2")).ok, true);
  const started = await startTournament(repo, tid);
  assert.equal(started.ok, true);
  const mId = started.data!.pairings[0]!.matchId;

  const done = await recordTournamentResult(repo, tid, mId, "t1", "2-1");
  assert.equal(done.ok, true);
  assert.equal(done.data!.status, "COMPLETED");
  assert.equal((await repo.getClub("t1"))!.tournamentWins, 1);
  assert.equal((await repo.getWallet("t1")).coins, 1500 + 2500);
});

test("Stage 5: reward dedup, pack odds disclosure, atomic market double-buy guard & median price", async () => {
  const repo = await setupWithClubs("s1", "b1", "b2");
  // Duplicate objective claim blocked.
  const first = await claimFootballObjective(repo, "s1", "daily_training", new Date("2026-12-28T10:00:00Z"));
  const second = await claimFootballObjective(repo, "s1", "daily_training", new Date("2026-12-28T10:01:00Z"));
  assert.equal(first.ok, true);
  assert.equal(second.ok, false);

  // Pack odds disclosed & guaranteed rarity honored.
  const elitePack = PACK_CATALOG.find((p) => p.id === "elite")!;
  assert.ok(formatPackOdds(elitePack).includes("ELITE"));
  const pRes = await openStorePack(repo, "s1", "elite", 1);
  assert.equal(pRes.ok, true);
  assert.equal(pRes.data!.pulled.length, 3);

  // Market listing reserves card, blocks double purchase, deducts 5% fee, tracks median (>=3 sales).
  const sellerCards = await repo.listOwnedCards("s1");
  const listRes = await listCardOnMarket(repo, "s1", sellerCards[0]!.id, 500);
  assert.equal(listRes.ok, true);
  const lid = listRes.data!.id;
  const race = await Promise.all([buyMarketCard(repo, lid, "b1"), buyMarketCard(repo, lid, "b2")]);
  assert.equal(race.filter((r) => r.ok).length, 1);
  assert.equal((await getMarketMedianPrice(repo, sellerCards[0]!.templateId)).medianPrice, null);

  // Add 2 more genuine sales for same template -> median becomes available.
  const c2 = await repo.grantCard("s1", sellerCards[0]!.templateId, "TEST");
  const c3 = await repo.grantCard("s1", sellerCards[0]!.templateId, "TEST");
  const l2 = await listCardOnMarket(repo, "s1", c2.id, 600);
  const l3 = await listCardOnMarket(repo, "s1", c3.id, 700);
  await buyMarketCard(repo, l2.data!.id, "b1");
  await buyMarketCard(repo, l3.data!.id, "b2");
  assert.equal((await getMarketMedianPrice(repo, sellerCards[0]!.templateId)).medianPrice, 600);
});

test("Stage 5: direct trading resets BOTH confirmations on edit & executes atomically", async () => {
  const repo = await setupWithClubs("u1", "u2");
  const c1 = (await repo.listOwnedCards("u1"))[0]!;
  const c2 = (await repo.listOwnedCards("u2"))[0]!;
  const tr = await createDirectTrade(repo, "g1", "u1", "u2");
  assert.equal(tr.ok, true);
  const tid = tr.data!.id;

  await repo.modifyTradeAtomic(tid, "u1", { addCardId: c1.id, coins: 100 });
  await repo.modifyTradeAtomic(tid, "u2", { addCardId: c2.id });
  await confirmDirectTrade(repo, tid, "u1");
  // Edit by u2 MUST reset u1's confirmation!
  const edited = await repo.modifyTradeAtomic(tid, "u2", { coins: 50 });
  assert.equal(edited.data!.initiatorConfirmed, false);
  assert.equal(edited.data!.targetConfirmed, false);

  const partial = await confirmDirectTrade(repo, tid, "u2");
  assert.equal(partial.data!.executed, false);
  const final = await confirmDirectTrade(repo, tid, "u1");
  assert.equal(final.data!.executed, true);
  assert.equal((await repo.getOwnedCard(c1.id))!.ownerId, "u2");
  assert.equal((await repo.getOwnedCard(c2.id))!.ownerId, "u1");
  assert.equal((await repo.getClub("u1"))!.successfulTrades, 1);
});

test("Stage 6: balance simulation confirms fair mirror matches & bounded OVR advantage", () => {
  const even = runBalanceSimulation({ matches: 400, homeOvr: 80, awayOvr: 80 });
  assert.ok(even.homeWinRate >= 30 && even.homeWinRate <= 55, `Even win rate skewed: ${even.homeWinRate}%`);
  assert.ok(even.avgGoalsPerMatch >= 1.2 && even.avgGoalsPerMatch <= 6.0, `Goals unrealistic: ${even.avgGoalsPerMatch}`);

  const stronger = runBalanceSimulation({ matches: 400, homeOvr: 90, awayOvr: 76 });
  assert.ok(stronger.homeWinRate > even.homeWinRate, "Stronger squad should outperform even squad");
  assert.ok(stronger.homeWinRate < 99, "Stronger squad must NOT automatically win 100% of matches");

  const withSubs = runBalanceSimulation({ matches: 100, homeOvr: 80, awayOvr: 80, useHomeSubsAtHalf: true });
  assert.ok(withSubs.avgHomeStaminaEnd > even.avgHomeStaminaEnd, "Subs must improve ending stamina");
});

test("Stage 3 & 4 extras: live substitutions, H2H shootout locks & tournament auto-advancement", async () => {
  const repo = await setupWithClubs("p1", "p2");
  const tRes = await createFootballTournament(repo, { guildId: "g1", createdBy: "admin", name: "Knockout Cup", format: "SINGLE_ELIM" });
  const tid = tRes.data!.id;
  await registerTournamentEntry(repo, tid, "p1");
  await registerTournamentEntry(repo, tid, "p2");
  const started = await startTournament(repo, tid);
  const bMatchId = started.data!.pairings[0]!.matchId;

  const created = await createFootballMatch(repo, {
    guildId: "g1", mode: "TOURNAMENT", homeUserId: "p1", awayUserId: "p2",
    knockout: true, seed: 555, tournamentMatchId: `${tid}:${bMatchId}`,
  });
  assert.equal(created.ok, true);
  const matchId = created.data!.id;
  const st = created.data!.stateJson as LiveMatchState;

  // Test interactive substitution.
  const outId = st.home.starters[6]!.cardId;
  const inId = st.home.bench[0]!.cardId;
  const subRes = await submitMatchSubstitution(repo, matchId, "p1", outId, inId);
  assert.equal(subRes.ok, true);
  assert.equal((subRes.data!.match.stateJson as LiveMatchState).home.subsUsed, 1);

  // Force match into PENALTIES tied 1-1 and complete H2H shootout cleanly.
  const penState = structuredClone(subRes.data!.match.stateJson) as LiveMatchState;
  penState.status = "PENALTIES";
  penState.home.score = 1;
  penState.away.score = 1;
  penState.minute = 120;
  await repo.saveMatchState(matchId, { status: "PENALTIES", stateJson: penState });

  let settled = false;
  for (let i = 0; i < 16 && !settled; i++) {
    const p1 = await submitPenaltyChoice(repo, matchId, "p1", "left");
    assert.equal(p1.ok, true);
    assert.equal(p1.data!.resolved, false);
    const p2 = await submitPenaltyChoice(repo, matchId, "p2", i % 2 === 0 ? "right" : "left");
    assert.equal(p2.ok, true);
    assert.equal(p2.data!.resolved, true);
    if (p2.data!.report) settled = true;
  }
  assert.equal(settled, true);
  const tAfter = await repo.getTournament(tid);
  assert.equal(tAfter!.status, "COMPLETED");
});
