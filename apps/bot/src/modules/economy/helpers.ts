import type {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonInteraction,
  ChatInputCommandInteraction,
  EmbedBuilder,
  InteractionEditReplyOptions,
  InteractionReplyOptions,
  Message,
  User,
} from "discord.js";
import type { BotContext } from "../../core/types.js";

export interface EditableReply {
  edit: (payload: {
    content?: string;
    embeds?: EmbedBuilder[];
    components?: ActionRowBuilder<ButtonBuilder>[];
  }) => Promise<unknown>;
}

export interface EconInvocation {
  user: User;
  reply: (payload: {
    content?: string;
    embeds?: EmbedBuilder[];
    components?: ActionRowBuilder<ButtonBuilder>[];
    ephemeral?: boolean;
  }) => Promise<EditableReply | unknown>;
}

/** Creates an EconInvocation from a slash command, deferring immediately to prevent 3s timeouts. */
export async function econInvDeferred(interaction: ChatInputCommandInteraction): Promise<EconInvocation> {
  await interaction.deferReply();
  return {
    user: interaction.user,
    reply: (payload) =>
      replySafe(interaction, {
        ...(payload.content !== undefined ? { content: payload.content } : {}),
        ...(payload.embeds !== undefined ? { embeds: payload.embeds } : {}),
        ...(payload.components !== undefined ? { components: payload.components } : {}),
      }),
  };
}

/** Creates an EconInvocation from a `tuc <cmd>` chat message. */
export function econInvFromMessage(message: Message): EconInvocation {
  return {
    user: message.author,
    reply: (payload) =>
      message.reply({
        ...(payload.content !== undefined ? { content: payload.content } : {}),
        ...(payload.embeds !== undefined ? { embeds: payload.embeds } : {}),
        ...(payload.components !== undefined ? { components: payload.components } : {}),
        allowedMentions: { repliedUser: false },
      }),
  };
}

export const TUC_EMOJI = "<a:tuc_coin:1586319478122221661>";
export const STREAK_EMOJI = "<a:tuc_streak:1586319485457924207>";
export const COOKIE_EMOJI = "<a:tuc_cookie:1586319494740189218>";
export const LUCK_EMOJI = "<a:tuc_luck:1586319497810280478>";
export const SLOT_SPIN_EMOJI = "<a:tuc_spin:1586388199163306097>";
export const FLIP_EMOJI = "<a:tuc_flip:1586394234049798325>";
export const CARDS_EMOJI = "<a:tuc_cards:1586394240576127108>";
export const GEM_EMOJI = "<a:tuc_gem:1586394243218284636>";
export const GEM_BUTTON_EMOJI = { id: "1586394243218284636", name: "tuc_gem", animated: true } as const;
export const COIN_BUTTON_EMOJI = { id: "1586319478122221661", name: "tuc_coin", animated: true } as const;
export const TUC_SYMBOL = TUC_EMOJI;
export const TUC_NAME = "TUC";
export const MAX_BET = 250_000;
export const DAILY_COOLDOWN_MS = 24 * 60 * 60 * 1000;
export const STREAK_WINDOW_MS = 48 * 60 * 60 * 1000;
export const SOCIAL_COOLDOWN_MS = 5 * 60 * 1000;

/** Sends an interaction reply cleanly whether deferred or not. */
export async function replySafe(
  interaction: ChatInputCommandInteraction,
  payload: InteractionReplyOptions,
) {
  if (interaction.deferred || interaction.replied) {
    return interaction.editReply(payload as InteractionEditReplyOptions);
  }
  return interaction.reply(payload);
}

/** Updates a button message cleanly whether deferred via deferUpdate or not. */
export async function updateSafe(
  interaction: ButtonInteraction,
  payload: InteractionEditReplyOptions,
) {
  if (interaction.deferred || interaction.replied) {
    return interaction.editReply(payload);
  }
  return interaction.update(payload as Parameters<ButtonInteraction["update"]>[0]);
}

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

/** Atomically debits TUC in a single fast DB conditional update. */
export async function debitTuc(
  ctx: BotContext,
  userId: string,
  username: string,
  amount: number,
): Promise<{ ok: true; balance: number } | { ok: false; balance: number }> {
  if (amount <= 0) {
    const u = await ensureEconomyUser(ctx, userId, username);
    return { ok: false, balance: u.coins };
  }

  const updated = await ctx.prisma.user.updateMany({
    where: { id: userId, coins: { gte: amount } },
    data: { coins: { decrement: amount } },
  });

  if (updated.count === 0) {
    const fresh = await ensureEconomyUser(ctx, userId, username);
    return { ok: false, balance: fresh.coins };
  }

  const fresh = await ctx.prisma.user.findUnique({ where: { id: userId }, select: { coins: true } });
  return { ok: true, balance: fresh?.coins ?? 0 };
}

/** Atomically credits TUC to a user's wallet and returns the updated balance. */
export async function creditTuc(
  ctx: BotContext,
  userId: string,
  username: string,
  amount: number,
): Promise<number> {
  if (amount <= 0) {
    const user = await ensureEconomyUser(ctx, userId, username);
    return user.coins;
  }

  const updated = await ctx.prisma.user.upsert({
    where: { id: userId },
    create: { id: userId, username, coins: amount },
    update: { username, coins: { increment: amount } },
    select: { coins: true },
  });
  return updated.coins;
}

/** Increments daily checklist progress non-blockingly so commands reply fast. */
export function trackChecklist(
  ctx: BotContext,
  userId: string,
  taskKey: "daily" | "cookie" | "social" | "gamble" | "win_bet",
  inc = 1,
): void {
  const periodKey = getUtcDateKey();
  void ctx.prisma.userTaskProgress
    .upsert({
      where: { userId_taskKey_periodKey: { userId, taskKey, periodKey } },
      create: { userId, taskKey, periodKey, progress: inc },
      update: { progress: { increment: inc } },
    })
    .catch(() => undefined);
}
