import assert from "node:assert/strict";
import test from "node:test";
import { buildModuleRegistry } from "../src/registry.js";

test("buildModuleRegistry registers football modes and core/admin without moderation", () => {
  const registry = buildModuleRegistry();
  const moduleIds = registry.getModules().map((m) => m.id);
  assert.deepEqual(moduleIds, ["core", "football", "tactics", "proclubs", "admin"]);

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
