import assert from "node:assert/strict";
import test from "node:test";
import { SEED_MANAGERS, SEED_PLAYERS } from "@turtle/database";
import { computeCompletionStats } from "../src/modules/football/completion.js";
import {
  WEEKLY_GUARANTEE_WEIGHTS,
  doesGuessMatchPlayer,
  isPlayerEligibleForSlot,
  rollRarity,
  selectBestEleven,
  type OwnedCardWithPlayer,
} from "../src/modules/football/catalog.js";

test("doesGuessMatchPlayer handles accents, aliases, and surnames", () => {
  const mbappe = SEED_PLAYERS.find((p) => p.name === "Kylian Mbappé")!;
  const ronaldo = SEED_PLAYERS.find((p) => p.name === "Cristiano Ronaldo")!;

  assert.equal(doesGuessMatchPlayer("Mbappe", mbappe), true);
  assert.equal(doesGuessMatchPlayer("Kylian Mbappé", mbappe), true);
  assert.equal(doesGuessMatchPlayer("CR7", ronaldo), true);
  assert.equal(doesGuessMatchPlayer("Messi", mbappe), false);
  assert.equal(doesGuessMatchPlayer("a", mbappe), false);
});

test("catalog includes 100 Icons, 100 Heroes, 15 players per top 15 club, and 30 Managers", () => {
  assert.equal(SEED_PLAYERS.length, 427);
  assert.equal(SEED_PLAYERS.filter((p) => p.rarity === "ICON").length, 100);
  assert.equal(SEED_PLAYERS.filter((p) => p.rarity === "HERO").length, 100);
  assert.equal(SEED_MANAGERS.length, 30);
  assert.ok(SEED_PLAYERS.filter((p) => Boolean(p.cardImageUrl)).length >= 400);
});

test("isPlayerEligibleForSlot enforces strict altPositions (e.g. Cech GK only, Mbappe ST/LW)", () => {
  const cech = SEED_PLAYERS.find((p) => p.name === "Petr Čech")!;
  const mbappe = SEED_PLAYERS.find((p) => p.name === "Kylian Mbappé")!;
  const valverde = SEED_PLAYERS.find((p) => p.name === "Federico Valverde")!;

  assert.equal(isPlayerEligibleForSlot(cech, "GK"), true);
  assert.equal(isPlayerEligibleForSlot(cech, "ST"), false);
  assert.equal(isPlayerEligibleForSlot(cech, "LCB"), false);

  assert.equal(isPlayerEligibleForSlot(mbappe, "ST"), true);
  assert.equal(isPlayerEligibleForSlot(mbappe, "LW"), true);
  assert.equal(isPlayerEligibleForSlot(mbappe, "GK"), false);
  assert.equal(isPlayerEligibleForSlot(mbappe, "CDM"), false);

  assert.equal(isPlayerEligibleForSlot(valverde, "CM"), true);
  assert.equal(isPlayerEligibleForSlot(valverde, "RB"), true);
  assert.equal(isPlayerEligibleForSlot(valverde, "CDM"), true);
  assert.equal(isPlayerEligibleForSlot(valverde, "GK"), false);
});

test("rollRarity respects zeroed tiers in guarantee weights", () => {
  for (let i = 0; i < 100; i++) {
    const r = rollRarity(WEEKLY_GUARANTEE_WEIGHTS);
    assert.ok(r === "GOLD" || r === "HERO" || r === "SPECIAL" || r === "ICON");
  }
});

test("selectBestEleven fills 11 distinct eligible players matching formation roles", () => {
  const cards: OwnedCardWithPlayer[] = SEED_PLAYERS.slice(0, 120).map((p, i) => ({
    id: `card-${i}`,
    userId: "u1",
    playerId: p.id,
    obtainedVia: "DAILY",
    obtainedAt: new Date(),
    player: p,
  }));

  // Add a duplicate Mbappé to verify deduplication in starting XI.
  const mbappe = SEED_PLAYERS.find((p) => p.name === "Kylian Mbappé")!;
  cards.push({
    id: "dup-mbappe",
    userId: "u1",
    playerId: mbappe.id,
    obtainedVia: "SPAWN",
    obtainedAt: new Date(),
    player: mbappe,
  });

  const xi = selectBestEleven(cards, "4-3-3");
  assert.equal(xi.length, 11);

  const uniquePlayerIds = new Set(xi.map((s) => s.card.playerId));
  assert.equal(uniquePlayerIds.size, 11);

  assert.equal(xi[0]?.slot.role, "GK");
  assert.equal(xi[0]?.card.player.position, "GK");
});

test("computeCompletionStats counts unique owned players accurately", () => {
  const stats = computeCompletionStats(SEED_PLAYERS, [1, 1, 2, 201], 3);
  assert.equal(stats.uniqueOwned, 3);
  assert.equal(stats.totalCatalog, 427);
  assert.equal(stats.totalCopies, 3);
  assert.equal(stats.byPosition.FWD.owned, 2);
  assert.equal(stats.byPosition.MID.owned, 1);
  assert.ok(stats.pct > 0);
});
