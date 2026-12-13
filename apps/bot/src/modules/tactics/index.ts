import { EmbedBuilder, SlashCommandBuilder } from "discord.js";
import type { BotModule, SlashCommand } from "../../core/types.js";
import { ensureUser } from "../../core/user-service.js";
import { buildTacticsProfileEmbed } from "./embeds.js";
import { handleTacticsButton, startTacticsMatch } from "./match-runner.js";

const tacticsCommand: SlashCommand = {
  name: "tactics",
  description: "Turtle Tactics Mode — turn-based tactical duels, club profile, and leaderboard",
  moduleId: "tactics",
  toJSON() {
    return new SlashCommandBuilder()
      .setName(this.name)
      .setDescription(this.description)
      .addSubcommand((sub) =>
        sub
          .setName("play")
          .setDescription("Start a live turn-based tactical match (PvP or Solo vs Coach Shell AI)")
          .addUserOption((o) =>
            o.setName("opponent").setDescription("Challenge a user (omit to play vs Coach Shell AI)").setRequired(false),
          )
          .addIntegerOption((o) =>
            o
              .setName("rounds")
              .setDescription("Match length (turns)")
              .addChoices(
                { name: "Blitz (4 turns)", value: 4 },
                { name: "Standard (6 turns)", value: 6 },
                { name: "Extended (8 turns)", value: 8 },
              )
              .setRequired(false),
          ),
      )
      .addSubcommand((sub) =>
        sub
          .setName("club")
          .setDescription("Set your custom Tactical Club Name")
          .addStringOption((o) =>
            o.setName("name").setDescription("Your club name (2-28 characters)").setMinLength(2).setMaxLength(28).setRequired(true),
          ),
      )
      .addSubcommand((sub) =>
        sub
          .setName("profile")
          .setDescription("View Tactical Rating, record, and unlocked badges")
          .addUserOption((o) => o.setName("user").setDescription("Manager to inspect").setRequired(false)),
      )
      .addSubcommand((sub) =>
        sub.setName("leaderboard").setDescription("Top Turtle Tactics managers by ELO rating"),
      )
      .toJSON();
  },
  async execute(interaction, ctx) {
    const sub = interaction.options.getSubcommand(true);

    if (sub === "play") {
      await startTacticsMatch(interaction, ctx);
      return;
    }

    if (sub === "club") {
      const name = interaction.options.getString("name", true).trim();
      await ensureUser(ctx.prisma, interaction.user.id, interaction.user.username);
      await ctx.prisma.user.update({
        where: { id: interaction.user.id },
        data: { clubName: name },
      });
      await interaction.reply(`⚡ Your Tactical Club Name is now **${name}**!`);
      return;
    }

    if (sub === "profile") {
      const target = interaction.options.getUser("user") ?? interaction.user;
      const user = await ensureUser(ctx.prisma, target.id, target.username);
      await interaction.reply({
        embeds: [buildTacticsProfileEmbed(user, target.username)],
      });
      return;
    }

    if (sub === "leaderboard") {
      const top = await ctx.prisma.user.findMany({
        orderBy: [{ tacticsRating: "desc" }, { tacticsWins: "desc" }],
        take: 10,
      });

      const lines =
        top.length > 0
          ? top.map((u, idx) => {
              const club = u.clubName || `${u.username} FC`;
              return `**${idx + 1}.** **${club}** (${u.username}) — \`${u.tacticsRating} ELO\` (${u.tacticsWins}W-${u.tacticsDraws}D-${u.tacticsLosses}L)`;
            })
          : ["*No matches played yet. Start one with `/tactics play`!*"];

      const embed = new EmbedBuilder()
        .setTitle("🏆 Turtle Tactics — ELO Leaderboard")
        .setColor(0xf1c40f)
        .setDescription(lines.join("\n"));

      await interaction.reply({ embeds: [embed] });
    }
  },
};

export const tacticsModule: BotModule = {
  id: "tactics",
  name: "⚡ Turtle Tactics (Turn-Based Mode)",
  description: "Live turn-based lane & box-shot tactical duels with Momentum Power Plays, AI Coach Shell, and ELO",
  commands: [tacticsCommand],
  async onButton(interaction, ctx) {
    return handleTacticsButton(interaction, ctx);
  },
};
