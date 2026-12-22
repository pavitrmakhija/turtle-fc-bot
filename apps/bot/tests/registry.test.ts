import assert from "node:assert/strict";
import test from "node:test";
import { buildModuleRegistry } from "../src/registry.js";
import { formatDuration, parseDurationSeconds } from "../src/modules/moderation/helpers.js";

test("buildModuleRegistry registers Moderation, Turtle Dex, football modes, and core/admin", () => {
  const registry = buildModuleRegistry();
  const moduleIds = registry.getModules().map((m) => m.id);
  assert.deepEqual(moduleIds, ["core", "moderation", "turtledex", "football", "tactics", "proclubs", "admin"]);

  const dexMod = registry.getModules().find((m) => m.id === "turtledex")!;
  assert.equal(dexMod.name, "🐢 Turtle Dex");

  const modMod = registry.getModules().find((m) => m.id === "moderation")!;
  assert.equal(modMod.name, "🛡️ Moderation");
  const modCmds = new Set(modMod.commands.map((c) => c.name));
  for (const modExpected of [
    "kick", "ban", "unban", "timeout", "untimeout", "nick",
    "purge", "warn", "warnings", "clearwarns", "modlog",
    "slowmode", "lock", "unlock",
  ]) {
    assert.ok(modCmds.has(modExpected), `Missing moderation command: ${modExpected}`);
  }

  const json = registry.getCommandJSON();
  const names = new Set(json.map((c) => c.name));
  for (const expected of [
    "tutorial",
    "help",
    "ping",
    "kick",
    "ban",
    "daily",
    "weekly",
    "shop",
    "buy",
    "balance",
    "quicksell",
    "tasks",
    "inventory",
    "completion",
    "cards",
    "player",
    "trade",
    "draft",
    "team",
    "manager",
    "duel",
    "tactics",
    "proclub",
    "admin",
  ]) {
    assert.ok(names.has(expected), `Missing command: ${expected}`);
  }
});

test("moderation duration parser parses seconds, minutes, hours, and days safely", () => {
  assert.equal(parseDurationSeconds("30s"), 30);
  assert.equal(parseDurationSeconds("10m"), 600);
  assert.equal(parseDurationSeconds("2h"), 7200);
  assert.equal(parseDurationSeconds("1d"), 86400);
  assert.equal(parseDurationSeconds("99d"), 28 * 86400);
  assert.equal(parseDurationSeconds("bad"), null);
  assert.equal(formatDuration(86400), "1d");
  assert.equal(formatDuration(600), "10m");
});
