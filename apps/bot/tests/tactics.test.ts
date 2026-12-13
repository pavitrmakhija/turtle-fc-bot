import assert from "node:assert/strict";
import test from "node:test";
import {
  collectEarnedBadges,
  computeEloDelta,
  resolveTacticsPhase,
  type TacticsMatchState,
} from "../src/modules/tactics/engine.js";

function makeState(): TacticsMatchState {
  const stars = {
    fwd: { name: "Mbappé", overall: 92, exactPos: "ST", playStyle: "Finesse Expert", trait: "Speed Dribbler", pac: 97, sho: 90, pas: 82, dri: 93, def: 38 },
    mid: { name: "Bellingham", overall: 90, exactPos: "CAM", playStyle: "Bullet Pass", trait: "Playmaker", pac: 82, sho: 87, pas: 85, dri: 90, def: 78 },
    def: { name: "Van Dijk", overall: 90, exactPos: "CB", playStyle: "Anticipate", trait: "Power Header", pac: 79, sho: 60, pas: 74, dri: 72, def: 90 },
    gk: { name: "Courtois", overall: 90, exactPos: "GK", playStyle: "Reflex Keeper", trait: "One-on-One Keeper", pac: 60, sho: 45, pas: 76, dri: 68, def: 89 },
  };
  return {
    id: "m1",
    guildId: "g1",
    channelId: "c1",
    home: {
      userId: "u1",
      username: "Home",
      clubName: "Home FC",
      isAi: false,
      stars,
      score: 0,
      shots: 0,
      shotsOnTarget: 0,
      saves: 0,
      corners: 0,
      yellowCards: 0,
      xg: 0,
      stamina: 100,
      momentum: 0,
      usedPowerPlayGoal: false,
    },
    away: {
      userId: "u2",
      username: "Away",
      clubName: "Away FC",
      isAi: false,
      stars,
      score: 0,
      shots: 0,
      shotsOnTarget: 0,
      saves: 0,
      corners: 0,
      yellowCards: 0,
      xg: 0,
      stamina: 100,
      momentum: 0,
      usedPowerPlayGoal: false,
    },
    possession: "HOME",
    phase: "BUILD_UP",
    turn: 1,
    maxTurns: 4,
    minute: 5,
    homePossTicks: 0,
    awayPossTicks: 0,
    lastGifKey: "kickoff",
    pendingPicks: {},
    log: [],
  };
}

test("resolveTacticsPhase handles BUILD_UP tactical counter and transitions to ATTACK_BOX", () => {
  const state = makeState();
  // Through Ball beats High Press (rng = 0.50 breaks through)
  const r1 = resolveTacticsPhase(state, "through", "press", () => 0.5);
  assert.equal(r1.finished, false);
  assert.equal(state.phase, "ATTACK_BOX");
  assert.equal(state.home.momentum, 1);

  // Chip Shot vs GK Rush gets massive counter xG boost and scores with rng=0.45
  const r2 = resolveTacticsPhase(state, "chip", "rush", () => 0.45);
  assert.equal(r2.finished, false);
  assert.equal(state.home.score, 1);
  assert.equal(state.home.shots, 1);
  assert.ok(state.home.xg > 0.6);
  assert.equal(state.turn, 2);
  assert.equal(state.possession, "AWAY");
});

test("resolveTacticsPhase tracks saves, stamina, and Power Play", () => {
  const state = makeState();
  state.phase = "ATTACK_BOX";
  state.home.momentum = 3; // Power Play ready

  // Even against anticipated GK reaction, Power Play boosts xG and marks usedPowerPlayGoal on score
  resolveTacticsPhase(state, "finesse", "farpost", () => 0.25);
  assert.equal(state.home.score, 1);
  assert.equal(state.home.usedPowerPlayGoal, true);
  assert.equal(state.home.momentum, 0);
  assert.ok(state.home.stamina < 100);
});

test("computeEloDelta and collectEarnedBadges reward wins and milestones", () => {
  assert.equal(computeEloDelta(1000, 1000, 1), 12);
  assert.equal(computeEloDelta(1000, 1000, 0), -12);

  const badges = collectEarnedBadges([], {
    won: true,
    goalsScored: 3,
    goalsConceded: 0,
    beatAi: true,
    usedPowerPlayGoal: true,
  });
  assert.equal(badges.length, 5);
});
