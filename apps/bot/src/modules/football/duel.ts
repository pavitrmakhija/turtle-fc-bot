import axios from "axios";
import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  SlashCommandBuilder,
  type ButtonInteraction,
} from "discord.js";
import type { Prisma } from "@turtle/database";
import type { BotContext, SlashCommand } from "../../core/types.js";
import { type DuelGameplayMode, type DuelTeamSize, startDuelLobby } from "./duel-lobby.js";
import type { MatchSimulationResult } from "./embeds.js";
import { streamLiveMatchSimulation } from "./live-match.js";
import { awardMatchCoins } from "./shop.js";
import { recordTaskEvent } from "./tasks.js";

async function loadCompleteSquad(ctx: BotContext, userId: string) {
  const squad = await ctx.prisma.draftSquad.findUnique({
    where: { userId },
    include: {
      user: true,
      slots: {
        include: { userPlayer: { include: { player: true } } },
        orderBy: { slotIndex: "asc" },
      },
    },
  });
  if (!squad || squad.slots.length !== 11) return null;
  return squad;
}

function toEngineSquadPayload(squad: NonNullable<Awaited<ReturnType<typeof loadCompleteSquad>>>) {
  return {
    userId: squad.userId,
    username: squad.user.username,
    formation: squad.formation,
    players: squad.slots.map((s) => ({
      userPlayerId: s.userPlayerId,
      playerId: s.userPlayer.playerId,
      name: s.userPlayer.player.name,
      shortName: s.userPlayer.player.shortName,
      position: s.userPlayer.player.position,
      slotRole: s.slotRole,
      exactPos: s.userPlayer.player.exactPos,
      rarity: s.userPlayer.player.rarity,
      club: s.userPlayer.player.club,
      nation: s.userPlayer.player.nation,
      overall: s.userPlayer.player.overall + s.userPlayer.upgradeLevel,
      pac: s.userPlayer.player.pac,
      sho: s.userPlayer.player.sho,
      pas: s.userPlayer.player.pas,
      dri: s.userPlayer.player.dri,
      def: s.userPlayer.player.def,
      phy: s.userPlayer.player.phy,
    })),
  };
}

export const duelCommand: SlashCommand = {
  name: "duel",
  description: "Stadium Duel Mode — 1v1-5v5 live Draft XI lobbies or Ultimate XI challenges",
  moduleId: "football",
  toJSON() {
    return new SlashCommandBuilder()
      .setName(this.name)
      .setDescription(this.description)
      .addSubcommand((sub) =>
        sub
          .setName("draft")
          .setDescription("Open a 1v1–5v5 Stadium Draft Duel lobby (Simulation or Real-Duel)")
          .addIntegerOption((o) =>
            o
              .setName("mode")
              .setDescription("Match format")
              .addChoices(
                { name: "1v1 (50 Coins)", value: 1 },
                { name: "2v2 (75 Coins each)", value: 2 },
                { name: "3v3 (100 Coins each)", value: 3 },
                { name: "4v4 (125 Coins each)", value: 4 },
                { name: "5v5 (150 Coins each)", value: 5 },
              )
              .setRequired(true),
          )
          .addStringOption((o) =>
            o
              .setName("style")
              .setDescription("Gameplay sub-mode (defaults to Simulation)")
              .addChoices(
                { name: "Simulation (6s Live Match)", value: "simulation" },
                { name: "Real-Duel (Manual Secret RPS + Penalties)", value: "real_duel" },
              )
              .setRequired(false),
          ),
      )
      .addSubcommand((sub) =>
        sub
          .setName("real-duel")
          .setDescription("1v1–5v5 Stadium Draft + interactive Rock-Paper-Scissors & Penalty/Freekick mode")
          .addIntegerOption((o) =>
            o
              .setName("mode")
              .setDescription("Match format")
              .addChoices(
                { name: "1v1 (50 Coins)", value: 1 },
                { name: "2v2 (75 Coins each)", value: 2 },
                { name: "3v3 (100 Coins each)", value: 3 },
                { name: "4v4 (125 Coins each)", value: 4 },
                { name: "5v5 (150 Coins each)", value: 5 },
              )
              .setRequired(true),
          ),
      )
      .addSubcommand((sub) =>
        sub
          .setName("squad")
          .setDescription("Challenge another user's equipped Ultimate XI (/draft)")
          .addUserOption((o) => o.setName("opponent").setDescription("User to duel").setRequired(true)),
      )
      .toJSON();
  },
  async execute(interaction, ctx) {
    if (!interaction.guild) {
      await interaction.reply({ content: "Duels can only be started in a server.", ephemeral: true });
      return;
    }

    const sub = interaction.options.getSubcommand(true);
    if (sub === "draft") {
      const size = interaction.options.getInteger("mode", true) as DuelTeamSize;
      const style = (interaction.options.getString("style") ?? "simulation") as DuelGameplayMode;
      await startDuelLobby(interaction, ctx, size, style);
      return;
    }
    if (sub === "real-duel") {
      const size = interaction.options.getInteger("mode", true) as DuelTeamSize;
      await startDuelLobby(interaction, ctx, size, "real_duel");
      return;
    }

    const opponent = interaction.options.getUser("opponent", true);
    if (opponent.bot || opponent.id === interaction.user.id) {
      await interaction.reply({ content: "❌ Choose another human user to duel.", ephemeral: true });
      return;
    }

    const [homeSquad, awaySquad] = await Promise.all([
      loadCompleteSquad(ctx, interaction.user.id),
      loadCompleteSquad(ctx, opponent.id),
    ]);

    if (!homeSquad) {
      await interaction.reply({
        content: "❌ You need a complete 11-player squad equipped first! Run `/draft` and click **Auto-Fill Best XI**.",
        ephemeral: true,
      });
      return;
    }

    if (!awaySquad) {
      await interaction.reply({
        content: `❌ **${opponent.username}** doesn't have an 11-player \`/draft\` squad equipped yet.`,
        ephemeral: true,
      });
      return;
    }

    const embed = new EmbedBuilder()
      .setTitle("⚔️ 1v1 Draft Duel Challenge!")
      .setColor(0xe67e22)
      .setDescription(
        `**${interaction.user.username}** (${homeSquad.formation}) challenges **${opponent.username}** (${awaySquad.formation})!\n` +
          `<@${opponent.id}>, accept or decline below.`,
      );

    const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder()
        .setCustomId(`football:duel:accept:${interaction.user.id}:${opponent.id}`)
        .setLabel("Accept Duel")
        .setEmoji("⚽")
        .setStyle(ButtonStyle.Success),
      new ButtonBuilder()
        .setCustomId(`football:duel:decline:${interaction.user.id}:${opponent.id}`)
        .setLabel("Decline")
        .setStyle(ButtonStyle.Danger),
    );

    await interaction.reply({
      content: `<@${opponent.id}>`,
      embeds: [embed],
      components: [row],
    });
  },
};

export async function handleDuelButton(
  interaction: ButtonInteraction,
  ctx: BotContext,
): Promise<boolean> {
  if (!interaction.customId.startsWith("football:duel:")) return false;
  const [, , action, challengerId, opponentId] = interaction.customId.split(":");
  if (!challengerId || !opponentId) return true;

  if (interaction.user.id !== opponentId) {
    await interaction.reply({ content: "❌ Only the challenged opponent can respond to this duel.", ephemeral: true });
    return true;
  }

  if (action === "decline") {
    await interaction.update({
      content: `❌ **${interaction.user.username}** declined the duel.`,
      embeds: [],
      components: [],
    });
    return true;
  }

  if (action === "accept") {
    await interaction.deferUpdate();

    const [homeSquad, awaySquad] = await Promise.all([
      loadCompleteSquad(ctx, challengerId),
      loadCompleteSquad(ctx, opponentId),
    ]);

    if (!homeSquad || !awaySquad) {
      await interaction.editReply({
        content: "❌ One of the squads is no longer complete (11 players required).",
        embeds: [],
        components: [],
      });
      return true;
    }

    let sim: MatchSimulationResult;
    try {
      const res = await axios.post<MatchSimulationResult>(
        `${ctx.env.matchEngineUrl}/simulate`,
        {
          home: toEngineSquadPayload(homeSquad),
          away: toEngineSquadPayload(awaySquad),
        },
        { timeout: 5000 },
      );
      sim = res.data;
    } catch (err) {
      console.error("[duel:match-engine]", err);
      await interaction.editReply({
        content: "🔴 Could not reach the Go match engine. Make sure `services/match-engine` is running!",
        embeds: [],
        components: [],
      });
      return true;
    }

    const winnerId =
      sim.winner === "HOME" ? challengerId : sim.winner === "AWAY" ? opponentId : null;

    await ctx.prisma.$transaction(async (tx) => {
      await tx.duelMatch.create({
        data: {
          guildId: interaction.guildId ?? "dm",
          challengerId,
          opponentId,
          winnerId,
          challengerScore: sim.homeScore,
          opponentScore: sim.awayScore,
          summaryJson: sim as unknown as Prisma.InputJsonValue,
        },
      });

      if (sim.winner === "HOME") {
        await tx.user.update({ where: { id: challengerId }, data: { wins: { increment: 1 } } });
        await tx.user.update({ where: { id: opponentId }, data: { losses: { increment: 1 } } });
      } else if (sim.winner === "AWAY") {
        await tx.user.update({ where: { id: opponentId }, data: { wins: { increment: 1 } } });
        await tx.user.update({ where: { id: challengerId }, data: { losses: { increment: 1 } } });
      } else {
        await tx.user.update({ where: { id: challengerId }, data: { draws: { increment: 1 } } });
        await tx.user.update({ where: { id: opponentId }, data: { draws: { increment: 1 } } });
      }
    });

    await Promise.all([
      recordTaskEvent(ctx.prisma, challengerId, "match"),
      recordTaskEvent(ctx.prisma, opponentId, "match"),
      awardMatchCoins(ctx, challengerId, sim.winner === "HOME"),
      awardMatchCoins(ctx, opponentId, sim.winner === "AWAY"),
    ]);

    await streamLiveMatchSimulation({
      homeName: homeSquad.user.username,
      awayName: awaySquad.user.username,
      sim,
      store: ctx.store,
      editMessage: async (payload) => {
        await interaction.editReply(payload);
      },
    });
    return true;
  }

  return false;
}
