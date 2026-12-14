import assert from "node:assert/strict";
import test from "node:test";
import {
  buildPlayerUpdatePayload,
  clampStat,
  normalizeStringList,
} from "../src/server/api.js";
import {
  createSessionToken,
  getAdminSecret,
  verifyAdminSecret,
  verifySessionToken,
} from "../src/server/auth.js";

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

test("admin auth enforces secret matching and signed session expiration", () => {
  assert.equal(getAdminSecret({ OWNER_ID: "1166864606392766565" }), "1166864606392766565");
  assert.equal(getAdminSecret({ OWNER_ID: "1166", DASHBOARD_PASSWORD: "secret" }), "secret");
  assert.equal(verifyAdminSecret("1166", "1166"), true);
  assert.equal(verifyAdminSecret("wrong", "1166"), false);

  const token = createSessionToken("signing-key", 1000);
  assert.equal(verifySessionToken(token, "signing-key", 2000), true);
  assert.equal(verifySessionToken(token, "other-key", 2000), false);
  assert.equal(verifySessionToken(token, "signing-key", 9999999999), false);
});
