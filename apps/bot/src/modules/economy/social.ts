import { EmbedBuilder, SlashCommandBuilder, type ChatInputCommandInteraction, type User } from "discord.js";
import type { BotContext, SlashCommand } from "../../core/types.js";
import {
  COOKIE_EMOJI,
  DAILY_COOLDOWN_MS,
  econInvDeferred,
  type EconInvocation,
  ensureEconomyUser,
  formatRemaining,
  formatTuc,
  LUCK_EMOJI,
  SOCIAL_COOLDOWN_MS,
  STREAK_EMOJI,
  trackChecklist,
  TUC_NAME,
} from "./helpers.js";

/** Shared cookie sender used by /cookie and `tuc cookie @user`. */
export async function runCookie(ctx: BotContext, inv: EconInvocation, target: User) {
  if (target.bot || target.id === inv.user.id) {
    await inv.reply({ content: "🍪 Pick another real user to share a cookie with!", ephemeral: true });
    return;
  }

  const sender = await ensureEconomyUser(ctx, inv.user.id, inv.user.username);
  const now = Date.now();
  const lastMs = sender.cookieSentAt?.getTime() ?? 0;
  if (lastMs > 0 && now - lastMs < DAILY_COOLDOWN_MS) {
    await inv.reply({
      content: `${COOKIE_EMOJI} You already gave your cookie today! Next cookie ready in **${formatRemaining(DAILY_COOLDOWN_MS - (now - lastMs))}**.`,
    });
    return;
  }

  await ensureEconomyUser(ctx, target.id, target.username);
  await ctx.prisma.$transaction([
    ctx.prisma.user.update({
      where: { id: inv.user.id },
      data: { coins: { increment: 50 }, cookieSentAt: new Date(now) },
    }),
    ctx.prisma.user.update({
      where: { id: target.id },
      data: { coins: { increment: 100 }, cookiesReceived: { increment: 1 } },
    }),
  ]);
  trackChecklist(ctx, inv.user.id, "cookie");

  await inv.reply({
    embeds: [
      new EmbedBuilder()
        .setTitle("🍪 Cookie Delivered!")
        .setColor(0xf59e0b)
        .setDescription(`<@${inv.user.id}> gave **${target.username}** a ${COOKIE_EMOJI}!\nYou got **+50 ${TUC_NAME}** & they got **+100 ${TUC_NAME}**!`),
    ],
  });
}

/** Shared pray/curse handler used by /pray, /curse, `tuc pray`, and `tuc curse`. */
export async function runLuckAction(ctx: BotContext, inv: EconInvocation, target: User, mode: "pray" | "curse") {
  if (target.bot) {
    await inv.reply({ content: "❌ Bots are immune to prayers and curses.", ephemeral: true });
    return;
  }
  if (mode === "curse" && target.id === inv.user.id) {
    await inv.reply({ content: "❌ Pick someone else to curse!", ephemeral: true });
    return;
  }

  const actor = await ensureEconomyUser(ctx, inv.user.id, inv.user.username);
  const now = Date.now();
  const lastMs = actor.prayCursedAt?.getTime() ?? 0;
  if (lastMs > 0 && now - lastMs < SOCIAL_COOLDOWN_MS) {
    await inv.reply({
      content: `🔮 Cooldown active — try again in **${formatRemaining(SOCIAL_COOLDOWN_MS - (now - lastMs))}**.`,
    });
    return;
  }

  await ensureEconomyUser(ctx, target.id, target.username);
  await ctx.prisma.user.update({
    where: { id: inv.user.id },
    data: { prayCursedAt: new Date(now), ...(mode === "pray" ? { coins: { increment: 15 } } : {}) },
  });
  const updatedTarget = await ctx.prisma.user.update({
    where: { id: target.id },
    data: { luckPoints: { increment: mode === "pray" ? 1 : -1 } },
  });
  trackChecklist(ctx, inv.user.id, "social");

  const desc =
    mode === "pray"
      ? `🙏 **${inv.user.username}** prayed for ${target.id === inv.user.id ? "themselves" : `<@${target.id}>`}!\n${LUCK_EMOJI} Lucky Points: **${updatedTarget.luckPoints}** (+15 ${TUC_NAME} blessing).`
      : `💀 **${inv.user.username}** placed a Turtle curse on <@${target.id}>!\n${LUCK_EMOJI} Their Lucky Points dropped to **${updatedTarget.luckPoints}**.`;

  await inv.reply({
    embeds: [
      new EmbedBuilder()
        .setTitle(mode === "pray" ? "🙏 Turtle Shrine Prayer" : "💀 Turtle Hex!")
        .setColor(mode === "pray" ? 0x38bdf8 : 0x7c3aed)
        .setDescription(desc),
    ],
  });
}

/** Shared Top 10 leaderboard handler used by /lb and `tuc lb` / `tuc top`. */
export async function runLeaderboard(ctx: BotContext, inv: EconInvocation, cat = "coins") {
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

  await inv.reply({
    embeds: [
      new EmbedBuilder()
        .setTitle(titleMap[cat] ?? `🪙 ${TUC_NAME} Leaderboard`)
        .setColor(0xfacc15)
        .setDescription(lines.join("\n") || "No economy data yet — claim `/daily` to take `#1`!"),
    ],
  });
}

export const cookieCommand: SlashCommand = {
  name: "cookie",
  description: "Send a daily cookie to a friend (+50 TUC you, +100 TUC them)",
  moduleId: "economy",
  toJSON() {
    return new SlashCommandBuilder()
      .setName(this.name)
      .setDescription(this.description)
      .addUserOption((o) => o.setName("user").setDescription("Friend to give a cookie").setRequired(true))
      .toJSON();
  },
  async execute(interaction: ChatInputCommandInteraction, ctx: BotContext) {
    const inv = await econInvDeferred(interaction);
    await runCookie(ctx, inv, interaction.options.getUser("user", true));
  },
};

export const prayCommand: SlashCommand = {
  name: "pray",
  description: "Pray to the Turtle RNG shrine for +1 Luck and +15 TUC",
  moduleId: "economy",
  toJSON() {
    return new SlashCommandBuilder()
      .setName(this.name)
      .setDescription(this.description)
      .addUserOption((o) => o.setName("user").setDescription("Friend to bless (defaults to you)").setRequired(false))
      .toJSON();
  },
  async execute(interaction, ctx) {
    const inv = await econInvDeferred(interaction);
    await runLuckAction(ctx, inv, interaction.options.getUser("user") ?? interaction.user, "pray");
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
    const inv = await econInvDeferred(interaction);
    await runLuckAction(ctx, inv, interaction.options.getUser("user", true), "curse");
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
    const inv = await econInvDeferred(interaction);
    await runLeaderboard(ctx, inv, interaction.options.getString("category") ?? "coins");
  },
};
