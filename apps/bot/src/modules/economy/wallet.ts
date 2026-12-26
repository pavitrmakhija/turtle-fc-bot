import { EmbedBuilder, SlashCommandBuilder, type ChatInputCommandInteraction, type User } from "discord.js";
import type { BotContext, SlashCommand } from "../../core/types.js";
import {
  COOKIE_EMOJI,
  creditTuc,
  DAILY_COOLDOWN_MS,
  debitTuc,
  econInvDeferred,
  type EconInvocation,
  ensureEconomyUser,
  formatRemaining,
  formatTuc,
  LUCK_EMOJI,
  parsePositiveTuc,
  resolveBetInput,
  STREAK_EMOJI,
  STREAK_WINDOW_MS,
  trackChecklist,
  TUC_EMOJI,
  TUC_NAME,
} from "./helpers.js";

/** Computes the OwO-style daily TUC reward from consecutive streak length. */
export function calculateDailyTucReward(streak: number): number {
  return 250 + Math.min(Math.max(0, streak - 1), 20) * 50;
}

/** Shared balance view used by /balance and `tuc balance` / `tuc cash`. */
export async function runBalance(ctx: BotContext, inv: EconInvocation, target: User) {
  if (target.bot) {
    await inv.reply({ content: "❌ Bots don't hold **TUC** wallets.", ephemeral: true });
    return;
  }

  const user = await ensureEconomyUser(ctx, target.id, target.username);
  const embed = new EmbedBuilder()
    .setTitle(`🪙 ${target.username}'s TUC Wallet`)
    .setColor(0xfacc15)
    .setThumbnail(target.displayAvatarURL())
    .addFields(
      { name: "Balance", value: formatTuc(user.coins), inline: true },
      { name: "Daily Streak", value: `${STREAK_EMOJI} **${user.tucDailyStreak}** days`, inline: true },
      { name: "Cookies", value: `${COOKIE_EMOJI} **${user.cookiesReceived}**`, inline: true },
      { name: "Lucky Points", value: `${LUCK_EMOJI} **${user.luckPoints >= 0 ? `+${user.luckPoints}` : user.luckPoints}**`, inline: true },
    )
    .setFooter({ text: "Prefix: tuc balance | Earn via /daily, /checklist, /cookie & games!" });

  await inv.reply({ embeds: [embed] });
}

/** Shared daily reward claim used by /daily and `tuc daily`. */
export async function runDaily(ctx: BotContext, inv: EconInvocation) {
  const user = await ensureEconomyUser(ctx, inv.user.id, inv.user.username);
  const now = Date.now();
  const lastMs = user.tucDailyAt?.getTime() ?? 0;

  if (lastMs > 0 && now - lastMs < DAILY_COOLDOWN_MS) {
    const wait = formatRemaining(DAILY_COOLDOWN_MS - (now - lastMs));
    await inv.reply({
      content: `⏳ You already claimed your daily **${TUC_NAME}**! Come back in **${wait}**.`,
    });
    return;
  }

  const keepStreak = lastMs > 0 && now - lastMs <= STREAK_WINDOW_MS;
  const nextStreak = keepStreak ? user.tucDailyStreak + 1 : 1;
  const reward = calculateDailyTucReward(nextStreak);

  const updated = await ctx.prisma.user.update({
    where: { id: inv.user.id },
    data: {
      coins: { increment: reward },
      tucDailyStreak: nextStreak,
      tucDailyAt: new Date(now),
    },
  });
  trackChecklist(ctx, inv.user.id, "daily");

  const embed = new EmbedBuilder()
    .setTitle(`🎉 Daily ${TUC_NAME} Claimed!`)
    .setColor(0x22c55e)
    .setDescription(
      `You claimed ${formatTuc(reward)}!\n\n` +
        `${STREAK_EMOJI} **Streak:** ${nextStreak} day${nextStreak === 1 ? "" : "s"}\n` +
        `${TUC_EMOJI} **New Balance:** ${formatTuc(updated.coins)}`,
    )
    .setFooter({ text: "Claim every 24h to grow your streak bonus up to +1,000 TUC/day!" });

  await inv.reply({ embeds: [embed] });
}

/** Shared wallet transfer used by /give and `tuc give @user <amount>`. */
export async function runGive(ctx: BotContext, inv: EconInvocation, target: User, rawAmount: string) {
  if (target.bot) {
    await inv.reply({ content: "❌ You cannot give **TUC** to a bot.", ephemeral: true });
    return;
  }
  if (target.id === inv.user.id) {
    await inv.reply({ content: "❌ You cannot transfer **TUC** to yourself.", ephemeral: true });
    return;
  }

  const sender = await ensureEconomyUser(ctx, inv.user.id, inv.user.username);
  const parsed = resolveBetInput(rawAmount, sender.coins, 10_000_000);
  if (!parsed.ok) {
    await inv.reply({ content: `❌ ${parsed.error}` });
    return;
  }

  const debit = await debitTuc(ctx, inv.user.id, inv.user.username, parsed.bet);
  if (!debit.ok) {
    await inv.reply({ content: `❌ Insufficient balance (${formatTuc(debit.balance)}).` });
    return;
  }

  const recipientBal = await creditTuc(ctx, target.id, target.username, parsed.bet);
  const embed = new EmbedBuilder()
    .setTitle(`💸 ${TUC_NAME} Transfer Complete`)
    .setColor(0x38bdf8)
    .setDescription(
      `<@${inv.user.id}> sent ${formatTuc(parsed.bet)} to <@${target.id}>!\n\n` +
        `**Your Balance:** ${formatTuc(debit.balance)}\n` +
        `**${target.username}'s Balance:** ${formatTuc(recipientBal)}`,
    );

  await inv.reply({ embeds: [embed] });
}

/** Checks whether the caller is the bot owner or a configured admin (e.g., Shiro). */
export function isTucAdmin(ctx: BotContext, userId: string): boolean {
  return userId === ctx.env.ownerId || ctx.env.adminIds.includes(userId);
}

/** Admin-only grant command (`tuc add @user <amount>`) restricted to owner + configured admins. */
export async function runAdminAddTuc(ctx: BotContext, inv: EconInvocation, target: User, rawAmount: string) {
  if (!isTucAdmin(ctx, inv.user.id)) {
    await inv.reply({ content: "❌ Only bot admins can use `tuc add`." });
    return;
  }
  if (target.bot) {
    await inv.reply({ content: "❌ Bots cannot hold **TUC**." });
    return;
  }

  const maxGrant = 2_000_000_000;
  const amount = parsePositiveTuc(rawAmount, maxGrant, maxGrant);
  if (!amount) {
    await inv.reply({ content: "❌ Enter a valid positive TUC amount (e.g. `1000`, `50k`, `5m`, max `2b`)." });
    return;
  }

  const newBalance = await creditTuc(ctx, target.id, target.username, amount);
  const embed = new EmbedBuilder()
    .setTitle(`🛠️ Admin ${TUC_NAME} Grant`)
    .setColor(0x22c55e)
    .setDescription(
      `<@${inv.user.id}> granted ${formatTuc(amount)} to <@${target.id}>!\n` +
        `${TUC_EMOJI} **New Balance:** ${formatTuc(newBalance)}`,
    );

  await inv.reply({ embeds: [embed] });
}

export const balanceCommand: SlashCommand = {
  name: "balance",
  description: "Check your or someone else's TUC balance, streak, cookies & luck (tuc balance)",
  moduleId: "economy",
  toJSON() {
    return new SlashCommandBuilder()
      .setName(this.name)
      .setDescription(this.description)
      .addUserOption((o) => o.setName("user").setDescription("User to inspect (defaults to you)").setRequired(false))
      .toJSON();
  },
  async execute(interaction: ChatInputCommandInteraction, ctx: BotContext) {
    const target = interaction.options.getUser("user") ?? interaction.user;
    const inv = await econInvDeferred(interaction);
    await runBalance(ctx, inv, target);
  },
};

export const dailyCommand: SlashCommand = {
  name: "daily",
  description: "Claim your daily TUC reward with streak bonuses (tuc daily)",
  moduleId: "economy",
  toJSON() {
    return new SlashCommandBuilder().setName(this.name).setDescription(this.description).toJSON();
  },
  async execute(interaction: ChatInputCommandInteraction, ctx: BotContext) {
    const inv = await econInvDeferred(interaction);
    await runDaily(ctx, inv);
  },
};

export const giveCommand: SlashCommand = {
  name: "give",
  description: "Send TUC from your wallet to another user (tuc give)",
  moduleId: "economy",
  toJSON() {
    return new SlashCommandBuilder()
      .setName(this.name)
      .setDescription(this.description)
      .addUserOption((o) => o.setName("user").setDescription("Recipient").setRequired(true))
      .addStringOption((o) => o.setName("amount").setDescription("TUC amount (e.g. 500, 10k, half, all)").setRequired(true))
      .toJSON();
  },
  async execute(interaction: ChatInputCommandInteraction, ctx: BotContext) {
    const inv = await econInvDeferred(interaction);
    await runGive(ctx, inv, interaction.options.getUser("user", true), interaction.options.getString("amount", true));
  },
};
