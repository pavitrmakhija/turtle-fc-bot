import { EmbedBuilder, SlashCommandBuilder, type ChatInputCommandInteraction } from "discord.js";
import type { BotContext, SlashCommand } from "../../core/types.js";
import {
  COOKIE_EMOJI,
  creditTuc,
  DAILY_COOLDOWN_MS,
  debitTuc,
  ensureEconomyUser,
  formatRemaining,
  formatTuc,
  LUCK_EMOJI,
  replySafe,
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

export const cashCommand: SlashCommand = {
  name: "cash",
  description: "Check your or someone else's TUC balance, streak, cookies & luck",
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
    if (target.bot) {
      await interaction.reply({ content: "❌ Bots don't hold **TUC** wallets.", ephemeral: true });
      return;
    }

    await interaction.deferReply();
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
      .setFooter({ text: "Turtle FC's UwU Currency (TUC) • Earn via /daily, /checklist, /cookie & games!" });

    await replySafe(interaction, { embeds: [embed] });
  },
};

export const dailyCommand: SlashCommand = {
  name: "daily",
  description: "Claim your daily TUC reward with consecutive streak bonuses",
  moduleId: "economy",
  toJSON() {
    return new SlashCommandBuilder().setName(this.name).setDescription(this.description).toJSON();
  },
  async execute(interaction: ChatInputCommandInteraction, ctx: BotContext) {
    await interaction.deferReply();
    const user = await ensureEconomyUser(ctx, interaction.user.id, interaction.user.username);
    const now = Date.now();
    const lastMs = user.tucDailyAt?.getTime() ?? 0;

    if (lastMs > 0 && now - lastMs < DAILY_COOLDOWN_MS) {
      const wait = formatRemaining(DAILY_COOLDOWN_MS - (now - lastMs));
      await replySafe(interaction, {
        content: `⏳ You already claimed your daily **${TUC_NAME}**! Come back in **${wait}**.`,
      });
      return;
    }

    const keepStreak = lastMs > 0 && now - lastMs <= STREAK_WINDOW_MS;
    const nextStreak = keepStreak ? user.tucDailyStreak + 1 : 1;
    const reward = calculateDailyTucReward(nextStreak);

    const updated = await ctx.prisma.user.update({
      where: { id: interaction.user.id },
      data: {
        coins: { increment: reward },
        tucDailyStreak: nextStreak,
        tucDailyAt: new Date(now),
      },
    });
    trackChecklist(ctx, interaction.user.id, "daily");

    const embed = new EmbedBuilder()
      .setTitle(`🎉 Daily ${TUC_NAME} Claimed!`)
      .setColor(0x22c55e)
      .setDescription(
        `You claimed ${formatTuc(reward)}!\n\n` +
          `${STREAK_EMOJI} **Streak:** ${nextStreak} day${nextStreak === 1 ? "" : "s"}\n` +
          `${TUC_EMOJI} **New Balance:** ${formatTuc(updated.coins)}`,
      )
      .setFooter({ text: "Claim every 24h to grow your streak bonus up to +1,000 TUC/day!" });

    await replySafe(interaction, { embeds: [embed] });
  },
};

export const giveCommand: SlashCommand = {
  name: "give",
  description: "Send TUC from your wallet to another user",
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
    const target = interaction.options.getUser("user", true);
    if (target.bot) {
      await interaction.reply({ content: "❌ You cannot give **TUC** to a bot.", ephemeral: true });
      return;
    }
    if (target.id === interaction.user.id) {
      await interaction.reply({ content: "❌ You cannot transfer **TUC** to yourself.", ephemeral: true });
      return;
    }

    await interaction.deferReply();
    const sender = await ensureEconomyUser(ctx, interaction.user.id, interaction.user.username);
    const parsed = resolveBetInput(interaction.options.getString("amount", true), sender.coins, 10_000_000);
    if (!parsed.ok) {
      await replySafe(interaction, { content: `❌ ${parsed.error}` });
      return;
    }

    const debit = await debitTuc(ctx, interaction.user.id, interaction.user.username, parsed.bet);
    if (!debit.ok) {
      await replySafe(interaction, { content: `❌ Insufficient balance (${formatTuc(debit.balance)}).` });
      return;
    }

    const recipientBal = await creditTuc(ctx, target.id, target.username, parsed.bet);
    const embed = new EmbedBuilder()
      .setTitle(`💸 ${TUC_NAME} Transfer Complete`)
      .setColor(0x38bdf8)
      .setDescription(
        `<@${interaction.user.id}> sent ${formatTuc(parsed.bet)} to <@${target.id}>!\n\n` +
          `**Your Balance:** ${formatTuc(debit.balance)}\n` +
          `**${target.username}'s Balance:** ${formatTuc(recipientBal)}`,
      );

    await replySafe(interaction, { embeds: [embed] });
  },
};
