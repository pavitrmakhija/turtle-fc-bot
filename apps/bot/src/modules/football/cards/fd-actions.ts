import { ChannelType, EmbedBuilder, type ChatInputCommandInteraction } from "discord.js";
import type { BotContext } from "../../../core/types.js";
import { ensureUser } from "../../../core/user-service.js";
import { buildPlayerCardEmbed } from "../embeds.js";
import { spawnSpecificPlayer } from "../spawns.js";
import { getDailyPeriodKey, getWeeklyPeriodKey } from "../tasks.js";
import { MAX_UPGRADE_LEVEL, getUpgradeCost } from "./fd-helpers.js";

const DAY_MS = 24 * 60 * 60 * 1000;
const WEEK_MS = 7 * DAY_MS;

export async function handleFdInfo(interaction: ChatInputCommandInteraction, ctx: BotContext) {
  const cardId = interaction.options.getString("card", true);
  const card = await ctx.prisma.userPlayer.findUnique({
    where: { id: cardId },
    include: { player: true, user: true, squadSlot: true },
  });
  if (!card) {
    await interaction.reply({ content: "❌ Card not found.", ephemeral: true });
    return;
  }

  const effOvr = card.player.overall + card.upgradeLevel;
  const sub =
    `Owner: **${card.user.username}** • Effective OVR: \`${effOvr}\` (+${card.upgradeLevel} trained)\n` +
    `Obtained via \`${card.obtainedVia}\` • ${card.isFavorite ? "⭐ Favorited" : "Not favorited"}${card.squadSlot ? " • In `/draft` XI" : ""}`;

  await interaction.reply({ embeds: [buildPlayerCardEmbed(card.player, sub)] });
}

export async function handleFdLast(interaction: ChatInputCommandInteraction, ctx: BotContext) {
  const target = interaction.options.getUser("user") ?? interaction.user;
  const last = await ctx.prisma.userPlayer.findFirst({
    where: { userId: target.id },
    include: { player: true },
    orderBy: { obtainedAt: "desc" },
  });
  if (!last) {
    await interaction.reply({ content: `*${target.username} hasn't obtained any cards yet.*`, ephemeral: true });
    return;
  }
  const ts = Math.floor(last.obtainedAt.getTime() / 1000);
  await interaction.reply({
    embeds: [
      buildPlayerCardEmbed(
        last.player,
        `Last obtained by **${target.username}** via \`${last.obtainedVia}\` (<t:${ts}:R>)`,
      ),
    ],
  });
}

export async function handleFdGive(interaction: ChatInputCommandInteraction, ctx: BotContext) {
  const recipient = interaction.options.getUser("user", true);
  if (recipient.bot || recipient.id === interaction.user.id) {
    await interaction.reply({ content: "❌ Choose another human user to gift this card to.", ephemeral: true });
    return;
  }
  const cardId = interaction.options.getString("card", true);
  const card = await ctx.prisma.userPlayer.findFirst({
    where: { id: cardId, userId: interaction.user.id },
    include: { player: true, squadSlot: true },
  });
  if (!card) {
    await interaction.reply({ content: "❌ Card not found in your inventory.", ephemeral: true });
    return;
  }
  if (card.squadSlot) {
    await interaction.reply({ content: "❌ Remove this player from `/draft` before giving them away.", ephemeral: true });
    return;
  }
  if (card.isFavorite) {
    await interaction.reply({ content: "⭐ Unfavorite this card with `/cards favorite` before gifting.", ephemeral: true });
    return;
  }

  await ensureUser(ctx.prisma, recipient.id, recipient.username);
  await ctx.prisma.userPlayer.update({
    where: { id: card.id },
    data: { userId: recipient.id, obtainedVia: "TRADE" },
  });

  await interaction.reply(`🎁 **${interaction.user.username}** gifted **${card.player.name}** (\`${card.player.overall} ${card.player.exactPos}\`) to <@${recipient.id}>!`);
}

export async function handleFdFavorite(interaction: ChatInputCommandInteraction, ctx: BotContext) {
  const cardId = interaction.options.getString("card", true);
  const card = await ctx.prisma.userPlayer.findFirst({
    where: { id: cardId, userId: interaction.user.id },
    include: { player: true },
  });
  if (!card) {
    await interaction.reply({ content: "❌ Card not found in your inventory.", ephemeral: true });
    return;
  }
  const next = !card.isFavorite;
  await ctx.prisma.userPlayer.update({ where: { id: card.id }, data: { isFavorite: next } });
  await interaction.reply(
    next
      ? `⭐ Marked **${card.player.name}** as a favorite (protected from quicksell/drop/give).`
      : `Removed **${card.player.name}** from favorites.`,
  );
}

export async function handleFdUpgrade(interaction: ChatInputCommandInteraction, ctx: BotContext) {
  const cardId = interaction.options.getString("card", true);
  const card = await ctx.prisma.userPlayer.findFirst({
    where: { id: cardId, userId: interaction.user.id },
    include: { player: true, user: true },
  });
  if (!card) {
    await interaction.reply({ content: "❌ Card not found in your inventory.", ephemeral: true });
    return;
  }
  if (card.upgradeLevel >= MAX_UPGRADE_LEVEL) {
    await interaction.reply({ content: `✅ **${card.player.name}** is already max trained (+${MAX_UPGRADE_LEVEL})!`, ephemeral: true });
    return;
  }

  const nextLevel = card.upgradeLevel + 1;
  const cost = getUpgradeCost(nextLevel);
  if (card.user.coins < cost) {
    await interaction.reply({
      content: `❌ Training **${card.player.name}** to **+${nextLevel}** costs \`${cost} Coins\` (Balance: \`${card.user.coins} Coins\`).`,
      ephemeral: true,
    });
    return;
  }

  const updated = await ctx.prisma.$transaction(async (tx) => {
    const freshUser = await tx.user.findUniqueOrThrow({ where: { id: interaction.user.id } });
    if (freshUser.coins < cost) throw new Error("Insufficient coins");
    await tx.user.update({ where: { id: interaction.user.id }, data: { coins: { decrement: cost } } });
    return tx.userPlayer.update({ where: { id: card.id }, data: { upgradeLevel: nextLevel } });
  });

  await interaction.reply(
    `⚡ Upgraded **${card.player.name}** to **Level +${updated.upgradeLevel}** (Effective OVR: \`${card.player.overall + updated.upgradeLevel}\`) for \`${cost} Coins\`!`,
  );
}

export async function handleFdTransfer(interaction: ChatInputCommandInteraction, ctx: BotContext) {
  const fromId = interaction.options.getString("from_card", true);
  const toId = interaction.options.getString("to_card", true);
  if (fromId === toId) {
    await interaction.reply({ content: "❌ Pick two different cards.", ephemeral: true });
    return;
  }

  const [fromCard, toCard] = await Promise.all([
    ctx.prisma.userPlayer.findFirst({ where: { id: fromId, userId: interaction.user.id }, include: { player: true } }),
    ctx.prisma.userPlayer.findFirst({ where: { id: toId, userId: interaction.user.id }, include: { player: true } }),
  ]);
  if (!fromCard || !toCard) {
    await interaction.reply({ content: "❌ One of those cards wasn't found in your inventory.", ephemeral: true });
    return;
  }
  if (fromCard.upgradeLevel <= 0) {
    await interaction.reply({ content: "❌ The source card has no training levels to transfer.", ephemeral: true });
    return;
  }

  const transferred = Math.min(MAX_UPGRADE_LEVEL, toCard.upgradeLevel + fromCard.upgradeLevel);
  await ctx.prisma.$transaction([
    ctx.prisma.userPlayer.update({ where: { id: fromCard.id }, data: { upgradeLevel: 0 } }),
    ctx.prisma.userPlayer.update({ where: { id: toCard.id }, data: { upgradeLevel: transferred } }),
  ]);

  await interaction.reply(
    `🔄 Transferred training from **${fromCard.player.name}** to **${toCard.player.name}** (**+${transferred}** OVR)!`,
  );
}

export async function handleFdDrop(interaction: ChatInputCommandInteraction, ctx: BotContext) {
  if (!interaction.channel || interaction.channel.type !== ChannelType.GuildText) {
    await interaction.reply({ content: "❌ Drops only work inside a server text channel.", ephemeral: true });
    return;
  }
  const cardId = interaction.options.getString("card", true);
  const card = await ctx.prisma.userPlayer.findFirst({
    where: { id: cardId, userId: interaction.user.id },
    include: { player: true, squadSlot: true },
  });
  if (!card) {
    await interaction.reply({ content: "❌ Card not found in your inventory.", ephemeral: true });
    return;
  }
  if (card.squadSlot) {
    await interaction.reply({ content: "❌ Remove this player from `/draft` before dropping.", ephemeral: true });
    return;
  }
  if (card.isFavorite) {
    await interaction.reply({ content: "⭐ Unfavorite this card before dropping it.", ephemeral: true });
    return;
  }

  await ctx.prisma.userPlayer.delete({ where: { id: card.id } });
  await spawnSpecificPlayer(
    interaction.channel,
    ctx,
    card.player,
    `🎁 ${interaction.user.username} dropped a footballer!`,
  );
  await interaction.reply({ content: `✅ Dropped **${card.player.name}** into <#${interaction.channel.id}>!`, ephemeral: true });
}

export async function handleFdCooldowns(interaction: ChatInputCommandInteraction, ctx: BotContext) {
  const user = await ensureUser(ctx.prisma, interaction.user.id, interaction.user.username);
  const now = Date.now();

  const dailyReadyAt = user.dailyClaimedAt ? user.dailyClaimedAt.getTime() + DAY_MS : 0;
  const weeklyReadyAt = user.weeklyClaimedAt ? user.weeklyClaimedAt.getTime() + WEEK_MS : 0;

  const fmt = (readyAt: number) =>
    now >= readyAt ? "🟢 **Ready now!**" : `⏳ Resets <t:${Math.floor(readyAt / 1000)}:R>`;

  const embed = new EmbedBuilder()
    .setTitle(`${interaction.user.username}'s Cooldowns`)
    .setColor(0x38bdf8)
    .addFields(
      { name: "Daily Pack (/daily)", value: fmt(dailyReadyAt), inline: true },
      { name: "Weekly Pack (/weekly)", value: fmt(weeklyReadyAt), inline: true },
      {
        name: "Active Task Periods",
        value: `Daily: \`${getDailyPeriodKey()}\` • Weekly: \`${getWeeklyPeriodKey()}\``,
        inline: false,
      },
    );

  await interaction.reply({ embeds: [embed], ephemeral: true });
}
