import type { BotContext } from "../../core/types.js";

export const TUC_EMOJI = "<a:tuc_coin:1586319478122221661>";
export const STREAK_EMOJI = "<a:tuc_streak:1586319485457924207>";
export const COOKIE_EMOJI = "<a:tuc_cookie:1586319494740189218>";
export const LUCK_EMOJI = "<a:tuc_luck:1586319497810280478>";
export const TUC_SYMBOL = TUC_EMOJI;
export const TUC_NAME = "TUC";
export const MAX_BET = 250_000;
export const DAILY_COOLDOWN_MS = 24 * 60 * 60 * 1000;
export const STREAK_WINDOW_MS = 48 * 60 * 60 * 1000;
export const SOCIAL_COOLDOWN_MS = 5 * 60 * 1000;

/** Formats an integer amount in Turtle FC's UwU Currency (TUC). */
export function formatTuc(amount: number): string {
  return `${TUC_SYMBOL} **${amount.toLocaleString("en-US")} ${TUC_NAME}**`;
}

/** Returns the current UTC calendar day key (YYYY-MM-DD) for lottery rounds and checklists. */
export function getUtcDateKey(date = new Date()): string {
  return date.toISOString().slice(0, 10);
}

/** Formats remaining milliseconds into a compact human-readable timer. */
export function formatRemaining(ms: number): string {
  const totalSec = Math.max(1, Math.ceil(ms / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hrs > 0) return `${hrs}h ${mins}m`;
  if (mins > 0) return `${mins}m ${secs}s`;
  return `${secs}s`;
}

/** Parses OwO-style bet strings ("all", "max", "half", "10k", "2500") against balance & cap. */
export function resolveBetInput(
  raw: string,
  balance: number,
  maxBet = MAX_BET,
): { ok: true; bet: number } | { ok: false; error: string } {
  const clean = raw.trim().toLowerCase().replace(/,/g, "");
  let amount = 0;

  if (clean === "all" || clean === "max") {
    if (balance <= 0) return { ok: false, error: `You have **0 ${TUC_NAME}**! Claim \`/daily\` first.` };
    amount = Math.min(balance, maxBet);
  } else if (clean === "half") {
    if (balance < 2) return { ok: false, error: `You need at least **2 ${TUC_NAME}** to bet half.` };
    amount = Math.min(Math.floor(balance / 2), maxBet);
  } else {
    const match = clean.match(/^(\d+(?:\.\d+)?)(k|m)?$/);
    if (!match) {
      return { ok: false, error: "Enter a valid bet amount like `500`, `10k`, `half`, or `all`." };
    }
    const base = Number.parseFloat(match[1] ?? "0");
    const suffix = match[2];
    const mult = suffix === "k" ? 1_000 : suffix === "m" ? 1_000_000 : 1;
    amount = Math.floor(base * mult);
  }

  if (!Number.isFinite(amount) || amount <= 0) {
    return { ok: false, error: `Minimum bet is **1 ${TUC_NAME}**.` };
  }
  if (amount > maxBet) {
    return { ok: false, error: `Maximum bet per game is ${formatTuc(maxBet)}.` };
  }
  if (amount > balance) {
    return { ok: false, error: `Insufficient balance! You only have ${formatTuc(balance)}.` };
  }
  return { ok: true, bet: amount };
}

/** Parses positive transfer amounts (e.g., for /give or /lottery) without a balance cap. */
export function parsePositiveTuc(raw: string, balance: number, maxAmount = Number.MAX_SAFE_INTEGER): number | null {
  const res = resolveBetInput(raw, balance, maxAmount);
  return res.ok ? res.bet : null;
}

/** Ensures a User record exists and refreshes their cached username. */
export async function ensureEconomyUser(ctx: BotContext, userId: string, username: string) {
  return ctx.prisma.user.upsert({
    where: { id: userId },
    create: { id: userId, username },
    update: { username },
  });
}

/** Atomically debits TUC from a user only when sufficient balance is present. */
export async function debitTuc(
  ctx: BotContext,
  userId: string,
  username: string,
  amount: number,
): Promise<{ ok: true; balance: number } | { ok: false; balance: number }> {
  const user = await ensureEconomyUser(ctx, userId, username);
  if (amount <= 0) return { ok: false, balance: user.coins };

  const updated = await ctx.prisma.user.updateMany({
    where: { id: userId, coins: { gte: amount } },
    data: { coins: { decrement: amount } },
  });

  if (updated.count === 0) {
    const fresh = await ctx.prisma.user.findUnique({ where: { id: userId } });
    return { ok: false, balance: fresh?.coins ?? 0 };
  }

  const fresh = await ctx.prisma.user.findUnique({ where: { id: userId } });
  return { ok: true, balance: fresh?.coins ?? Math.max(0, user.coins - amount) };
}

/** Atomically credits TUC to a user's wallet and returns the updated balance. */
export async function creditTuc(
  ctx: BotContext,
  userId: string,
  username: string,
  amount: number,
): Promise<number> {
  await ensureEconomyUser(ctx, userId, username);
  if (amount <= 0) {
    const current = await ctx.prisma.user.findUnique({ where: { id: userId } });
    return current?.coins ?? 0;
  }

  const updated = await ctx.prisma.user.update({
    where: { id: userId },
    data: { coins: { increment: amount } },
  });
  return updated.coins;
}

/** Increments daily checklist progress in PostgreSQL without breaking command flow on error. */
export async function trackChecklist(
  ctx: BotContext,
  userId: string,
  taskKey: "daily" | "cookie" | "social" | "gamble" | "win_bet",
  inc = 1,
): Promise<void> {
  const periodKey = getUtcDateKey();
  await ctx.prisma.userTaskProgress
    .upsert({
      where: { userId_taskKey_periodKey: { userId, taskKey, periodKey } },
      create: { userId, taskKey, periodKey, progress: inc },
      update: { progress: { increment: inc } },
    })
    .catch(() => undefined);
}
