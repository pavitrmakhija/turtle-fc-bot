import assert from "node:assert/strict";
import test from "node:test";
import { buildModuleRegistry } from "../src/registry.js";
import { renderTfcTutorialView, tfcCommand } from "../src/modules/core/tutorial.js";
import { MOD_ALIAS_TABLE, parseModPrefixInvocation } from "../src/modules/moderation/aliases.js";
import { buildModActionEmbed, MOD_ACTION_GIFS } from "../src/modules/moderation/helpers.js";
import {
  formatDuration,
  MAX_TEMPBAN_SECONDS,
  parseDurationSeconds,
} from "../src/modules/moderation/helpers.js";

test("buildModuleRegistry exposes core, moderation, music, economy, minigames, and football while keeping legacy modes hidden", () => {
  const registry = buildModuleRegistry();
  const moduleIds = registry.getModules().map((m) => m.id);
  assert.deepEqual(moduleIds, ["core", "moderation", "music", "economy", "minigames", "football"]);

  const modMod = registry.getModules().find((m) => m.id === "moderation")!;
  assert.equal(modMod.name, "🛡️ Moderation");

  const econMod = registry.getModules().find((m) => m.id === "economy")!;
  assert.equal(econMod.name, "🪙 Economy (TUC)");

  const fbMod = registry.getModules().find((m) => m.id === "football")!;
  assert.equal(fbMod.name, "⚽ Football Club Universe");

  const names = new Set(registry.getCommandJSON().map((c) => c.name));
  assert.ok(names.has("tfc"));
  assert.ok(names.has("help"));
  assert.ok(names.has("ping"));
  assert.ok(names.has("fc"));
  assert.ok(names.has("fcsquad"));
  assert.ok(names.has("fcmatch"));
  assert.ok(names.has("fcshop"));
  assert.ok(names.has("fcadmin"));
  assert.ok(!names.has("football"));
  assert.ok(!names.has("music"));

  for (const modCmd of [
    "kick", "ban", "softban", "tempban", "unban", "timeout", "untimeout", "nick", "role",
    "warn", "warnings", "delwarn", "clearwarns", "purge", "slowmode", "lock", "unlock",
    "case", "modlogs", "reason", "modlog",
  ]) {
    assert.ok(names.has(modCmd), `Missing moderation command: ${modCmd}`);
  }

  for (const econCmd of [
    "balance", "daily", "give", "cookie", "pray", "curse", "checklist", "lb",
    "coinflip", "bj", "slots", "lottery", "highlow", "mines",
  ]) {
    assert.ok(names.has(econCmd), `Missing economy command: ${econCmd}`);
  }

  for (const gameCmd of ["games", "play", "vote", "event", "stopgame"]) {
    assert.ok(names.has(gameCmd), `Missing minigame command: ${gameCmd}`);
  }

  for (const hidden of ["weekly", "cards", "duel", "tactics", "proclub", "admin"]) {
    assert.equal(names.has(hidden), false, `Expected hidden command to not be exposed: ${hidden}`);
  }
});

test("/tfc tutorial renders 5-section overview and clickable Moderation command guide", () => {
  const json = tfcCommand.toJSON();
  assert.equal(json.name, "tfc");
  assert.deepEqual((json.options ?? []).map((o) => o.name), ["tutorial"]);

  const overview = renderTfcTutorialView("u1", "overview");
  const desc = overview.embed.data.description ?? "";
  assert.ok(desc.includes("Moderation"));
  assert.ok(desc.includes("Music"));
  assert.ok(desc.includes("Economy"));
  assert.ok(desc.includes("Football"));
  assert.ok(desc.includes("Mini-Games"));
  assert.ok(!desc.includes("Select a category below"));
  assert.ok(desc.includes("<a:tfc_turtle:"));
  assert.ok(desc.includes("<a:tuc_coin:"));

  const modPage0 = renderTfcTutorialView("u1", "mod", 0);
  const modPage1 = renderTfcTutorialView("u1", "mod", 1);
  const modPage2 = renderTfcTutorialView("u1", "mod", 2);
  assert.ok((modPage0.embed.data.description ?? "").includes("-m vanish"));
  assert.ok((modPage1.embed.data.description ?? "").includes("-m strike"));
  assert.ok((modPage2.embed.data.description ?? "").includes("-m shred"));

  // Every tutorial view must have strictly unique component custom_ids (Discord rejects duplicates).
  for (const [key, page] of [
    ["overview", undefined],
    ["mod", 0],
    ["mod", 1],
    ["mod", 2],
    ["econ", 0],
    ["econ", 1],

    ["ftbl", undefined],
    ["others", undefined],
  ] as const) {
    const v = renderTfcTutorialView("u1", key, page);
    const ids = v.components.flatMap((row) =>
      row.toJSON().components.map((c) => ("custom_id" in c ? c.custom_id : "")),
    );
    assert.equal(new Set(ids).size, ids.length, `Duplicate custom_id in ${key}:${page ?? ""}`);
  }

  const econ0 = renderTfcTutorialView("u1", "econ", 0);
  const econ1 = renderTfcTutorialView("u1", "econ", 1);
  assert.ok((econ0.embed.data.description ?? "").includes("/balance"));
  assert.ok((econ0.embed.data.description ?? "").includes("t bal"));
  assert.ok((econ0.embed.data.description ?? "").includes("`tuc`"));
  assert.ok((econ1.embed.data.description ?? "").includes("/bj"));

  // All 21 themed aliases parse cleanly with -m or @Bot mention, while slash commands stay OG-only.
  assert.equal(MOD_ALIAS_TABLE.length, 21);
  const registry = buildModuleRegistry();
  const slashMod = registry.getCommandJSON().filter((c) =>
    MOD_ALIAS_TABLE.some((m) => m.og === c.name),
  );
  assert.equal(slashMod.length, 21);
  assert.ok(slashMod.every((c) => c.description.includes("Alias:")));
  assert.equal(parseModPrefixInvocation("-m execute <@123> spam", "999")?.meta.og, "ban");
  assert.equal(parseModPrefixInvocation("<@999> vanish <@123>", "999")?.meta.og, "kick");
  assert.equal(parseModPrefixInvocation("<@!999> -m jail <@123> 10m", "999")?.meta.og, "timeout");
  assert.equal(parseModPrefixInvocation("-m shred 20", "999")?.meta.og, "purge");
  assert.equal(parseModPrefixInvocation("-m unknown @u", "999"), null);
});

test("moderation duration parser parses seconds, minutes, hours, days, and weeks safely", () => {
  assert.equal(parseDurationSeconds("30s"), 30);
  assert.equal(parseDurationSeconds("10m"), 600);
  assert.equal(parseDurationSeconds("2h"), 7200);
  assert.equal(parseDurationSeconds("1d"), 86400);
  assert.equal(parseDurationSeconds("2w"), 1209600);
  assert.equal(parseDurationSeconds("99d"), 28 * 86400);
  assert.equal(parseDurationSeconds("90d", MAX_TEMPBAN_SECONDS), 90 * 86400);
  assert.equal(parseDurationSeconds("bad"), null);
  assert.equal(formatDuration(86400), "1d");
  assert.equal(formatDuration(1209600), "2w");
  assert.equal(formatDuration(600), "10m");

  assert.equal(Object.keys(MOD_ACTION_GIFS).length, 9);
  for (const url of Object.values(MOD_ACTION_GIFS)) {
    assert.ok(url.startsWith("https://") && url.endsWith(".gif"), `Invalid GIF URL: ${url}`);
  }
  const vanishEmbed = buildModActionEmbed(12, "Vanished", "<@123> has been vanished!", "spam", MOD_ACTION_GIFS.kick);
  assert.equal(vanishEmbed.data.image?.url, MOD_ACTION_GIFS.kick);
  assert.ok((vanishEmbed.data.description ?? "").includes("<@123> has been vanished!"));
});

