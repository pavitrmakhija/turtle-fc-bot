import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  SlashCommandBuilder,
  StringSelectMenuBuilder,
  type ButtonInteraction,
  type StringSelectMenuInteraction,
} from "discord.js";
import type { Position } from "@turtle/database";
import type { BotContext, SlashCommand } from "../../core/types.js";
import { searchPlayersForAutocomplete } from "./catalog.js";
import { buildPlayerCardEmbed } from "./embeds.js";

const PAGE_SIZE = 10;

type InvTab = "ALL" | Position;
type InvSort = "ovr" | "recent" | "level" | "fav";

function encodeState(userId: string, tab: InvTab, sort: InvSort, page: number): string {
  return `${userId}:${tab}:${sort}:${page}`;
}

async function renderInventoryView(
  ctx: BotContext,
  targetUserId: string,
  targetUsername: string,
  tab: InvTab,
  sort: InvSort,
  page: number,
) {
  const all = await ctx.prisma.userPlayer.findMany({
    where: {
      userId: targetUserId,
      ...(tab !== "ALL" ? { player: { position: tab } } : {}),
      ...(sort === "fav" ? { isFavorite: true } : {}),
    },
    include: { player: true, squadSlot: true },
  });

  const sorted = [...all].sort((a, b) => {
    if (sort === "recent") return b.obtainedAt.getTime() - a.obtainedAt.getTime();
    if (sort === "level") return b.upgradeLevel - a.upgradeLevel || b.player.overall - a.player.overall;
    return b.player.overall + b.upgradeLevel - (a.player.overall + a.upgradeLevel);
  });

  const totalPages = Math.max(1, Math.ceil(sorted.length / PAGE_SIZE));
  const safePage = Math.min(Math.max(0, page), totalPages - 1);
  const slice = sorted.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE);

  const lines =
    slice.length > 0
      ? slice.map((item, idx) => {
          const rank = safePage * PAGE_SIZE + idx + 1;
          const fav = item.isFavorite ? "⭐ " : "";
          const lvl = item.upgradeLevel > 0 ? `+${item.upgradeLevel}` : "";
          const xi = item.squadSlot ? " `[XI]`" : "";
          return `\`${String(rank).padStart(2, " ")}.\` ${fav}**${item.player.shortName}** — \`${item.player.overall}${lvl} ${item.player.exactPos}\` (${item.player.club})${xi}`;
        })
      : ["*No players in this tab yet.*"];

  const tabLabel = tab === "ALL" ? "All Positions" : tab;
  const sortLabel =
    sort === "recent" ? "Recent" : sort === "level" ? "Training Level" : sort === "fav" ? "Favorites" : "Overall";

  const embed = new EmbedBuilder()
    .setTitle(`${targetUsername}'s Squad Inventory`)
    .setColor(0x38bdf8)
    .setDescription(
      `**Tab:** \`${tabLabel}\` • **Sort:** \`${sortLabel}\` • **Cards:** \`${sorted.length}\`\n\n${lines.join("\n")}`,
    )
    .setFooter({ text: `Page ${safePage + 1}/${totalPages} • Use the tabs & dropdowns below` });

  const state = encodeState(targetUserId, tab, sort, safePage);

  // Row 1: Position Tabs
  const tabsRow = new ActionRowBuilder<ButtonBuilder>().addComponents(
    (["ALL", "FWD", "MID", "DEF", "GK"] as InvTab[]).map((t) =>
      new ButtonBuilder()
        .setCustomId(`football:inv:tab:${encodeState(targetUserId, t, sort, 0)}`)
        .setLabel(t === "ALL" ? "All" : t)
        .setStyle(t === tab ? ButtonStyle.Primary : ButtonStyle.Secondary),
    ),
  );

  // Row 2: Sort / View Select Menu
  const sortRow = new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
    new StringSelectMenuBuilder()
      .setCustomId(`football:inv:sort:${state}`)
      .setPlaceholder(`Sort / Filter: ${sortLabel}`)
      .addOptions(
        { label: "Highest Overall", value: "ovr", default: sort === "ovr" },
        { label: "Most Recently Obtained", value: "recent", default: sort === "recent" },
        { label: "Training Level (+OVR)", value: "level", default: sort === "level" },
        { label: "Favorites Only ⭐", value: "fav", default: sort === "fav" },
      ),
  );

  const components: Array<
    ActionRowBuilder<ButtonBuilder> | ActionRowBuilder<StringSelectMenuBuilder>
  > = [tabsRow, sortRow];

  // Row 3: Select a player from current tab to inspect their full card
  if (slice.length > 0) {
    const inspectRow = new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
      new StringSelectMenuBuilder()
        .setCustomId(`football:inv:inspect:${targetUserId}`)
        .setPlaceholder("Select a player to view full stats & PlayStyle...")
        .addOptions(
          slice.map((c) => {
            const lvl = c.upgradeLevel > 0 ? `+${c.upgradeLevel}` : "";
            return {
              label: `${c.player.name} (${c.player.overall}${lvl} ${c.player.exactPos})`,
              description: `${c.player.club} • ${c.player.playStyle} / ${c.player.trait}`,
              value: c.id,
            };
          }),
        ),
    );
    components.push(inspectRow);
  }

  // Row 4: Pagination
  const navRow = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId(`football:inv:page:${encodeState(targetUserId, tab, sort, safePage - 1)}`)
      .setLabel("◀ Prev")
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(safePage <= 0),
    new ButtonBuilder()
      .setCustomId(`football:inv:page:${encodeState(targetUserId, tab, sort, safePage + 1)}`)
      .setLabel("Next ▶")
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(safePage >= totalPages - 1),
  );
  components.push(navRow);

  return { embed, components };
}

export const inventoryCommand: SlashCommand = {
  name: "inventory",
  description: "Browse your collection with interactive position tabs and player selector",
  moduleId: "football",
  toJSON() {
    return new SlashCommandBuilder()
      .setName(this.name)
      .setDescription(this.description)
      .addUserOption((o) => o.setName("user").setDescription("User to inspect").setRequired(false))
      .toJSON();
  },
  async execute(interaction, ctx) {
    const target = interaction.options.getUser("user") ?? interaction.user;
    const { embed, components } = await renderInventoryView(
      ctx,
      target.id,
      target.username,
      "ALL",
      "ovr",
      0,
    );
    await interaction.reply({ embeds: [embed], components });
  },
};

export async function handleInventoryButton(
  interaction: ButtonInteraction,
  ctx: BotContext,
): Promise<boolean> {
  if (!interaction.customId.startsWith("football:inv:")) return false;
  const [, , kind, targetUserId, tabStr, sortStr, pageStr] = interaction.customId.split(":");
  if ((kind !== "tab" && kind !== "page") || !targetUserId) return false;

  const tab = (tabStr as InvTab) || "ALL";
  const sort = (sortStr as InvSort) || "ovr";
  const page = Number.parseInt(pageStr ?? "0", 10) || 0;

  const user = await ctx.prisma.user.findUnique({ where: { id: targetUserId } });
  const { embed, components } = await renderInventoryView(
    ctx,
    targetUserId,
    user?.username ?? "Manager",
    tab,
    sort,
    page,
  );
  await interaction.update({ embeds: [embed], components });
  return true;
}

export async function handleInventorySelect(
  interaction: StringSelectMenuInteraction,
  ctx: BotContext,
): Promise<boolean> {
  if (!interaction.customId.startsWith("football:inv:")) return false;
  const [, , kind, targetUserId, tabStr] = interaction.customId.split(":");
  if (!targetUserId) return true;

  if (kind === "sort") {
    const tab = (tabStr as InvTab) || "ALL";
    const sort = (interaction.values[0] as InvSort) || "ovr";
    const user = await ctx.prisma.user.findUnique({ where: { id: targetUserId } });
    const { embed, components } = await renderInventoryView(
      ctx,
      targetUserId,
      user?.username ?? "Manager",
      tab,
      sort,
      0,
    );
    await interaction.update({ embeds: [embed], components });
    return true;
  }

  if (kind === "inspect") {
    const cardId = interaction.values[0];
    if (!cardId) return true;
    const card = await ctx.prisma.userPlayer.findUnique({
      where: { id: cardId },
      include: { player: true, user: true, squadSlot: true },
    });
    if (!card) {
      await interaction.reply({ content: "❌ Card no longer exists.", ephemeral: true });
      return true;
    }
    const effOvr = card.player.overall + card.upgradeLevel;
    const sub =
      `Owner: **${card.user.username}** • Effective OVR: \`${effOvr}\`${card.upgradeLevel > 0 ? ` (+${card.upgradeLevel})` : ""}` +
      `${card.isFavorite ? " • ⭐ Favorited" : ""}${card.squadSlot ? " • In `/draft` XI" : ""}`;
    await interaction.reply({
      embeds: [buildPlayerCardEmbed(card.player, sub)],
      ephemeral: true,
    });
    return true;
  }

  return false;
}

export const playerCommand: SlashCommand = {
  name: "player",
  description: "Inspect a footballer's stats, PlayStyle, and Trait",
  moduleId: "football",
  toJSON() {
    return new SlashCommandBuilder()
      .setName(this.name)
      .setDescription(this.description)
      .addStringOption((o) =>
        o.setName("name").setDescription("Player name").setAutocomplete(true).setRequired(true),
      )
      .toJSON();
  },
  async autocomplete(interaction, ctx) {
    const matches = await searchPlayersForAutocomplete(
      ctx.prisma,
      interaction.options.getFocused(),
    );
    await interaction.respond(
      matches.map((p) => ({
        name: `${p.name} (${p.overall} ${p.exactPos} — ${p.club})`,
        value: p.slug,
      })),
    );
  },
  async execute(interaction, ctx) {
    const query = interaction.options.getString("name", true).trim();
    const player = await ctx.prisma.player.findFirst({
      where: {
        OR: [
          { slug: query },
          { name: { equals: query, mode: "insensitive" } },
          { shortName: { equals: query, mode: "insensitive" } },
        ],
      },
    });
    if (!player) {
      await interaction.reply({ content: `❌ Couldn't find player \`${query}\`.`, ephemeral: true });
      return;
    }
    await interaction.reply({ embeds: [buildPlayerCardEmbed(player)] });
  },
};
