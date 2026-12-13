import assert from "node:assert/strict";
import test from "node:test";
import {
  maskPlayerName,
  renderFormationPitchPng,
  renderPackGif,
  renderSpawnGif,
  renderTacticsPitchPng,
  type CardPlayerInput,
} from "../src/index.js";

const SAMPLE_PLAYER: CardPlayerInput = {
  name: "Kylian Mbappé",
  shortName: "Mbappé",
  rarity: "SPECIAL",
  position: "FWD",
  exactPos: "ST",
  club: "Real Madrid",
  nation: "France",
  overall: 92,
  pac: 97,
  sho: 90,
  pas: 81,
  dri: 93,
  def: 38,
  phy: 78,
};

test("maskPlayerName masks letters while keeping initial clues", () => {
  assert.equal(maskPlayerName("Kylian Mbappé"), "K_____ M_____");
  assert.equal(maskPlayerName("Rodri"), "R____");
});

test("renderSpawnGif produces a valid animated GIF buffer", () => {
  const buf = renderSpawnGif(SAMPLE_PLAYER);
  assert.ok(buf.length > 5000);
  assert.equal(buf.subarray(0, 6).toString("ascii"), "GIF89a");
});

test("renderPackGif produces a valid animated GIF buffer", () => {
  const buf = renderPackGif("Daily Pack", "Pavitr", [SAMPLE_PLAYER]);
  assert.ok(buf.length > 5000);
  assert.equal(buf.subarray(0, 6).toString("ascii"), "GIF89a");
});

test("renderTacticsPitchPng produces a valid PNG broadcast image", () => {
  const png = renderTacticsPitchPng({
    homeClub: "Real Madrid",
    awayClub: "Shell AI",
    homeScore: 2,
    awayScore: 1,
    minute: 67,
    phase: "ATTACK_BOX",
    possession: "HOME",
    homeXG: 1.45,
    awayXG: 0.72,
    homePossession: 56,
    homeStamina: 82,
    awayStamina: 79,
    homeMomentum: 2,
    awayMomentum: 1,
    attackerLabel: "Mbappé (92 ST)",
    attackerTrait: "Quick Step+",
    defenderLabel: "Courtois (90 GK)",
    defenderTrait: "Footwork+",
    bannerText: "PENALTY BOX SHOWDOWN • PICK SHOT TYPE",
  });
  assert.ok(png.length > 8000);
  assert.deepEqual(png.subarray(0, 4), Buffer.from([0x89, 0x50, 0x4e, 0x47]));
});

test("renderFormationPitchPng renders an FC Mobile vertical formation pitch PNG", () => {
  const png = renderFormationPitchPng({
    teamName: "Manchester FC",
    formation: "4-2-3-1",
    mentality: "Attacking",
    teamOverall: 88,
    familiarityPct: 95,
    slots: [
      { slotIndex: 0, label: "GK", role: "GK", xPct: 50, yPct: 90, player: { shortName: "Courtois", overall: 90, exactPos: "GK", position: "GK", rarity: "SPECIAL" } },
      { slotIndex: 10, label: "ST", role: "FWD", xPct: 50, yPct: 14, player: { shortName: "Mbappé", overall: 92, exactPos: "ST", position: "FWD", rarity: "SPECIAL" } },
    ],
  });
  assert.ok(png.length > 10000);
  assert.deepEqual(png.subarray(0, 4), Buffer.from([0x89, 0x50, 0x4e, 0x47]));
});
