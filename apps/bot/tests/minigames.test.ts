import assert from "node:assert/strict";
import test from "node:test";
import { GEO_SPOTS } from "../src/modules/minigames/data/countries.js";
import { SEMANTLE_WORDS } from "../src/modules/minigames/data/words-drawings.js";
import { evaluateXoBoard } from "../src/modules/minigames/games/party-boards.js";
import { scoreWordCloseness } from "../src/modules/minigames/games/word-party.js";
import { distanceKm, normalizeGuess } from "../src/modules/minigames/helpers.js";
import { parseGamePrefixCommand } from "../src/modules/minigames/index.js";
import { FIZBO_GAMES, findGameByInput } from "../src/modules/minigames/types.js";

test("FIZBO_GAMES covers all 13 server games and 11 quick mini-games with unique keys", () => {
  assert.equal(FIZBO_GAMES.filter((g) => g.category === "server").length, 13);
  assert.equal(FIZBO_GAMES.filter((g) => g.category === "mini").length, 11);
  assert.equal(new Set(FIZBO_GAMES.map((g) => g.key)).size, 24);
  assert.equal(findGameByInput("geoguessr")?.key, "country");
  assert.equal(findGameByInput("mafia")?.key, "mafia");
  assert.equal(findGameByInput("hot xo")?.key, "hot-xo");
  assert.equal(findGameByInput("fast click")?.key, "fast-click");
  assert.equal(findGameByInput("find the emoji")?.key, "find-emoji");
  assert.equal(findGameByInput("sort numbers")?.key, "sort-numbers");
});

test("parseGamePrefixCommand handles -play, t play, f!, and -stop cleanly", () => {
  assert.deepEqual(parseGamePrefixCommand("-play mafia"), { action: "play", arg: "mafia" });
  assert.deepEqual(parseGamePrefixCommand("t play geoguessr"), { action: "play", arg: "geoguessr" });
  assert.deepEqual(parseGamePrefixCommand("f!fast-click"), { action: "play", arg: "fast-click" });
  assert.deepEqual(parseGamePrefixCommand("-games"), { action: "games", arg: "" });
  assert.deepEqual(parseGamePrefixCommand("-stop"), { action: "stop", arg: "" });
  assert.equal(parseGamePrefixCommand("t!play shape of you"), null);
});

test("GeoGuessr spots and Haversine distance calculation work accurately", () => {
  assert.ok(GEO_SPOTS.length >= 35);
  assert.equal(distanceKm(48.8584, 2.2945, 48.8584, 2.2945), 0);
  const parisToLondon = distanceKm(48.8584, 2.2945, 51.5007, -0.1246);
  assert.ok(parisToLondon > 320 && parisToLondon < 365);
  assert.equal(normalizeGuess("São Paulo!!"), "sao paulo");
});

test("Hot XO never ends in a draw while classic XO detects draws and wins", () => {
  const fullBoard: Array<"X" | "O" | null> = ["X", "O", "X", "X", "O", "O", "O", "X", "X"];
  assert.equal(evaluateXoBoard(fullBoard, false), "draw");
  assert.equal(evaluateXoBoard(fullBoard, true), null);
  assert.equal(evaluateXoBoard(["X", "X", "X", null, null, null, null, null, null], true), "X");
});

test("Semantle closeness scores exact matches 100 and hot neighbors high", () => {
  const stadium = SEMANTLE_WORDS.find((w) => w.word === "stadium")!;
  assert.equal(scoreWordCloseness("stadium", stadium), 100);
  assert.ok(scoreWordCloseness("arena", stadium) >= 80);
  assert.ok(scoreWordCloseness("grass", stadium) >= 50);
  assert.ok(scoreWordCloseness("banana", stadium) < 50);
});
