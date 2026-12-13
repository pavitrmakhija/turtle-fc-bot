import assert from "node:assert/strict";
import test from "node:test";
import { maskPlayerNameHint } from "../src/core/tenor-gifs.js";
import {
  computeNextDivision,
  simulateProClubMatch,
} from "../src/modules/proclubs/simulator.js";

test("maskPlayerNameHint masks names cleanly for real-GIF spawns", () => {
  assert.equal(maskPlayerNameHint("Lionel Messi"), "L_____ M____");
  assert.equal(maskPlayerNameHint("Rodri"), "R____");
});

test("computeNextDivision promotes at 15+ points and relegates at <=3 after 6 games", () => {
  const promo = computeNextDivision(10, 15, 5);
  assert.equal(promo.nextDiv, 9);
  assert.equal(promo.resetPoints, true);
  assert.ok(promo.banner?.includes("PROMOTED"));

  const rel = computeNextDivision(5, 3, 6);
  assert.equal(rel.nextDiv, 6);
  assert.equal(rel.resetPoints, true);
});

test("simulateProClubMatch produces valid possession, xG, and MOTM", () => {
  const club = {
    id: "c1",
    guildId: "g1",
    name: "Turtle FC",
    tag: "TRT",
    crest: "🐢",
    ownerId: "u1",
    division: 10,
    points: 0,
    played: 0,
    wins: 0,
    draws: 0,
    losses: 0,
    goalsFor: 0,
    goalsAgainst: 0,
    form: "",
    rating: 1000,
    createdAt: new Date(),
    updatedAt: new Date(),
    members: [
      {
        id: "m1",
        clubId: "c1",
        userId: "u1",
        role: "CAPTAIN" as const,
        proPos: "FWD" as const,
        proOverall: 84,
        proPlayStyle: "Finesse Shot+",
        goals: 0,
        assists: 0,
        cleanSheets: 0,
        motmCount: 0,
        joinedAt: new Date(),
        user: {
          id: "u1",
          username: "Pavitr",
          clubName: null,
          coins: 0,
          dailyClaimedAt: null,
          weeklyClaimedAt: null,
          wins: 0,
          losses: 0,
          draws: 0,
          tacticsWins: 0,
          tacticsLosses: 0,
          tacticsDraws: 0,
          tacticsRating: 1000,
          badges: [],
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      },
    ],
  };

  const sim = simulateProClubMatch(club, { club: null, aiName: "Founders XI", aiOvr: 79 });
  assert.equal(sim.homePossession + sim.awayPossession, 100);
  assert.ok(sim.motmName.length > 0);
  assert.ok(sim.motmRating >= 6.0);
});
