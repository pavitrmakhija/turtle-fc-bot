import assert from "node:assert/strict";
import test from "node:test";
import {
  MAX_UPGRADE_LEVEL,
  getEffectiveOvr,
  getUpgradeCost,
} from "../src/modules/football/cards/fd-helpers.js";
import { cardsCommand } from "../src/modules/football/cards/index.js";

test("cards helpers calculate training cost and effective OVR cleanly", () => {
  assert.equal(MAX_UPGRADE_LEVEL, 5);
  assert.equal(getUpgradeCost(1), 250);
  assert.equal(getUpgradeCost(5), 1250);
  assert.equal(getEffectiveOvr({ upgradeLevel: 3, player: { overall: 90 } }), 93);
});

test("cardsCommand registers 14 card subcommands without list", () => {
  const json = cardsCommand.toJSON();
  assert.equal(json.name, "cards");
  const subs = (json.options ?? []).map((o) => o.name);
  assert.equal(subs.includes("list"), false);
  for (const expected of [
    "compare",
    "completion",
    "give",
    "info",
    "last",
    "rankings",
    "upgrade",
    "transfer",
    "duplicate",
    "collection",
    "cooldowns",
    "count",
    "drop",
    "favorite",
  ]) {
    assert.ok(subs.includes(expected), `Missing /cards subcommand: ${expected}`);
  }
});
