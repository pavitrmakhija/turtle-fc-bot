import {
  SlashCommandBuilder,
  type ChatInputCommandInteraction,
} from "discord.js";
import type { Manager, ObtainMethod, Player } from "@turtle/database";
import {
  VERIFIED_FOOTBALL_GIFS,
  fetchPlayerHighlightGif,
} from "../../core/tenor-gifs.js";
import type { RarityWeights } from "./catalog.js";
import { ensureUser } from "../../core/user-service.js";
import type { BotContext, SlashCommand } from "../../core/types.js";
import {
  DAILY_PACK_WEIGHTS,
  WEEKLY_GUARANTEE_WEIGHTS,
  WEEKLY_PACK_WEIGHTS,
  rollRandomPlayer,
} from "./catalog.js";
import { buildPackEmbed } from "./embeds.js";
import { recordTaskEvent } from "./tasks.js";

const DAY_MS = 24 * 60 * 60 * 1000;
const WEEK_MS = 7 * DAY_MS;

async function handlePackClaim(
  interaction: ChatInputCommandInteraction,
  ctx: BotContext,
  opts: {
    kind: "daily" | "weekly";
    cooldownMs: number;
    count: number;
    weights: RarityWeights;
    guaranteeWeights?: RarityWeights;
    obtainedVia: ObtainMethod;
    title: string;
  },
): Promise<void> {
  const user = await ensureUser(ctx.prisma, interaction.user.id, interaction.user.username);
  const lastClaimed = opts.kind === "daily" ? user.dailyClaimedAt : user.weeklyClaimedAt;

  if (lastClaimed) {
    const nextReadyAt = lastClaimed.getTime() + opts.cooldownMs;
    if (Date.now() < nextReadyAt) {
      const ts = Math.floor(nextReadyAt / 1000);
      await interaction.reply({
        content: `⏳ Your **${opts.kind} pack** resets <t:${ts}:R> (<t:${ts}:t>).`,
        ephemeral: true,
      });
      return;
    }
  }

  await interaction.deferReply();

  const rolled: Player[] = [];
  for (let i = 0; i < opts.count; i++) {
    const w = i === 0 && opts.guaranteeWeights ? opts.guaranteeWeights : opts.weights;
    const player = await rollRandomPlayer(ctx.prisma, w);
    if (player) rolled.push(player);
  }

  if (rolled.length === 0) {
    await interaction.editReply("❌ No players exist in the database yet. Ask the owner to run the player seed!");
    return;
  }

  const now = new Date();
  const bonusCoins = opts.kind === "daily" ? 100 : 350;
  let bonusManager: Manager | null = null;
  const shouldDropManager = opts.kind === "weekly" || Math.random() < 0.35;
  if (shouldDropManager) {
    const mgrs = await ctx.prisma.manager.findMany();
    if (mgrs.length > 0) {
      bonusManager = mgrs[Math.floor(Math.random() * mgrs.length)] ?? null;
    }
  }

  await ctx.prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: user.id },
      data: {
        coins: { increment: bonusCoins },
        ...(opts.kind === "daily" ? { dailyClaimedAt: now } : { weeklyClaimedAt: now }),
      },
    });
    await tx.userPlayer.createMany({
      data: rolled.map((p) => ({
        userId: user.id,
        playerId: p.id,
        obtainedVia: opts.obtainedVia,
      })),
    });
    if (bonusManager) {
      await tx.userManager.upsert({
        where: { userId_managerId: { userId: user.id, managerId: bonusManager.id } },
        update: {},
        create: { userId: user.id, managerId: bonusManager.id },
      });
    }
  });

  await recordTaskEvent(ctx.prisma, user.id, opts.kind === "daily" ? "pack_daily" : "pack_weekly");

  const topPull = [...rolled].sort((a, b) => b.overall - a.overall)[0];
  const gifUrl = topPull
    ? await fetchPlayerHighlightGif(ctx.store, topPull.name)
    : VERIFIED_FOOTBALL_GIFS.pack;

  const embed = buildPackEmbed(opts.title, interaction.user.username, rolled, gifUrl);
  embed.setDescription(`${embed.data.description ?? ""}\n\n🪙 **+${bonusCoins} Coins** earned!`);
  if (bonusManager) {
    embed.addFields({
      name: "Bonus Manager Pull",
      value: `👔 **${bonusManager.name}** — *${bonusManager.tacticName}* (+${bonusManager.chemistryBoost}% Chem)`,
    });
  }

  await interaction.editReply({
    embeds: [embed],
  });
}

export const dailyCommand: SlashCommand = {
  name: "daily",
  description: "Claim your Daily Pack of 1 footballer (24h reset)",
  moduleId: "football",
  toJSON() {
    return new SlashCommandBuilder()
      .setName(this.name)
      .setDescription(this.description)
      .toJSON();
  },
  async execute(interaction, ctx) {
    await handlePackClaim(interaction, ctx, {
      kind: "daily",
      cooldownMs: DAY_MS,
      count: 1,
      weights: DAILY_PACK_WEIGHTS,
      obtainedVia: "DAILY",
      title: "📦 Daily Pack Opened!",
    });
  },
};

export const weeklyCommand: SlashCommand = {
  name: "weekly",
  description: "Claim your Weekly Pack of 1 guaranteed Gold+ footballer (7d reset)",
  moduleId: "football",
  toJSON() {
    return new SlashCommandBuilder()
      .setName(this.name)
      .setDescription(this.description)
      .toJSON();
  },
  async execute(interaction, ctx) {
    await handlePackClaim(interaction, ctx, {
      kind: "weekly",
      cooldownMs: WEEK_MS,
      count: 1,
      weights: WEEKLY_PACK_WEIGHTS,
      guaranteeWeights: WEEKLY_GUARANTEE_WEIGHTS,
      obtainedVia: "WEEKLY",
      title: "🎁 Weekly Pack Opened!",
    });
  },
};
