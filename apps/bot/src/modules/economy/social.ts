import { EmbedBuilder, SlashCommandBuilder, type ChatInputCommandInteraction } from "discord.js";
import type { BotContext, SlashCommand } from "../../core/types.js";
import {
  COOKIE_EMOJI,
  DAILY_COOLDOWN_MS,
  ensureEconomyUser,
  formatRemaining,
  formatTuc,
  LUCK_EMOJI,
  replySafe,
  SOCIAL_COOLDOWN_MS,
  STREAK_EMOJI,
  trackChecklist,
  TUC_NAME,
} from "./helpers.js";

export const cookieCommand: SlashCommand = {
  name: "cookie",
  description: "Send a daily cookie to a friend (+50 TUC for you, +100 TUC for them)",
  moduleId: "economy",
  toJSON() {
    return new SlashCommandBuilder()
      .setName(this.name)
      .setDescription(this.description)
      .addUserOption((o) => o.setName("user").setDescription("Friend to give a cookie").setRequired(true))
      .toJSON();
  },
  async execute(interaction: ChatInputCommandInteraction, ctx: BotContext) {
    const target = interaction.options.getUser("user", true);
    if (target.bot || target.id === interaction.user.id) {
      await interaction.reply({ content: "🍪 Pick another real user to share a cookie with!", ephemeral: true });
      return;
    }

    await interaction.deferReply();
    const sender = await ensureEconomyUser(ctx, interaction.user.id, interaction.user.username);
    const now = Date.now();
    const lastMs = sender.cookieSentAt?.getTime() ?? 0;
    if (lastMs > 0 && now - lastMs < DAILY_COOLDOWN_MS) {
      await replySafe(interaction, {
        content: `${COOKIE_EMOJI} You already gave your cookie today! Next cookie ready in **${formatRemaining(DAILY_COOLDOWN_MS - (now - lastMs))}**.`,
      });
      return;
    }

    await ensureEconomyUser(ctx, target.id, target.username);
    await ctx.prisma.$transaction([
      ctx.prisma.user.update({
        where: { id: interaction.user.id },
        data: { coins: { increment: 50 }, cookieSentAt: new Date(now) },
      }),
      ctx.prisma.user.update({
        where: { id: target.id },
        data: { coins: { increment: 100 }, cookiesReceived: { increment: 1 } },
      }),
    ]);
    trackChecklist(ctx, interaction.user.id, "cookie");

    await replySafe(interaction, {
      embeds: [
        new EmbedBuilder()
          .setTitle("🍪 Cookie Delivered!")
          .setColor(0xf59e0b)
          .setDescription(`<@${interaction.user.id}> gave **${target.username}** a ${COOKIE_EMOJI}!\nYou got **+50 ${TUC_NAME}** & they got **+100 ${TUC_NAME}**!`),
      ],
    });
  },
};

async function runLuckAction(interaction: ChatInputCommandInteraction, ctx: BotContext, mode: "pray" | "curse") {
  const target = interaction.options.getUser("user") ?? interaction.user;
  if (target.bot) {
    await interaction.reply({ content: "❌ Bots are immune to prayers and curses.", ephemeral: true });
    return;
  }
  if (mode === "curse" && target.id === interaction.user.id) {
    await interaction.reply({ content: "❌ Pick someone else to curse!", ephemeral: true });
    return;
  }

  await interaction.deferReply();
  const actor = await ensureEconomyUser(ctx, interaction.user.id, interaction.user.username);
  const now = Date.now();
  const lastMs = actor.prayCursedAt?.getTime() ?? 0;
  if (lastMs > 0 && now - lastMs < SOCIAL_COOLDOWN_MS) {
    await replySafe(interaction, {
      content: `🔮 Cooldown active — try again in **${formatRemaining(SOCIAL_COOLDOWN_MS - (now - lastMs))}**.`,
    });
    return;
  }

  await ensureEconomyUser(ctx, target.id, target.username);
  await ctx.prisma.user.update({
    where: { id: interaction.user.id },
    data: { prayCursedAt: new Date(now), ...(mode === "pray" ? { coins: { increment: 15 } } : {}) },
  });
  const updatedTarget = await ctx.prisma.user.update({
    where: { id: target.id },
    data: { luckPoints: { increment: mode === "pray" ? 1 : -1 } },
  });
  trackChecklist(ctx, interaction.user.id, "social");

  const desc =
    mode === "pray"
      ? `🙏 **${interaction.user.username}** prayed for ${target.id === interaction.user.id ? "themselves" : `<@${target.id}>`}!\n${LUCK_EMOJI} Lucky Points: **${updatedTarget.luckPoints}** (+15 ${TUC_NAME} blessing).`
      : `💀 **${interaction.user.username}** placed a Turtle curse on <@${target.id}>!\n${LUCK_EMOJI} Their Lucky Points dropped to **${updatedTarget.luckPoints}**.`;

  await replySafe(interaction, {
    embeds: [
      new EmbedBuilder()
        .setTitle(mode === "pray" ? "🙏 Turtle Shrine Prayer" : "💀 Turtle Hex!")
        .setColor(mode === "pray" ? 0x38bdf8 : 0x7c3aed)
        .setDescription(desc),
    ],
  });
}

export const prayCommand: SlashCommand = {
  name: "pray",
  description: "Pray to the Turtle RNG shrine for +1 Luck and a small TUC blessing",
  moduleId: "economy",
  toJSON() {
    return new SlashCommandBuilder()
      .setName(this.name)
      .setDescription(this.description)
      .addUserOption((o) => o.setName("user").setDescription("Friend to bless (defaults to you)").setRequired(false))
      .toJSON();
  },
  async execute(interaction, ctx) {
    await runLuckAction(interaction, ctx, "pray");
  },
};

export const curseCommand: SlashCommand = {
  name: "curse",
  description: "Curse another player with -1 Luck for fun",
  moduleId: "economy",
  toJSON() {
    return new SlashCommandBuilder()
      .setName(this.name)
      .setDescription(this.description)
      .addUserOption((o) => o.setName("user").setDescription("User to curse").setRequired(true))
      .toJSON();
  },
  async execute(interaction, ctx) {
    await runLuckAction(interaction, ctx, "curse");
  },
};

export const lbCommand: SlashCommand = {
  name: "lb",
  description: "View Top 10 richest TUC players, streaks, cookies, or luck",
  moduleId: "economy",
  toJSON() {
    return new SlashCommandBuilder()
      .setName(this.name)
      .setDescription(this.description)
      .addStringOption((o) =>
        o
          .setName("category")
          .setDescription("Leaderboard ranking")
          .addChoices(
            { name: "🪙 Richest (TUC)", value: "coins" },
            { name: "🔥 Daily Streak", value: "streak" },
            { name: "🍪 Cookies", value: "cookies" },
            { name: "🍀 Luck Points", value: "luck" },
          )
          .setRequired(false),
      )
      .toJSON();
  },
  async execute(interaction: ChatInputCommandInteraction, ctx: BotContext) {
    await interaction.deferReply();
    const cat = interaction.options.getString("category") ?? "coins";
    const orderBy =
      cat === "streak"
        ? { tucDailyStreak: "desc" as const }
        : cat === "cookies"
          ? { cookiesReceived: "desc" as const }
          : cat === "luck"
            ? { luckPoints: "desc" as const }
            : { coins: "desc" as const };

    const top = await ctx.prisma.user.findMany({ orderBy, take: 10 });
    const lines = top.map((u, idx) => {
      const medal = idx === 0 ? "🥇" : idx === 1 ? "🥈" : idx === 2 ? "🥉" : `\`#${idx + 1}\``;
      const val =
        cat === "streak"
          ? `${STREAK_EMOJI} **${u.tucDailyStreak}** days`
          : cat === "cookies"
            ? `${COOKIE_EMOJI} **${u.cookiesReceived}**`
            : cat === "luck"
              ? `${LUCK_EMOJI} **${u.luckPoints}**`
              : formatTuc(u.coins);
      return `${medal} **${u.username}** — ${val}`;
    });

    const titleMap: Record<string, string> = {
      coins: `🪙 Richest ${TUC_NAME} Holders`,
      streak: "🔥 Highest Daily Streaks",
      cookies: "🍪 Most Cookies Received",
      luck: "🍀 Luckiest Players",
    };

    await replySafe(interaction, {
      embeds: [
        new EmbedBuilder()
          .setTitle(titleMap[cat] ?? `🪙 ${TUC_NAME} Leaderboard`)
          .setColor(0xfacc15)
          .setDescription(lines.join("\n") || "No economy data yet — claim `/daily` to take `#1`!"),
      ],
    });
  },
};
