import assert from "node:assert/strict";
import test from "node:test";
import { getTemplateCatalog } from "../src/modules/football/universe/catalog-data.js";
import { claimDexMilestones, getFootballDex, getOwnedCardViews, startFootballClub } from "../src/modules/football/universe/club-service.js";
import { MemoryFootballRepository } from "../src/modules/football/universe/memory-repository.js";
import {
  applyAttributeTraining,
  performBreakthroughTraining,
  performGuaranteedRankUp,
  previewAttributeTraining,
  previewRankUp,
} from "../src/modules/football/universe/progression-service.js";
import { attemptClaimSpawn, createSpawnInChannel, resetGuessRateLimits } from "../src/modules/football/universe/spawn-service.js";
import {
  autoBuildSquadSlots,
  evaluateSquadPreset,
  FORMATION_NAMES,
  getActiveSquadEvaluation,
  updateActiveSquad,
  validateSquadAssignments,
} from "../src/modules/football/universe/squad-service.js";
import { buildModuleRegistry } from "../src/registry.js";
import { renderUniverseCardPng } from "../src/modules/football/universe/renderer.js";

function discordCommandCharLen(obj: { name?: string; description?: string; value?: unknown; options?: unknown[]; choices?: Array<{ name?: string; value?: unknown }> }): number {
  let total = (obj.name?.length ?? 0) + (obj.description?.length ?? 0) + (obj.value !== undefined ? String(obj.value).length : 0);
  for (const o of (obj.options ?? []) as typeof obj[]) total += discordCommandCharLen(o);
  for (const ch of obj.choices ?? []) total += (ch.name?.length ?? 0) + (ch.value !== undefined ? String(ch.value).length : 0);
  return total;
}

async function setupRepo() {
  const repo = new MemoryFootballRepository();
  await repo.ensureTemplatesSeeded(getTemplateCatalog());
  return repo;
}

test("all registered slash commands satisfy Discord API limits (<=4000 chars, <=25 options)", () => {
  const cmds = buildModuleRegistry().getCommandJSON();
  assert.ok(cmds.length <= 100, `Too many top-level commands: ${cmds.length}`);
  for (const cmd of cmds) {
    const len = discordCommandCharLen(cmd);
    assert.ok(len <= 4000, `/${cmd.name} exceeds Discord 4000-char limit (${len})`);
    assert.ok((cmd.options?.length ?? 0) <= 25, `/${cmd.name} exceeds 25 options`);
  }
  assert.equal(FORMATION_NAMES.length, 8);
});

test("Stage 1: starter club creation produces balanced non-identical 11+5 squads & wallet", async () => {
  const repo = await setupRepo();
  const a = await startFootballClub(repo, "u1", "Alpha", { seed: "seed-a" });
  const b = await startFootballClub(repo, "u2", "Beta", { seed: "seed-b" });
  assert.equal(a.ok, true);
  assert.equal(b.ok, true);
  assert.equal(a.data?.starterCount, 16);
  const cardsA = (await repo.listOwnedCards("u1")).map((c) => c.templateId).sort();
  const cardsB = (await repo.listOwnedCards("u2")).map((c) => c.templateId).sort();
  assert.notDeepEqual(cardsA, cardsB);

  const dup = await startFootballClub(repo, "u1", "Alpha2");
  assert.equal(dup.ok, false);
  const wallet = await repo.getWallet("u1");
  assert.equal(wallet.coins, 1500);
});

test("Stage 1: concurrent spawn claims resolve atomically to exactly one winner", async () => {
  resetGuessRateLimits();
  const repo = await setupRepo();
  for (let i = 1; i <= 5; i++) await startFootballClub(repo, `p${i}`, `Player${i}`, { seed: `s${i}` });
  const { template } = await createSpawnInChannel(repo, "g1", "ch1", "LEGEND");

  const results = await Promise.all(
    [1, 2, 3, 4, 5].map((i) =>
      attemptClaimSpawn(repo, "ch1", `p${i}`, template.name, { bypassRateLimit: true }),
    ),
  );
  const winners = results.filter((r) => r.ok);
  assert.equal(winners.length, 1);

  // Check rate-limit blocks rapid repeated guessing.
  const { template: t2 } = await createSpawnInChannel(repo, "g1", "ch2", "STANDARD");
  const g1 = await attemptClaimSpawn(repo, "ch2", "p1", "WrongName", { now: 1000 });
  const g2 = await attemptClaimSpawn(repo, "ch2", "p1", t2.name, { now: 2000 });
  assert.equal(g1.ok, false);
  assert.equal(g2.ok, false);
  assert.ok((g2.error ?? "").includes("Slow down"));
});

test("Stage 1: Dex discovery persists after selling/removing card & deduplicates milestone rewards", async () => {
  const repo = await setupRepo();
  await startFootballClub(repo, "u1", "Collector", { seed: "dex-1" });
  const before = await getFootballDex(repo, "u1");
  assert.equal(before.discoveredCount, 16);
  const firstCard = (await repo.listOwnedCards("u1"))[0]!;
  await repo.deleteOwnedCard(firstCard.id);
  const after = await getFootballDex(repo, "u1");
  assert.equal(after.discoveredCount, 16, "Discovery must persist after card leaves inventory");
  assert.equal(after.totalInstances, 15);

  const c1 = await claimDexMilestones(repo, "u1");
  const c2 = await claimDexMilestones(repo, "u1");
  assert.deepEqual(c1, ["dex_10"]);
  assert.deepEqual(c2, []);
});

test("Stage 2: squad validation, bench isolation from XI OVR, chemistry bounds, and formation switch", async () => {
  const repo = await setupRepo();
  await startFootballClub(repo, "u1", "Boss", { seed: "sq-1" });
  const ev = await getActiveSquadEvaluation(repo, "u1");
  assert.equal(ev.ok, true);
  assert.equal(ev.data!.isMatchReady, true);
  assert.equal(ev.data!.bench.length, 5);
  assert.ok(ev.data!.chemistry.total >= 0 && ev.data!.chemistry.total <= 100);

  // Reject duplicate card instance across two slots.
  const views = await getOwnedCardViews(repo, "u1");
  const badSlots = [
    { slotIndex: 0, slotLabel: "GK", roleGroup: "GK" as const, ownedCardId: views[0]!.id },
    { slotIndex: 1, slotLabel: "LB", roleGroup: "DEF" as const, ownedCardId: views[0]!.id },
  ];
  assert.equal(validateSquadAssignments(badSlots, views).ok, false);

  // Stacking high-rated icon on the bench must NOT inflate starting XI OVR.
  const xiBefore = ev.data!.startingXiOvr;
  const benchBefore = ev.data!.benchOvr;
  const legendCard = await repo.grantCard("u1", "2026_utoty_harry_kane", "TEST"); // 95 OVR UTOTY Harry Kane
  const updatedViews = await getOwnedCardViews(repo, "u1");
  const preset = {
    ...ev.data!.preset,
    slots: ev.data!.preset.slots.map((s) => (s.slotIndex === 11 ? { ...s, ownedCardId: legendCard.id } : s)),
  };
  const evalWithBenchIcon = evaluateSquadPreset(preset, updatedViews);
  assert.equal(evalWithBenchIcon.startingXiOvr, xiBefore);
  assert.ok(evalWithBenchIcon.benchOvr > benchBefore);

  // Formation switch + optimize.
  const slots4231 = autoBuildSquadSlots(updatedViews, "4-2-3-1", "TACTICAL_FIT");
  const switched = await updateActiveSquad(repo, "u1", { formation: "4-2-3-1", slots: slots4231 });
  assert.equal(switched.ok, true);
  assert.equal(switched.data!.preset.formation, "4-2-3-1");

  // Card renderer produces valid PNG buffer (or null safely).
  const png = renderUniverseCardPng(updatedViews[0]!.template, updatedViews[0]);
  assert.ok(png === null || png.length > 500);
});

test("Stage 2: rank-up guaranteed + duplicate discount + non-destructive Breakthrough pity + attribute training", async () => {
  const repo = await setupRepo();
  await startFootballClub(repo, "u1", "Coach", { seed: "tr-1" });
  await repo.applyWalletDelta("u1", { COINS: 10000, RANK_TOKENS: 200, TRAINING_XP: 2000 }, "TEST_FUND");
  const views = await getOwnedCardViews(repo, "u1");
  const target = views.find((c) => c.template.primaryPos !== "GK")!;
  const dup = await repo.grantCard("u1", target.templateId, "TEST_DUP");

  const prev = await previewRankUp(repo, "u1", target.id);
  assert.equal(prev.ok, true);
  assert.equal(prev.data!.duplicateDiscountAvailable, 1);

  const up = await performGuaranteedRankUp(repo, "u1", target.id, dup.id);
  assert.equal(up.ok, true);
  assert.equal(up.data!.card.rank, 1);
  assert.equal(up.data!.usedDuplicate, true);
  assert.equal(await repo.getOwnedCard(dup.id), null, "Duplicate should be consumed");

  // Breakthrough: force failure (rng=0.99) — card MUST survive & pity triggers guarantee at threshold!
  const card2 = views.find((c) => c.id !== target.id)!;
  const fail1 = await performBreakthroughTraining(repo, "u1", card2.id, () => 0.99);
  assert.equal(fail1.ok, true);
  assert.equal(fail1.data!.succeeded, false);
  assert.ok(await repo.getOwnedCard(card2.id), "Card must NEVER be destroyed on failure");
  assert.equal(fail1.data!.pityCurrent, 1);

  const guaranteed = await performBreakthroughTraining(repo, "u1", card2.id, () => 0.99);
  assert.equal(guaranteed.ok, true);
  assert.equal(guaranteed.data!.succeeded, true);
  assert.equal(guaranteed.data!.guaranteedByPity, true);

  // Attribute training preview + apply respects caps.
  const tPrev = await previewAttributeTraining(repo, "u1", target.id, "PACE");
  assert.equal(tPrev.ok, true);
  assert.ok((tPrev.data!.after.pac ?? 0) > (tPrev.data!.before.pac ?? 0));
  const tApply = await applyAttributeTraining(repo, "u1", target.id, "PACE");
  assert.equal(tApply.ok, true);
  assert.equal(tApply.data!.card.trainingLevel, 1);
});
