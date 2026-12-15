import assert from "node:assert/strict";
import test from "node:test";
import { buildModuleRegistry } from "../src/registry.js";

test("buildModuleRegistry registers Turtle Dex, football modes, and core/admin without moderation", () => {
  const registry = buildModuleRegistry();
  const moduleIds = registry.getModules().map((m) => m.id);
  assert.deepEqual(moduleIds, ["core", "turtledex", "football", "tactics", "proclubs", "admin"]);

  const dexMod = registry.getModules().find((m) => m.id === "turtledex")!;
  assert.equal(dexMod.name, "🐢 Turtle Dex");
  const dexCmds = new Set(dexMod.commands.map((c) => c.name));
  for (const dexExpected of ["daily", "weekly", "shop", "buy", "balance", "quicksell", "tasks", "inventory", "completion", "cards", "player", "trade"]) {
    assert.ok(dexCmds.has(dexExpected), `Missing Turtle Dex command: ${dexExpected}`);
  }

  const json = registry.getCommandJSON();
  const names = new Set(json.map((c) => c.name));
  for (const expected of [
    "tutorial",
    "help",
    "ping",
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

  for (const removed of ["kick", "ban", "unban", "timeout", "untimeout", "nick", "purge", "warn", "warnings", "clearwarns", "modlog"]) {
    assert.equal(names.has(removed), false, `Expected removed moderation command: ${removed}`);
  }
});
