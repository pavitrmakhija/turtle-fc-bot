import {
  ActionRowBuilder,
  SlashCommandBuilder,
  StringSelectMenuBuilder,
  type ButtonInteraction,
  type StringSelectMenuInteraction,
} from "discord.js";
import type { BotContext, SlashCommand } from "../../core/types.js";
import { ensureUser } from "../../core/user-service.js";
import { recordTaskEvent } from "./tasks.js";
import { buildTradeView, loadTradeWithItems } from "./trade-view.js";

const TRADE_TTL_MS = 5 * 60 * 1000;

export const tradeCommand: SlashCommand = {
  name: "trade",
  description: "Start a multi-card player trade with another user",
  moduleId: "football",
  toJSON() {
    return new SlashCommandBuilder()
      .setName(this.name)
      .setDescription(this.description)
      .addUserOption((o) => o.setName("user").setDescription("User to trade with").setRequired(true))
      .toJSON();
  },
  async execute(interaction, ctx) {
    if (!interaction.guild) {
      await interaction.reply({ content: "Trades can only be started in a server.", ephemeral: true });
      return;
    }
    const target = interaction.options.getUser("user", true);
    if (target.bot || target.id === interaction.user.id) {
      await interaction.reply({ content: "❌ Choose another human user to trade with.", ephemeral: true });
      return;
    }

    await ensureUser(ctx.prisma, interaction.user.id, interaction.user.username);
    await ensureUser(ctx.prisma, target.id, target.username);

    const created = await ctx.prisma.trade.create({
      data: {
        guildId: interaction.guild.id,
        channelId: interaction.channelId,
        initiatorId: interaction.user.id,
        targetId: target.id,
        expiresAt: new Date(Date.now() + TRADE_TTL_MS),
      },
    });

    const full = await loadTradeWithItems(ctx, created.id);
    if (!full) return;

    const view = buildTradeView(full);
    const msg = await interaction.reply({
      content: `<@${target.id}>, **${interaction.user.username}** wants to trade with you!`,
      embeds: [view.embed],
      components: view.components,
      fetchReply: true,
    });

    await ctx.prisma.trade.update({
      where: { id: created.id },
      data: { messageId: msg.id },
    });
  },
};

export async function handleTradeButton(
  interaction: ButtonInteraction,
  ctx: BotContext,
): Promise<boolean> {
  if (!interaction.customId.startsWith("football:trade:")) return false;
  const [, , action, tradeId] = interaction.customId.split(":");
  if (!tradeId) return true;

  const trade = await loadTradeWithItems(ctx, tradeId);
  if (!trade) {
    await interaction.reply({ content: "❌ Trade not found.", ephemeral: true });
    return true;
  }

  const uid = interaction.user.id;
  if (uid !== trade.initiatorId && uid !== trade.targetId) {
    await interaction.reply({ content: "❌ Only the two traders can interact with this trade.", ephemeral: true });
    return true;
  }

  if (trade.status !== "PENDING" || Date.now() > trade.expiresAt.getTime()) {
    if (trade.status === "PENDING") {
      await ctx.prisma.trade.update({ where: { id: tradeId }, data: { status: "EXPIRED" } });
    }
    await interaction.reply({ content: "⏱️ This trade is no longer active.", ephemeral: true });
    return true;
  }

  if (action === "cancel") {
    await ctx.prisma.trade.update({ where: { id: tradeId }, data: { status: "CANCELLED" } });
    const updated = await loadTradeWithItems(ctx, tradeId);
    if (updated) {
      const view = buildTradeView(updated);
      await interaction.update({ embeds: [view.embed], components: view.components });
    }
    return true;
  }

  if (action === "edit") {
    const owned = await ctx.prisma.userPlayer.findMany({
      where: { userId: uid, squadSlot: null },
      include: { player: true },
      orderBy: { player: { overall: "desc" } },
      take: 25,
    });

    if (owned.length === 0) {
      await interaction.reply({
        content: "❌ You have no untraded cards outside your active `/draft` squad. Remove a player from `/draft` first if you want to trade them.",
        ephemeral: true,
      });
      return true;
    }

    const currentlySelected = new Set(
      trade.items.filter((i) => i.ownerId === uid).map((i) => i.userPlayerId),
    );

    const select = new StringSelectMenuBuilder()
      .setCustomId(`football:trade:select:${tradeId}:${uid}`)
      .setPlaceholder("Select cards to include in your trade offer")
      .setMinValues(0)
      .setMaxValues(Math.min(10, owned.length))
      .addOptions(
        owned.map((card) => ({
          label: `${card.player.name} (${card.player.overall} ${card.player.exactPos})`,
          description: `${card.player.club} • ${card.player.playStyle}`,
          value: card.id,
          default: currentlySelected.has(card.id),
        })),
      );

    await interaction.reply({
      content: "Pick the cards you want to offer (changing your offer resets both confirmations):",
      components: [new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(select)],
      ephemeral: true,
    });
    return true;
  }

  if (action === "confirm") {
    const isInitiator = uid === trade.initiatorId;
    const nextInit = isInitiator ? !trade.initiatorConfirmed : trade.initiatorConfirmed;
    const nextTarg = !isInitiator ? !trade.targetConfirmed : trade.targetConfirmed;

    if (nextInit && nextTarg) {
      if (trade.items.length === 0) {
        await interaction.reply({ content: "❌ At least one card must be offered to complete a trade.", ephemeral: true });
        return true;
      }

      try {
        await ctx.prisma.$transaction(async (tx) => {
          const fresh = await tx.trade.findUniqueOrThrow({
            where: { id: tradeId },
            include: { items: { include: { userPlayer: true } } },
          });
          if (fresh.status !== "PENDING") {
            throw new Error("Trade is no longer pending.");
          }
          for (const item of fresh.items) {
            if (item.userPlayer.userId !== item.ownerId) {
              throw new Error("A card in this trade changed ownership.");
            }
            const recipient = item.ownerId === fresh.initiatorId ? fresh.targetId : fresh.initiatorId;
            await tx.userPlayer.update({
              where: { id: item.userPlayerId },
              data: { userId: recipient, obtainedVia: "TRADE" },
            });
          }
          await tx.trade.update({
            where: { id: tradeId },
            data: {
              initiatorConfirmed: true,
              targetConfirmed: true,
              status: "COMPLETED",
            },
          });
        });
        await Promise.all([
          recordTaskEvent(ctx.prisma, trade.initiatorId, "trade"),
          recordTaskEvent(ctx.prisma, trade.targetId, "trade"),
        ]);
      } catch (err) {
        await ctx.prisma.trade.update({ where: { id: tradeId }, data: { status: "CANCELLED" } });
        await interaction.reply({ content: `❌ Trade failed: ${(err as Error).message}`, ephemeral: true });
        return true;
      }
    } else {
      await ctx.prisma.trade.update({
        where: { id: tradeId },
        data: { initiatorConfirmed: nextInit, targetConfirmed: nextTarg },
      });
    }

    const refreshed = await loadTradeWithItems(ctx, tradeId);
    if (refreshed) {
      const view = buildTradeView(refreshed);
      await interaction.update({ embeds: [view.embed], components: view.components });
    }
    return true;
  }

  return false;
}

export async function handleTradeSelect(
  interaction: StringSelectMenuInteraction,
  ctx: BotContext,
): Promise<boolean> {
  if (!interaction.customId.startsWith("football:trade:select:")) return false;
  const [, , , tradeId, uid] = interaction.customId.split(":");
  if (!tradeId || uid !== interaction.user.id) return true;

  const selectedIds = interaction.values;
  await ctx.prisma.$transaction(async (tx) => {
    await tx.tradeItem.deleteMany({ where: { tradeId, ownerId: uid } });
    if (selectedIds.length > 0) {
      await tx.tradeItem.createMany({
        data: selectedIds.map((userPlayerId) => ({ tradeId, ownerId: uid, userPlayerId })),
      });
    }
    await tx.trade.update({
      where: { id: tradeId },
      data: { initiatorConfirmed: false, targetConfirmed: false },
    });
  });

  const refreshed = await loadTradeWithItems(ctx, tradeId);
  if (refreshed && refreshed.messageId && interaction.channel?.isTextBased()) {
    const msg = await interaction.channel.messages.fetch(refreshed.messageId).catch(() => null);
    if (msg) {
      const view = buildTradeView(refreshed);
      await msg.edit({ embeds: [view.embed], components: view.components }).catch(() => undefined);
    }
  }

  await interaction.update({
    content: `✅ Updated your trade offer (**${selectedIds.length}** card(s) offered).`,
    components: [],
  });
  return true;
}
