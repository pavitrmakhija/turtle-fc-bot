import crypto from "node:crypto";
import { EmbedBuilder, SlashCommandBuilder, type ChatInputCommandInteraction } from "discord.js";
import type { BotContext, SlashCommand } from "../../core/types.js";
import {
  creditTuc,
  debitTuc,
  econInvDeferred,
  type EconInvocation,
  ensureEconomyUser,
  formatRemaining,
  formatTuc,
  GEM_EMOJI,
  getUtcDateKey,
  resolveBetInput,
  TUC_EMOJI,
} from "./helpers.js";

/** Picks a weighted winner from lottery ticket amounts using cryptographic randomness. */
export function pickWeightedLotteryWinner(
  tickets: readonly { userId: string; username: string; amount: number }[],
): { userId: string; username: string; totalPot: number } | null {
  const totalPot = tickets.reduce((sum, t) => sum + t.amount, 0);
  if (totalPot <= 0 || tickets.length === 0) return null;

  let roll = crypto.randomInt(0, totalPot);
  for (const ticket of tickets) {
    if (roll < ticket.amount) {
      return { userId: ticket.userId, username: ticket.username, totalPot };
    }
    roll -= ticket.amount;
  }
  const last = tickets[tickets.length - 1]!;
  return { userId: last.userId, username: last.username, totalPot };
}

/** Resolves any past-day lottery rounds that have tickets and haven't been drawn yet. */
export async function settlePendingLotteryRounds(ctx: BotContext): Promise<void> {
  const todayKey = getUtcDateKey();
  const pendingRounds = await ctx.prisma.lotteryTicket.findMany({
    where: { roundKey: { lt: todayKey } },
    select: { roundKey: true },
    distinct: ["roundKey"],
  });

  for (const { roundKey } of pendingRounds) {
    const existingDraw = await ctx.prisma.lotteryDraw.findUnique({ where: { roundKey } });
    if (existingDraw) continue;

    const tickets = await ctx.prisma.lotteryTicket.findMany({ where: { roundKey } });
    const winner = pickWeightedLotteryWinner(tickets);
    if (!winner) continue;

    const claimedDraw = await ctx.prisma.lotteryDraw
      .create({
        data: {
          roundKey,
          winnerId: winner.userId,
          winnerUsername: winner.username,
          totalPot: winner.totalPot,
        },
      })
      .catch(() => null);
    if (!claimedDraw) continue;

    await creditTuc(ctx, winner.userId, winner.username, winner.totalPot);
    const discordUser = await ctx.client.users.fetch(winner.userId).catch(() => null);
    if (discordUser) {
      await discordUser
        .send({
          embeds: [
            new EmbedBuilder()
              .setTitle("🎟️ YOU WON THE TUC DAILY LOTTERY!")
              .setColor(0xfacc15)
              .setDescription(`Round **${roundKey}** finished and you won the jackpot of ${formatTuc(winner.totalPot)}!`),
          ],
        })
        .catch(() => undefined);
    }
  }
}

/** Starts background UTC midnight lottery draw sweeper (runs every 60s after initial 20s delay). */
export function startLotterySweeper(ctx: BotContext): NodeJS.Timeout {
  const initial = setTimeout(() => void settlePendingLotteryRounds(ctx).catch(() => undefined), 20_000);
  initial.unref();
  return setInterval(() => void settlePendingLotteryRounds(ctx).catch(() => undefined), 60_000);
}

/** Shared lottery entry & odds viewer used by /lottery and `tuc lottery [amount]`. */
export async function runLottery(ctx: BotContext, inv: EconInvocation, rawAmount?: string | null) {
  const roundKey = getUtcDateKey();
  const user = await ensureEconomyUser(ctx, inv.user.id, inv.user.username);

  let enteredAmt = 0;
  if (rawAmount) {
    const parsed = resolveBetInput(rawAmount, user.coins);
    if (!parsed.ok) {
      await inv.reply({ content: `❌ ${parsed.error}` });
      return;
    }
    const debit = await debitTuc(ctx, inv.user.id, inv.user.username, parsed.bet);
    if (!debit.ok) {
      await inv.reply({ content: `❌ Insufficient balance (${formatTuc(debit.balance)}).` });
      return;
    }
    enteredAmt = parsed.bet;
    await ctx.prisma.lotteryTicket.create({
      data: { roundKey, userId: inv.user.id, username: inv.user.username, amount: enteredAmt },
    });
  }

  const [tickets, lastDraw] = await Promise.all([
    ctx.prisma.lotteryTicket.findMany({ where: { roundKey } }),
    ctx.prisma.lotteryDraw.findFirst({ orderBy: { drawnAt: "desc" } }),
  ]);

  const totalPot = tickets.reduce((s, t) => s + t.amount, 0);
  const myStake = tickets.filter((t) => t.userId === inv.user.id).reduce((s, t) => s + t.amount, 0);
  const uniquePlayers = new Set(tickets.map((t) => t.userId)).size;
  const chance = totalPot > 0 ? ((myStake / totalPot) * 100).toFixed(2) : "0.00";

  const nextMidnight = new Date(`${roundKey}T00:00:00.000Z`).getTime() + 86_400_000;
  const timeLeft = formatRemaining(Math.max(1000, nextMidnight - Date.now()));

  const embed = new EmbedBuilder()
    .setTitle(`🎟️ TUC Daily Lottery (${roundKey})`)
    .setColor(0xfacc15)
    .setDescription(
      (enteredAmt > 0 ? `✅ Entered ${formatTuc(enteredAmt)} into today's pot!\n\n` : "") +
        `${TUC_EMOJI} **Total Pot:** ${formatTuc(totalPot)}\n` +
        `👥 **Participants:** ${uniquePlayers}\n` +
        `${GEM_EMOJI} **Your Stake:** ${formatTuc(myStake)} (**${chance}%** win chance)\n` +
        `⏳ **Draws in:** **${timeLeft}** (00:00 UTC)` +
        (lastDraw?.winnerUsername
          ? `\n\n🏆 **Last Winner (${lastDraw.roundKey}):** **${lastDraw.winnerUsername}** won ${formatTuc(lastDraw.totalPot)}`
          : ""),
    )
    .setFooter({ text: "Winner receives 100% of the pot automatically via DM! Does not count toward gambling quests." });

  await inv.reply({ embeds: [embed] });
}

export const lotteryCommand: SlashCommand = {
  name: "lottery",
  description: "Enter today's global TUC lottery jackpot or check live odds (tuc lottery)",
  moduleId: "economy",
  toJSON() {
    return new SlashCommandBuilder()
      .setName(this.name)
      .setDescription(this.description)
      .addStringOption((o) =>
        o.setName("amount").setDescription("TUC to bet into today's pot (omit to inspect pot & odds)").setRequired(false),
      )
      .toJSON();
  },
  async execute(interaction: ChatInputCommandInteraction, ctx: BotContext) {
    const inv = await econInvDeferred(interaction);
    await runLottery(ctx, inv, interaction.options.getString("amount"));
  },
};
