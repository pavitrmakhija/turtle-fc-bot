import assert from "node:assert/strict";
import test from "node:test";
import { scoreBlackjackHand } from "../src/modules/economy/blackjack.js";
import { evaluateSlotSpin, formatSlotsContent } from "../src/modules/economy/gambling.js";
import { MAX_BET, resolveBetInput, SLOT_SPIN_EMOJI } from "../src/modules/economy/helpers.js";
import { pickWeightedLotteryWinner } from "../src/modules/economy/lottery.js";
import { computeMinesMultiplier } from "../src/modules/economy/mines.js";
import { parseTucPrefixInvocation } from "../src/modules/economy/prefix.js";
import { calculateDailyTucReward, isTucAdmin } from "../src/modules/economy/wallet.js";

test("resolveBetInput parses numeric, k/m, half, and all bets within 250k OwO cap", () => {
  assert.deepEqual(resolveBetInput("500", 1_000), { ok: true, bet: 500 });
  assert.deepEqual(resolveBetInput("2.5k", 5_000), { ok: true, bet: 2_500 });
  assert.deepEqual(resolveBetInput("half", 1_001), { ok: true, bet: 500 });
  assert.deepEqual(resolveBetInput("all", 900_000), { ok: true, bet: MAX_BET });
  assert.equal(resolveBetInput("300k", 900_000).ok, false);
  assert.equal(resolveBetInput("500", 100).ok, false);
});

test("calculateDailyTucReward scales streak bonus cleanly up to 20 days", () => {
  assert.equal(calculateDailyTucReward(1), 250);
  assert.equal(calculateDailyTucReward(5), 450);
  assert.equal(calculateDailyTucReward(25), 1250);
});

test("evaluateSlotSpin awards 10x turtle jackpot, diamond 5x, and 1x pair saves", () => {
  assert.equal(evaluateSlotSpin(["🐢", "🐢", "🐢"], 100).payout, 1000);
  assert.equal(evaluateSlotSpin(["💎", "💎", "💎"], 100).payout, 500);
  assert.equal(evaluateSlotSpin(["🍒", "🐢", "🐢"], 100).payout, 100);
  assert.equal(evaluateSlotSpin(["🍒", "🔔", "🍀"], 100).payout, 0);

  const spinning = formatSlotsContent("messi", 100, [SLOT_SPIN_EMOJI, SLOT_SPIN_EMOJI, SLOT_SPIN_EMOJI], "and spinning...");
  assert.ok(spinning.includes("`___SLOTS___`"));
  assert.ok(spinning.includes(SLOT_SPIN_EMOJI));
  assert.ok(spinning.includes("`|         |`"));
});

test("scoreBlackjackHand handles soft Aces cleanly without false bust", () => {
  assert.equal(scoreBlackjackHand([{ rank: "A", suit: "♠" }, { rank: "K", suit: "♥" }]), 21);
  assert.equal(
    scoreBlackjackHand([
      { rank: "A", suit: "♠" },
      { rank: "9", suit: "♦" },
      { rank: "5", suit: "♣" },
    ]),
    15,
  );
});

test("computeMinesMultiplier climbs strictly as safe tiles are revealed", () => {
  const m1 = computeMinesMultiplier(1, 4);
  const m2 = computeMinesMultiplier(2, 4);
  const m3 = computeMinesMultiplier(3, 4);
  assert.ok(m1 >= 1.05 && m2 > m1 && m3 > m2);
});

test("pickWeightedLotteryWinner selects from ticket holders and sums total pot", () => {
  const res = pickWeightedLotteryWinner([
    { userId: "u1", username: "Alice", amount: 500 },
    { userId: "u2", username: "Bob", amount: 1500 },
  ]);
  assert.ok(res !== null);
  assert.equal(res.totalPot, 2000);
  assert.ok(res.userId === "u1" || res.userId === "u2");
});

test("parseTucPrefixInvocation resolves tuc commands and OwO short aliases cleanly", () => {
  assert.deepEqual(parseTucPrefixInvocation("tuc"), { command: "balance", args: [] });
  assert.deepEqual(parseTucPrefixInvocation("tuc bal"), { command: "balance", args: [] });
  assert.deepEqual(parseTucPrefixInvocation("tuc cash"), { command: "balance", args: [] });
  assert.deepEqual(parseTucPrefixInvocation("tuc cf 500 h"), { command: "coinflip", args: ["500", "h"] });
  assert.deepEqual(parseTucPrefixInvocation("tuc bj 10k"), { command: "bj", args: ["10k"] });
  assert.deepEqual(parseTucPrefixInvocation("tuc cl"), { command: "checklist", args: [] });
  assert.deepEqual(parseTucPrefixInvocation("tuc hl 250"), { command: "highlow", args: ["250"] });
  assert.deepEqual(parseTucPrefixInvocation("tuc add <@123> 50k"), { command: "add", args: ["<@123>", "50k"] });
  assert.deepEqual(parseTucPrefixInvocation("t bal"), { command: "balance", args: [] });
  assert.deepEqual(parseTucPrefixInvocation("t cf 500 t"), { command: "coinflip", args: ["500", "t"] });
  assert.deepEqual(parseTucPrefixInvocation("t slots 1k"), { command: "slots", args: ["1k"] });
  assert.deepEqual(parseTucPrefixInvocation("t add <@123> 25k"), { command: "add", args: ["<@123>", "25k"] });
  assert.equal(parseTucPrefixInvocation("t!play song"), null);
  assert.equal(parseTucPrefixInvocation("thanks bro"), null);
  assert.equal(parseTucPrefixInvocation("t"), null);
  assert.equal(parseTucPrefixInvocation("hello world"), null);
  assert.equal(parseTucPrefixInvocation("tuc nonexistent"), null);

  const mockCtx = { env: { ownerId: "owner1", adminIds: ["shiro1"] } } as never;
  assert.equal(isTucAdmin(mockCtx, "owner1"), true);
  assert.equal(isTucAdmin(mockCtx, "shiro1"), true);
  assert.equal(isTucAdmin(mockCtx, "random99"), false);
});
