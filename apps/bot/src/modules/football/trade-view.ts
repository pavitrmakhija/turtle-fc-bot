import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
} from "discord.js";
import type { BotContext } from "../../core/types.js";

/** Loads a Trade along with both traders and all offered cards. */
export async function loadTradeWithItems(ctx: BotContext, tradeId: string) {
  return ctx.prisma.trade.findUnique({
    where: { id: tradeId },
    include: {
      initiator: true,
      target: true,
      items: {
        include: { userPlayer: { include: { player: true } } },
      },
    },
  });
}

/** Builds the interactive FootDex-style trade embed and action buttons. */
export function buildTradeView(
  trade: NonNullable<Awaited<ReturnType<typeof loadTradeWithItems>>>,
) {
  const initItems = trade.items.filter((i) => i.ownerId === trade.initiatorId);
  const targItems = trade.items.filter((i) => i.ownerId === trade.targetId);

  const fmtList = (list: typeof initItems) =>
    list.length > 0
      ? list
          .map((i) => {
            const p = i.userPlayer.player;
            return `• **${p.name}** (\`${p.overall} ${p.exactPos}\` • ${p.club})`;
          })
          .join("\n")
      : "*Nothing offered yet*";

  const statusText =
    trade.status === "COMPLETED"
      ? "✅ **Trade Completed!** Players swapped."
      : trade.status === "CANCELLED"
        ? "❌ **Trade Cancelled.**"
        : trade.status === "EXPIRED"
          ? "⏱️ **Trade Expired.**"
          : "Use **Add / Remove Cards** to adjust your offer, then both players press **Confirm Trade**.";

  const embed = new EmbedBuilder()
    .setTitle(`🤝 Player Trade — ${trade.initiator.username} ⇄ ${trade.target.username}`)
    .setColor(
      trade.status === "COMPLETED"
        ? 0x2ecc71
        : trade.status === "CANCELLED"
          ? 0xe74c3c
          : 0x3498db,
    )
    .setDescription(statusText)
    .addFields(
      {
        name: `${trade.initiatorConfirmed ? "✅" : "⏳"} ${trade.initiator.username}'s Offer`,
        value: fmtList(initItems),
        inline: true,
      },
      {
        name: `${trade.targetConfirmed ? "✅" : "⏳"} ${trade.target.username}'s Offer`,
        value: fmtList(targItems),
        inline: true,
      },
    );

  const closed = trade.status !== "PENDING";
  const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId(`football:trade:edit:${trade.id}`)
      .setLabel("Add / Remove Cards")
      .setStyle(ButtonStyle.Primary)
      .setDisabled(closed),
    new ButtonBuilder()
      .setCustomId(`football:trade:confirm:${trade.id}`)
      .setLabel("Confirm Trade")
      .setStyle(ButtonStyle.Success)
      .setDisabled(closed),
    new ButtonBuilder()
      .setCustomId(`football:trade:cancel:${trade.id}`)
      .setLabel("Cancel")
      .setStyle(ButtonStyle.Danger)
      .setDisabled(closed),
  );

  return { embed, components: closed ? [] : [row] };
}
