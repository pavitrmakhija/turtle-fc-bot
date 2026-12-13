import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  SlashCommandBuilder,
  type ButtonInteraction,
  type ChatInputCommandInteraction,
} from "discord.js";
import type { Manager, Player } from "@turtle/database";
import {
  VERIFIED_FOOTBALL_GIFS,
  fetchPlayerHighlightGif,
} from "../../core/tenor-gifs.js";
import type { BotContext, SlashCommand } from "../../core/types.js";
import { ensureUser } from "../../core/user-service.js";
import { buildPackEmbed } from "./embeds.js";

export type ShopPackId = "silver" | "gold" | "rare" | "ultra_rare";

export interface ShopPackDef {
  id: ShopPackId;
  name: string;
  price: number;
  count: number;
  minOvr: number;
  maxOvr: number;
  guaranteeMinOvr: number;
  guaranteeCount: number;
  managerChance: number;
  description: string;
}

export const SHOP_PACKS: Record<ShopPackId, ShopPackDef> = {
  silver: {
    id: "silver",
    name: "Silver Pack",
    price: 750,
    count: 3,
    minOvr: 70,
    maxOvr: 83,
    guaranteeMinOvr: 78,
    guaranteeCount: 1,
    managerChance: 0.15,
    description: "3 players (70–83 OVR, 1x 78+)",
  },
  gold: {
    id: "gold",
    name: "Gold Pack",
    price: 1800,
    count: 4,
    minOvr: 80,
    maxOvr: 88,
    guaranteeMinOvr: 84,
    guaranteeCount: 1,
    managerChance: 0.3,
    description: "4 players (80–88 OVR, 1x 84+)",
  },
  rare: {
    id: "rare",
    name: "Rare Pack",
    price: 3500,
    count: 5,
    minOvr: 83,
    maxOvr: 92,
    guaranteeMinOvr: 87,
    guaranteeCount: 2,
    managerChance: 0.55,
    description: "5 players (83–92 OVR, 2x 87+)",
  },
  ultra_rare: {
    id: "ultra_rare",
    name: "Ultra Rare Pack",
    price: 7500,
    count: 5,
    minOvr: 87,
    maxOvr: 99,
    guaranteeMinOvr: 90,
    guaranteeCount: 2,
    managerChance: 1.0,
    description: "5 elite players (87+ OVR, 2x 90+, 100% Manager)",
  },
};

/** Computes quicksell value for a card based on Overall rating. */
export function getQuicksellValue(overall: number): number {
  if (overall >= 93) return 500;
  if (overall >= 89) return 300;
  if (overall >= 85) return 180;
  if (overall >= 80) return 100;
  return 50;
}

async function rollPoolPlayer(
  ctx: BotContext,
  minOvr: number,
  maxOvr: number,
): Promise<Player | null> {
  const pool = await ctx.prisma.player.findMany({
    where: { overall: { gte: minOvr, lte: maxOvr } },
  });
  if (pool.length > 0) {
    return pool[Math.floor(Math.random() * pool.length)] ?? null;
  }
  const fallback = await ctx.prisma.player.findMany({ orderBy: { overall: "desc" }, take: 30 });
  return fallback[Math.floor(Math.random() * fallback.length)] ?? null;
}

async function purchaseShopPack(
  ctx: BotContext,
  userId: string,
  username: string,
  packId: ShopPackId,
): Promise<
  | { ok: false; message: string }
  | { ok: true; pack: ShopPackDef; players: Player[]; manager: Manager | null; newBalance: number; gifUrl: string }
> {
  const pack = SHOP_PACKS[packId];
  const user = await ensureUser(ctx.prisma, userId, username);
  if (user.coins < pack.price) {
    return {
      ok: false,
      message: `❌ You need \`${pack.price.toLocaleString()} Coins\` for a **${pack.name}** (Balance: \`${user.coins.toLocaleString()} Coins\`). Check \`/tasks\` to earn more!`,
    };
  }

  const rolled: Player[] = [];
  for (let i = 0; i < pack.count; i++) {
    const min = i < pack.guaranteeCount ? pack.guaranteeMinOvr : pack.minOvr;
    const p = await rollPoolPlayer(ctx, min, pack.maxOvr);
    if (p) rolled.push(p);
  }
  if (rolled.length === 0) {
    return { ok: false, message: "❌ No players available in the catalog." };
  }

  let bonusManager: Manager | null = null;
  if (Math.random() < pack.managerChance) {
    const mgrs = await ctx.prisma.manager.findMany();
    if (mgrs.length > 0) {
      bonusManager = mgrs[Math.floor(Math.random() * mgrs.length)] ?? null;
    }
  }

  const updatedUser = await ctx.prisma.$transaction(async (tx) => {
    const fresh = await tx.user.findUniqueOrThrow({ where: { id: userId } });
    if (fresh.coins < pack.price) {
      throw new Error("Insufficient coins");
    }
    const u = await tx.user.update({
      where: { id: userId },
      data: { coins: { decrement: pack.price } },
    });
    await tx.userPlayer.createMany({
      data: rolled.map((p) => ({ userId, playerId: p.id, obtainedVia: "DAILY" })),
    });
    if (bonusManager) {
      await tx.userManager.upsert({
        where: { userId_managerId: { userId, managerId: bonusManager.id } },
        update: {},
        create: { userId, managerId: bonusManager.id },
      });
    }
    return u;
  });

  const topPull = [...rolled].sort((a, b) => b.overall - a.overall)[0];
  const gifUrl = topPull
    ? await fetchPlayerHighlightGif(ctx.store, topPull.name)
    : VERIFIED_FOOTBALL_GIFS.pack;

  return {
    ok: true,
    pack,
    players: rolled,
    manager: bonusManager,
    newBalance: updatedUser.coins,
    gifUrl,
  };
}

export const balanceCommand: SlashCommand = {
  name: "balance",
  description: "Check your Turtle Coins balance and ways to earn",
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
    const user = await ensureUser(ctx.prisma, target.id, target.username);
    const embed = new EmbedBuilder()
      .setTitle(`🪙 ${target.username}'s Wallet`)
      .setColor(0xfacc15)
      .setDescription(
        `**Balance:** \`${user.coins.toLocaleString()} Coins\`\n\n` +
          "**How to Earn Coins**\n" +
          "• `/tasks` — Complete Daily & Weekly tasks (`+150` to `+1,000 Coins`)\n" +
          "• `/daily` (`+100`) & `/weekly` (`+350`) packs\n" +
          "• Catch Chat Spawns (`+75`) & Win Matches (`+150`)\n" +
          "• `/quicksell` duplicate cards (`50–500 Coins`)",
      );
    await interaction.reply({ embeds: [embed] });
  },
};

export const shopCommand: SlashCommand = {
  name: "shop",
  description: "Browse and buy Silver, Gold, Rare, and Ultra Rare packs with Coins",
  moduleId: "football",
  toJSON() {
    return new SlashCommandBuilder()
      .setName(this.name)
      .setDescription(this.description)
      .toJSON();
  },
  async execute(interaction, ctx) {
    const user = await ensureUser(ctx.prisma, interaction.user.id, interaction.user.username);
    const lines = Object.values(SHOP_PACKS).map(
      (p) => `**${p.name}** — \`${p.price.toLocaleString()} Coins\`\n└ ${p.description}`,
    );

    const embed = new EmbedBuilder()
      .setTitle("🛒 Turtle Pack Store")
      .setColor(0x38bdf8)
      .setDescription(`**Your Balance:** \`${user.coins.toLocaleString()} Coins\`\n\n${lines.join("\n\n")}`)
      .setFooter({ text: "Click a button below or run /buy <pack>" });

    const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
      Object.values(SHOP_PACKS).map((p) =>
        new ButtonBuilder()
          .setCustomId(`football:shop:buy:${p.id}:${interaction.user.id}`)
          .setLabel(`${p.name} (${p.price})`)
          .setStyle(p.id === "ultra_rare" ? ButtonStyle.Success : ButtonStyle.Primary),
      ),
    );

    await interaction.reply({ embeds: [embed], components: [row] });
  },
};

export const buyCommand: SlashCommand = {
  name: "buy",
  description: "Buy a Silver, Gold, Rare, or Ultra Rare pack with Coins",
  moduleId: "football",
  toJSON() {
    return new SlashCommandBuilder()
      .setName(this.name)
      .setDescription(this.description)
      .addStringOption((o) =>
        o
          .setName("pack")
          .setDescription("Pack tier to buy")
          .addChoices(
            ...Object.values(SHOP_PACKS).map((p) => ({
              name: `${p.name} (${p.price.toLocaleString()} Coins)`,
              value: p.id,
            })),
          )
          .setRequired(true),
      )
      .toJSON();
  },
  async execute(interaction, ctx) {
    const packId = interaction.options.getString("pack", true) as ShopPackId;
    await interaction.deferReply();
    const result = await purchaseShopPack(ctx, interaction.user.id, interaction.user.username, packId);
    if (!result.ok) {
      await interaction.editReply(result.message);
      return;
    }
    const embed = buildPackEmbed(`${result.pack.name} Opened!`, interaction.user.username, result.players, result.gifUrl);
    if (result.manager) {
      embed.addFields({
        name: "Bonus Manager Pull",
        value: `👔 **${result.manager.name}** — *${result.manager.tacticName}* (+${result.manager.chemistryBoost}% Chem)`,
      });
    }
    embed.setFooter({ text: `Remaining Balance: ${result.newBalance.toLocaleString()} Coins` });
    await interaction.editReply({ embeds: [embed] });
  },
};

export const quicksellCommand: SlashCommand = {
  name: "quicksell",
  description: "Sell an unslotted player from your inventory for Turtle Coins",
  moduleId: "football",
  toJSON() {
    return new SlashCommandBuilder()
      .setName(this.name)
      .setDescription(this.description)
      .addStringOption((o) =>
        o.setName("card").setDescription("Owned card to sell").setAutocomplete(true).setRequired(true),
      )
      .toJSON();
  },
  async autocomplete(interaction, ctx) {
    const focused = interaction.options.getFocused().trim().toLowerCase();
    const cards = await ctx.prisma.userPlayer.findMany({
      where: { userId: interaction.user.id, squadSlot: null },
      include: { player: true },
      orderBy: { player: { overall: "asc" } },
      take: 50,
    });
    const filtered = focused
      ? cards.filter((c) => c.player.name.toLowerCase().includes(focused))
      : cards;
    await interaction.respond(
      filtered.slice(0, 25).map((c) => ({
        name: `${c.player.name} (${c.player.overall} ${c.player.exactPos}) — +${getQuicksellValue(c.player.overall)} Coins`,
        value: c.id,
      })),
    );
  },
  async execute(interaction, ctx) {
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
      await interaction.reply({ content: "❌ Remove this player from `/draft` before quickselling.", ephemeral: true });
      return;
    }
    if (card.isFavorite) {
      await interaction.reply({ content: "⭐ Unfavorite this card with `/cards favorite` before quickselling.", ephemeral: true });
      return;
    }

    const coins = getQuicksellValue(card.player.overall);
    const updated = await ctx.prisma.$transaction(async (tx) => {
      await tx.userPlayer.delete({ where: { id: card.id } });
      return tx.user.update({
        where: { id: interaction.user.id },
        data: { coins: { increment: coins } },
      });
    });

    await interaction.reply(
      `🪙 Quicksold **${card.player.name}** (\`${card.player.overall} ${card.player.exactPos}\`) for **+${coins} Coins**! (Balance: \`${updated.coins.toLocaleString()} Coins\`)`,
    );
  },
};

export async function handleShopButton(
  interaction: ButtonInteraction,
  ctx: BotContext,
): Promise<boolean> {
  if (!interaction.customId.startsWith("football:shop:buy:")) return false;
  const [, , , packIdRaw, ownerId] = interaction.customId.split(":");
  if (ownerId !== interaction.user.id) {
    await interaction.reply({ content: "❌ Run `/shop` to open your own store menu.", ephemeral: true });
    return true;
  }

  await interaction.deferReply();
  const result = await purchaseShopPack(
    ctx,
    interaction.user.id,
    interaction.user.username,
    packIdRaw as ShopPackId,
  );
  if (!result.ok) {
    await interaction.editReply(result.message);
    return true;
  }

  const embed = buildPackEmbed(`${result.pack.name} Opened!`, interaction.user.username, result.players, result.gifUrl);
  if (result.manager) {
    embed.addFields({
      name: "Bonus Manager Pull",
      value: `👔 **${result.manager.name}** — *${result.manager.tacticName}* (+${result.manager.chemistryBoost}% Chem)`,
    });
  }
  embed.setFooter({ text: `Remaining Balance: ${result.newBalance.toLocaleString()} Coins` });
  await interaction.editReply({ embeds: [embed] });
  return true;
}

export async function awardMatchCoins(
  ctx: BotContext,
  userId: string,
  won: boolean,
): Promise<number> {
  const amount = won ? 150 : 60;
  await ctx.prisma.user.update({
    where: { id: userId },
    data: { coins: { increment: amount } },
  });
  return amount;
}
