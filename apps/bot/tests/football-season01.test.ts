import assert from "node:assert/strict";
import test from "node:test";
import {
  buildCardBoxEmbed,
  buildDeepOverviewEmbed,
  buildPlayerInspectComponents,
  maskCardDisplayName,
  renderAlignedCardBox,
  visualWidth,
} from "../src/modules/football/universe/card-embeds.js";
import { buildPlayerAutocompleteChoices } from "../src/modules/football/universe/commands/player-inspect-handlers.js";
import { computeEffectiveCard, getTemplateCatalog } from "../src/modules/football/universe/catalog-data.js";
import { startFootballClub, getOwnedCardViews } from "../src/modules/football/universe/club-service.js";
import { MemoryFootballRepository } from "../src/modules/football/universe/memory-repository.js";
import { previewAttributeTraining } from "../src/modules/football/universe/progression-service.js";
import { createSeededRng } from "../src/modules/football/universe/rng.js";
import {
  CATEGORY_OVR_RANGES,
  checkSeason01OvrCalibration,
  EXPECTED_CATEGORY_COUNTS,
  EXPECTED_DISTINCT_FOOTBALLERS,
  EXPECTED_SEASON_01_TOTAL,
  validateSeason01Catalog,
} from "../src/modules/football/universe/season01-catalog.js";
import { getClubBadge, getCountryFlagEmoji } from "../src/modules/football/universe/season01-emojis.js";
import {
  getPlayerSpawnGifUrl,
  SEASON_01_PLAYER_GIFS,
} from "../src/modules/football/universe/season01-gifs.js";
import { rollTemplateForSpawn, runAutoSpawnTick } from "../src/modules/football/universe/spawn-service.js";
import { autoBuildSquadSlots, validateSquadAssignments } from "../src/modules/football/universe/squad-service.js";

test("Season 01 catalog validates 223 templates, 203 footballers, exact counts, OVRs, and null inapplicable stats", () => {
  const summary = validateSeason01Catalog();
  assert.equal(summary.totalCards, EXPECTED_SEASON_01_TOTAL);
  assert.equal(summary.distinctFootballers, EXPECTED_DISTINCT_FOOTBALLERS);
  assert.deepEqual(summary.categoryCounts, EXPECTED_CATEGORY_COUNTS);

  const catalog = getTemplateCatalog();
  const ids = new Set(catalog.map((t) => t.id));
  assert.equal(ids.size, 223);

  for (const t of catalog) {
    const [min, max] = CATEGORY_OVR_RANGES[t.category as keyof typeof CATEGORY_OVR_RANGES];
    assert.ok(t.baseOvr >= min && t.baseOvr <= max, `${t.id} OVR ${t.baseOvr} outside [${min}, ${max}]`);
    if (t.primaryPos === "GK") {
      assert.equal(t.pac, null);
      assert.equal(t.sho, null);
      assert.equal(t.pas, null);
      assert.equal(t.dri, null);
      assert.equal(t.def, null);
      assert.equal(t.phy, null);
      assert.ok(t.gkDiving !== null && t.gkHandling !== null && t.gkDistribution !== null && t.gkReflexes !== null && t.gkPositioning !== null);
    } else {
      assert.ok(t.pac !== null && t.sho !== null && t.pas !== null && t.dri !== null && t.def !== null && t.phy !== null);
      assert.equal(t.gkDiving, null);
      assert.equal(t.gkHandling, null);
      assert.equal(t.gkDistribution, null);
      assert.equal(t.gkReflexes, null);
      assert.equal(t.gkPositioning, null);
    }
  }

  // Spot check exact supplied figures & calibration checker never mutates supplied values.
  const kane = catalog.find((t) => t.id === "2026_utoty_harry_kane")!;
  assert.equal(kane.playerId, "harry_kane");
  assert.equal(kane.baseOvr, 95);
  assert.equal(kane.sho, 99);
  assert.equal(kane.phy, 99);
  const simon = catalog.find((t) => t.id === "2026_utoty_unai_simon")!;
  assert.equal(simon.gkDiving, 90);
  assert.equal(simon.gkHandling, 86);
  assert.equal(simon.gkDistribution, 93);
  assert.equal(simon.gkReflexes, 94);
  assert.equal(simon.gkPositioning, 93);

  const cal = checkSeason01OvrCalibration();
  assert.equal(cal.hasEngineBaseOvrFormula, false);
});

test("Rank 0-5 adds +0..+5 OVR capped at 100 and keeps training separated & position-guarded", async () => {
  const catalog = getTemplateCatalog();
  const kane = catalog.find((t) => t.id === "2026_utoty_harry_kane")!; // 95 OVR
  const base = computeEffectiveCard(kane, { rank: 0, trainedPac: 0, trainedSho: 0, trainedPas: 0, trainedDri: 0, trainedDef: 0, trainedPhy: 0, trainedGk: 0 });
  const r5 = computeEffectiveCard(kane, { rank: 5, trainedPac: 15, trainedSho: 0, trainedPas: 0, trainedDri: 0, trainedDef: 0, trainedPhy: 0, trainedGk: 0 });
  assert.equal(base.effectiveOvr, 95);
  assert.equal(r5.effectiveOvr, 100);
  assert.equal(r5.effectiveStats.gkReflexes, null);

  const yamalToty = catalog.find((t) => t.id === "2026_toty_lamine_yamal")!; // 89 OVR
  const yamalR4 = computeEffectiveCard(yamalToty, { rank: 4, trainedPac: 0, trainedSho: 0, trainedPas: 0, trainedDri: 0, trainedDef: 0, trainedPhy: 0, trainedGk: 0 });
  assert.equal(yamalR4.effectiveOvr, 93);

  const repo = new MemoryFootballRepository();
  await repo.ensureTemplatesSeeded(catalog);
  await startFootballClub(repo, "u1", "Coach", { seed: "gk-guard" });
  const owned = await getOwnedCardViews(repo, "u1");
  const gkCard = owned.find((c) => c.template.primaryPos === "GK")!;
  const outfieldCard = owned.find((c) => c.template.primaryPos !== "GK")!;

  assert.equal((await previewAttributeTraining(repo, "u1", gkCard.id, "PACE")).ok, false);
  assert.equal((await previewAttributeTraining(repo, "u1", gkCard.id, "GOALKEEPING")).ok, true);
  assert.equal((await previewAttributeTraining(repo, "u1", outfieldCard.id, "GOALKEEPING")).ok, false);
});

test("Squad forbids two card versions of the same footballer across starters and subs", async () => {
  const repo = new MemoryFootballRepository();
  await repo.ensureTemplatesSeeded(getTemplateCatalog());
  await startFootballClub(repo, "u1", "Mgr", { seed: "dup-pid" });

  // Grant two different card versions of Kylian Mbappe (TOTY + UTOTY).
  const mbappeToty = await repo.grantCard("u1", "2026_toty_kylian_mbappe", "TEST");
  const mbappeUtoty = await repo.grantCard("u1", "2026_utoty_kylian_mbappe", "TEST");
  const views = await getOwnedCardViews(repo, "u1");

  const built = autoBuildSquadSlots(views, "4-3-3", "OVR");
  const selectedFootballers = built.map((s) => views.find((v) => v.id === s.ownedCardId)!.template.playerId);
  assert.equal(new Set(selectedFootballers).size, 16, "Auto-build must never pick two versions of the same footballer");

  // Manually attempt to put mbappeToty in slot 8 (starter) and mbappeUtoty in slot 14 (bench).
  const conflict = built.map((s) => {
    if (s.slotIndex === 8) return { ...s, ownedCardId: mbappeToty.id };
    if (s.slotIndex === 14) return { ...s, ownedCardId: mbappeUtoty.id };
    return s;
  });
  const res = validateSquadAssignments(conflict, views);
  assert.equal(res.ok, false);
  assert.ok((res.error ?? "").includes("Only one version"));
});

test("Spawns follow 70% Silver / 25% Gold / 5% Icon distribution and auto-spawn triggers every 15 minutes", async () => {
  const catalog = getTemplateCatalog();
  const rng = createSeededRng(202601);
  const counts: Record<string, number> = {};
  const draws = 2000;
  for (let i = 0; i < draws; i++) {
    const t = rollTemplateForSpawn(catalog, "STANDARD", rng);
    counts[t.category] = (counts[t.category] ?? 0) + 1;
  }
  const silverPct = ((counts.SILVER ?? 0) / draws) * 100;
  const goldPct = ((counts.GOLD ?? 0) / draws) * 100;
  const iconPct = ((counts.ICON ?? 0) / draws) * 100;
  assert.ok(silverPct > 65 && silverPct < 75, `Silver %=${silverPct.toFixed(1)}`);
  assert.ok(goldPct > 21 && goldPct < 29, `Gold %=${goldPct.toFixed(1)}`);
  assert.ok(iconPct > 3 && iconPct < 7.5, `Icon %=${iconPct.toFixed(1)}`);
  assert.equal(counts.TOTY ?? 0, 0);
  assert.equal(counts.HONORABLE_MENTION ?? 0, 0);
  assert.equal(counts.UTOTY ?? 0, 0);

  // Scheduled 15-minute auto-spawn tick verification.
  const repo = new MemoryFootballRepository();
  await repo.ensureTemplatesSeeded(catalog);
  await repo.upsertSpawnConfig("g1", {
    autoSpawnChannelId: "auto-ch",
    autoSpawnIntervalMin: 15,
    autoSpawnEnabled: true,
    lastAutoSpawnAt: null,
  });

  const dropped: string[] = [];
  const t0 = new Date("2026-12-29T00:00:00Z");
  await runAutoSpawnTick(repo, async (cfg, _s, tpl) => {
    dropped.push(`${cfg.autoSpawnChannelId}:${tpl.category}`);
  }, t0, rng);
  assert.equal(dropped.length, 1);

  // 10 minutes later -> should NOT spawn yet.
  await runAutoSpawnTick(repo, async (_c, _s, tpl) => {
    dropped.push(tpl.category);
  }, new Date("2026-12-29T00:10:00Z"), rng);
  assert.equal(dropped.length, 1);

  // 15 minutes later -> SHOULD spawn again.
  await runAutoSpawnTick(repo, async (_c, _s, tpl) => {
    dropped.push(tpl.category);
  }, new Date("2026-12-29T00:15:00Z"), rng);
  assert.equal(dropped.length, 2);
});

test("Card box embeds align cleanly for spawns (masked) and inspect (Rank Up / Training / Deep Overview)", async () => {
  const catalog = getTemplateCatalog();
  assert.equal(catalog.filter((t) => t.club === "Global XI" || t.nationality === "International").length, 0);

  const tah = catalog.find((t) => t.id === "2026_silver_jonathan_tah")!;
  assert.equal(tah.club, "Bayern Munich");
  assert.equal(tah.nationality, "Germany");
  assert.equal(maskCardDisplayName(tah.name), "J------- T--");
  assert.equal(maskCardDisplayName("Kenan Yıldız"), "K---- Y-----");

  const spawnEmbed = buildCardBoxEmbed(tah, undefined, { isSpawn: true, ttlSec: 300, footerLabel: "Auto-Spawn (every 15m)" }).toJSON();
  assert.equal(spawnEmbed.title, "⚽ A Footballer Has Appeared!");
  assert.equal(spawnEmbed.footer, undefined);
  assert.equal(spawnEmbed.image?.url, getPlayerSpawnGifUrl("jonathan_tah"));
  assert.ok(!(spawnEmbed.description ?? "").includes("╭"));
  assert.ok((spawnEmbed.description ?? "").includes("J------- T--"));
  assert.ok((spawnEmbed.description ?? "").includes("<:cl_"));
  assert.ok((spawnEmbed.description ?? "").includes("<:fl_"));
  assert.ok(!(spawnEmbed.description ?? "").includes("Bayern Munich"));
  assert.ok(!(spawnEmbed.description ?? "").includes("Germany"));
  assert.ok(!(spawnEmbed.description ?? "").includes("JONATHAN TAH"));

  // Validate all 180 GIFs map to valid Season 01 player_ids and missing GIFs fall back to card box.
  const distinctPlayerIds = new Set(catalog.map((t) => t.playerId!));
  const gifKeys = Object.keys(SEASON_01_PLAYER_GIFS);
  assert.equal(gifKeys.length, 180);
  for (const k of gifKeys) {
    assert.ok(distinctPlayerIds.has(k), `Unknown player_id in GIF map: ${k}`);
    const u = SEASON_01_PLAYER_GIFS[k]!;
    assert.ok(u.startsWith("https://media.tenor.com/") || u.startsWith("https://media.giphy.com/"), `Unexpected host for ${k}: ${u}`);
    assert.ok(!u.includes("AAAAd/") && u.endsWith(".gif"), `Unexpected suffix for ${k}: ${u}`);
  }
  const baresi = catalog.find((t) => t.id === "2026_icon_franco_baresi")!;
  const baresiFallback = buildCardBoxEmbed(baresi, undefined, { isSpawn: true, ttlSec: 300 }).toJSON();
  assert.ok((baresiFallback.description ?? "").includes("╭"));
  assert.ok((baresiFallback.description ?? "").includes("<:cl_"));
  assert.ok((baresiFallback.description ?? "").includes("<:fl_"));
  assert.ok(!(baresiFallback.description ?? "").includes("Icons"));

  // Check every line inside the code block has equal column width (32 = │ + 30 + │).
  for (const tpl of [tah, catalog.find((t) => t.id === "2026_utoty_unai_simon")!]) {
    const rendered = renderAlignedCardBox(tpl);
    const boxLines = rendered.split("```")[1]!.trim().split("\n");
    for (const line of boxLines) {
      assert.equal(visualWidth(line), 32, `Misaligned line in ${tpl.id}: "${line}" (width=${visualWidth(line)})`);
    }
  }

  // Owned inspection shows Rank Up, Training, Deep Overview buttons cleanly gated by tokens/XP.
  const repo = new MemoryFootballRepository();
  await repo.ensureTemplatesSeeded(catalog);
  await startFootballClub(repo, "u1", "Coach", { seed: "inspect-1" });
  const ownedCard = await repo.grantCard("u1", tah.id, "TEST");
  const view = (await getOwnedCardViews(repo, "u1")).find((c) => c.id === ownedCard.id)!;

  const fullWallet = await repo.getWallet("u1"); // 25 rankTokens, 300 trainingXp
  const rowsFull = buildPlayerInspectComponents(tah, view, fullWallet, "card");
  assert.equal(rowsFull[0]!.components.length, 3);

  const emptyWallet = { ...fullWallet, rankTokens: 0, trainingXp: 0 };
  const rowsEmpty = buildPlayerInspectComponents(tah, view, emptyWallet, "card");
  assert.equal(rowsEmpty[0]!.components.length, 1); // Deep Overview only

  // Verify every template club & nationality resolves to a custom Discord PNG emoji (zero text/unicode fallbacks).
  for (const tpl of catalog) {
    assert.ok(getClubBadge(tpl.club).startsWith("<:"), `Missing club emoji for ${tpl.club}`);
    assert.ok(getCountryFlagEmoji(tpl.nationality).startsWith("<:"), `Missing country emoji for ${tpl.nationality}`);
  }

  // Owned Card View (/fc info) uses custom club/flag logos above the box and omits club text/unicode flag inside.
  const inspectCardJson = buildCardBoxEmbed(tah, view).toJSON();
  assert.ok((inspectCardJson.description ?? "").includes(getClubBadge("Bayern Munich")));
  assert.ok((inspectCardJson.description ?? "").includes(getCountryFlagEmoji("Germany")));
  assert.ok(!(inspectCardJson.description ?? "").includes("Bayern Munich"));

  const deepJson = buildDeepOverviewEmbed(tah, view).toJSON();
  assert.ok((deepJson.description ?? "").includes("### ⚪ 67 OVR | CB"));
  assert.ok((deepJson.description ?? "").includes("# JONATHAN TAH"));
  assert.ok((deepJson.description ?? "").includes("<:cl_"));
  assert.ok((deepJson.description ?? "").includes("<:fl_"));
  assert.ok(!(deepJson.description ?? "").includes("Bayern Munich"));
  assert.ok(!(deepJson.description ?? "").includes("Germany"));
  assert.ok((deepJson.description ?? "").includes("PLAYER ATTRIBUTES"));
  assert.ok((deepJson.description ?? "").includes("PLAYER PROFILE"));

  // Autocomplete recommends strictly owned cards (zero catalog fallback), and supports inspecting another manager.
  const emptyChoices = await buildPlayerAutocompleteChoices(repo, "u1", "");
  assert.ok(emptyChoices.length > 0 && emptyChoices.length <= 25);
  assert.ok(!emptyChoices[0]!.name.startsWith("★ Owned"));
  assert.equal(emptyChoices.some((c) => c.value === "2026_utoty_harry_kane"), false);

  const tahChoices = await buildPlayerAutocompleteChoices(repo, "u1", "jonathan tah");
  assert.ok(tahChoices.some((c) => c.value === ownedCard.id));
  assert.equal(tahChoices.some((c) => c.value === tah.id), false);
});
