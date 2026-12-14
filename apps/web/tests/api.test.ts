import assert from "node:assert/strict";
import test from "node:test";
import {
  buildPlayerUpdatePayload,
  clampStat,
  normalizeStringList,
} from "../src/server/api.js";

test("clampStat clamps stats cleanly into [1, 99]", () => {
  assert.equal(clampStat(120), 99);
  assert.equal(clampStat(-5), 1);
  assert.equal(clampStat(88.6), 89);
  assert.equal(clampStat("abc"), undefined);
});

test("normalizeStringList parses comma strings and arrays", () => {
  assert.deepEqual(normalizeStringList("LW, RW , "), ["LW", "RW"]);
  assert.deepEqual(normalizeStringList([" ST ", "CF"]), ["ST", "CF"]);
  assert.equal(normalizeStringList(42), undefined);
});

test("buildPlayerUpdatePayload validates position and clamps attributes", () => {
  const payload = buildPlayerUpdatePayload({
    name: "  Kylian Mbappe ",
    position: "FWD",
    overall: 105,
    pac: 97,
    altPositions: "LW, CF",
  });
  assert.equal(payload.name, "Kylian Mbappe");
  assert.equal(payload.position, "FWD");
  assert.equal(payload.overall, 99);
  assert.equal(payload.pac, 97);
  assert.deepEqual(payload.altPositions, ["LW", "CF"]);
});
