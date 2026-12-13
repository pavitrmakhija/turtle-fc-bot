import { SlashCommandBuilder } from "discord.js";
import type { Position, Prisma } from "@turtle/database";
import { VERIFIED_FOOTBALL_GIFS } from "../../core/tenor-gifs.js";
import type { BotModule, SlashCommand } from "../../core/types.js";
import { ensureUser } from "../../core/user-service.js";
import { awardMatchCoins } from "../football/shop.js";
import { recordTaskEvent } from "../football/tasks.js";
import {
  buildLeagueTableEmbed,
  buildProClubInfoEmbed,
  buildProClubMatchEmbed,
} from "./embeds.js";
import {
  computeNextDivision,
  getDivisionRival,
  simulateProClubMatch,
} from "./simulator.js";

const proclubCommand: SlashCommand = {
  name: "proclub",
  description: "EA FC Pro Clubs Mode — create clubs, upgrade your Virtual Pro, and climb the League Table",
  moduleId: "proclubs",
  toJSON() {
    return new SlashCommandBuilder()
      .setName(this.name)
      .setDescription(this.description)
      .addSubcommand((sub) =>
        sub
          .setName("create")
          .setDescription("Found a new Pro Club in this server")
          .addStringOption((o) =>
            o.setName("name").setDescription("Club name (3-24 chars)").setMinLength(3).setMaxLength(24).setRequired(true),
          )
          .addStringOption((o) =>
            o.setName("tag").setDescription("3-4 letter club tag (e.g. RMA)").setMinLength(2).setMaxLength(4).setRequired(true),
          )
          .addStringOption((o) =>
            o.setName("crest").setDescription("Club emoji crest (e.g. 🦁, 🔥, 🐢)").setMaxLength(4).setRequired(false),
          ),
      )
      .addSubcommand((sub) =>
        sub
          .setName("join")
          .setDescription("Join an existing Pro Club by its tag")
          .addStringOption((o) => o.setName("tag").setDescription("Club tag (e.g. RMA)").setRequired(true)),
      )
      .addSubcommand((sub) =>
        sub.setName("leave").setDescription("Leave your current Pro Club"),
      )
      .addSubcommand((sub) =>
        sub
          .setName("pro")
          .setDescription("Customize your Virtual Pro position and PlayStyle+")
          .addStringOption((o) =>
            o
              .setName("position")
              .setDescription("Virtual Pro position")
              .addChoices(
                { name: "Forward (FWD)", value: "FWD" },
                { name: "Midfielder (MID)", value: "MID" },
                { name: "Defender (DEF)", value: "DEF" },
                { name: "Goalkeeper (GK)", value: "GK" },
              )
              .setRequired(true),
          )
          .addStringOption((o) =>
            o
              .setName("playstyle")
              .setDescription("Signature FC Mobile PlayStyle")
              .addChoices(
                { name: "Finesse Expert", value: "Finesse Expert" },
                { name: "Long Shot Taker", value: "Long Shot Taker" },
                { name: "Chip Master", value: "Chip Master" },
                { name: "Clinical Finisher", value: "Clinical Finisher" },
                { name: "Bullet Pass", value: "Bullet Pass" },
                { name: "Whipped Crosser", value: "Whipped Crosser" },
                { name: "Anticipate", value: "Anticipate" },
                { name: "Bruiser", value: "Bruiser" },
                { name: "Power Header", value: "Power Header" },
                { name: "Reflex Keeper", value: "Reflex Keeper" },
              )
              .setRequired(true),
          ),
      )
      .addSubcommand((sub) =>
        sub
          .setName("info")
          .setDescription("View your Pro Club (or another club by tag)")
          .addStringOption((o) => o.setName("tag").setDescription("Optional club tag").setRequired(false)),
      )
      .addSubcommand((sub) =>
        sub
          .setName("table")
          .setDescription("View the server Pro Clubs League Table & Golden Boot"),
      )
      .addSubcommand((sub) =>
        sub
          .setName("match")
          .setDescription("Play a 90-min Pro Clubs League Match (vs another club tag or Division Rival AI)")
          .addStringOption((o) => o.setName("opponent_tag").setDescription("Optional opponent club tag").setRequired(false)),
      )
      .toJSON();
  },
  async execute(interaction, ctx) {
    if (!interaction.guild) {
      await interaction.reply({ content: "Pro Clubs can only be used inside a server.", ephemeral: true });
      return;
    }

    const guildId = interaction.guild.id;
    const sub = interaction.options.getSubcommand(true);
    await ensureUser(ctx.prisma, interaction.user.id, interaction.user.username);

    if (sub === "create") {
      const existing = await ctx.prisma.proClubMember.findUnique({ where: { userId: interaction.user.id } });
      if (existing) {
        await interaction.reply({ content: "❌ You're already in a Pro Club! Leave it first with `/proclub leave`.", ephemeral: true });
        return;
      }

      const name = interaction.options.getString("name", true).trim();
      const tag = interaction.options.getString("tag", true).trim().toUpperCase();
      const crest = interaction.options.getString("crest")?.trim() || "⚽";

      const conflict = await ctx.prisma.proClub.findFirst({
        where: { guildId, OR: [{ name }, { tag }] },
      });
      if (conflict) {
        await interaction.reply({ content: "❌ A club with that name or tag already exists in this server.", ephemeral: true });
        return;
      }

      const club = await ctx.prisma.proClub.create({
        data: {
          guildId,
          name,
          tag,
          crest,
          ownerId: interaction.user.id,
          members: {
            create: { userId: interaction.user.id, role: "CAPTAIN", proPos: "FWD", proOverall: 81 },
          },
        },
        include: { members: { include: { user: true } } },
      });

      await interaction.reply({
        content: `🎉 Founded **${club.crest} ${club.name} [${club.tag}]** in **Division 10**!`,
        embeds: [buildProClubInfoEmbed(club)],
      });
      return;
    }

    if (sub === "join") {
      const existing = await ctx.prisma.proClubMember.findUnique({ where: { userId: interaction.user.id } });
      if (existing) {
        await interaction.reply({ content: "❌ You're already in a Pro Club! Run `/proclub leave` first.", ephemeral: true });
        return;
      }

      const tag = interaction.options.getString("tag", true).trim().toUpperCase();
      const club = await ctx.prisma.proClub.findUnique({
        where: { guildId_tag: { guildId, tag } },
        include: { members: true },
      });
      if (!club) {
        await interaction.reply({ content: `❌ No Pro Club found with tag \`${tag}\`.`, ephemeral: true });
        return;
      }
      if (club.members.length >= 11) {
        await interaction.reply({ content: "❌ That Pro Club already has 11/11 members.", ephemeral: true });
        return;
      }

      await ctx.prisma.proClubMember.create({
        data: { clubId: club.id, userId: interaction.user.id, role: "MEMBER" },
      });

      const updated = await ctx.prisma.proClub.findUniqueOrThrow({
        where: { id: club.id },
        include: { members: { include: { user: true } } },
      });
      await interaction.reply({
        content: `✅ Joined **${updated.crest} ${updated.name} [${updated.tag}]**!`,
        embeds: [buildProClubInfoEmbed(updated)],
      });
      return;
    }

    if (sub === "leave") {
      const membership = await ctx.prisma.proClubMember.findUnique({
        where: { userId: interaction.user.id },
        include: { club: { include: { members: true } } },
      });
      if (!membership) {
        await interaction.reply({ content: "❌ You're not in a Pro Club.", ephemeral: true });
        return;
      }

      if (membership.club.members.length <= 1) {
        await ctx.prisma.proClub.delete({ where: { id: membership.clubId } });
        await interaction.reply(`🗑️ Left and disbanded **${membership.club.name}** (no members remaining).`);
      } else {
        await ctx.prisma.proClubMember.delete({ where: { id: membership.id } });
        if (membership.role === "CAPTAIN") {
          const next = membership.club.members.find((m) => m.userId !== interaction.user.id);
          if (next) {
            await ctx.prisma.proClubMember.update({ where: { id: next.id }, data: { role: "CAPTAIN" } });
            await ctx.prisma.proClub.update({ where: { id: membership.clubId }, data: { ownerId: next.userId } });
          }
        }
        await interaction.reply(`👋 Left **${membership.club.name}**.`);
      }
      return;
    }

    if (sub === "pro") {
      const membership = await ctx.prisma.proClubMember.findUnique({ where: { userId: interaction.user.id } });
      if (!membership) {
        await interaction.reply({ content: "❌ Join or create a Pro Club first (`/proclub create`).", ephemeral: true });
        return;
      }
      const proPos = interaction.options.getString("position", true) as Position;
      const proPlayStyle = interaction.options.getString("playstyle", true);

      const updated = await ctx.prisma.proClubMember.update({
        where: { id: membership.id },
        data: { proPos, proPlayStyle },
      });
      await interaction.reply(
        `✅ Updated your Virtual Pro: \`${updated.proOverall} ${updated.proPos}\` • PlayStyle+: **${updated.proPlayStyle}**`,
      );
      return;
    }

    if (sub === "info") {
      const tag = interaction.options.getString("tag")?.trim().toUpperCase();
      const club = tag
        ? await ctx.prisma.proClub.findUnique({
            where: { guildId_tag: { guildId, tag } },
            include: { members: { include: { user: true } } },
          })
        : (
            await ctx.prisma.proClubMember.findUnique({
              where: { userId: interaction.user.id },
              include: { club: { include: { members: { include: { user: true } } } } },
            })
          )?.club ?? null;

      if (!club) {
        await interaction.reply({
          content: tag ? `❌ No club with tag \`${tag}\`.` : "❌ You're not in a Pro Club yet. Create one with `/proclub create`!",
          ephemeral: true,
        });
        return;
      }
      await interaction.reply({ embeds: [buildProClubInfoEmbed(club)] });
      return;
    }

    if (sub === "table") {
      const [clubs, topScorers] = await Promise.all([
        ctx.prisma.proClub.findMany({
          where: { guildId },
          orderBy: [{ division: "asc" }, { points: "desc" }, { goalsFor: "desc" }],
          take: 15,
        }),
        ctx.prisma.proClubMember.findMany({
          where: { club: { guildId }, goals: { gt: 0 } },
          include: { user: true, club: true },
          orderBy: [{ goals: "desc" }, { assists: "desc" }],
          take: 5,
        }),
      ]);

      await interaction.reply({
        embeds: [buildLeagueTableEmbed(interaction.guild.name, clubs, topScorers)],
      });
      return;
    }

    if (sub === "match") {
      const membership = await ctx.prisma.proClubMember.findUnique({
        where: { userId: interaction.user.id },
        include: { club: { include: { members: { include: { user: true } } } } },
      });
      if (!membership) {
        await interaction.reply({ content: "❌ Create or join a Pro Club first with `/proclub create`!", ephemeral: true });
        return;
      }

      const homeClub = membership.club;
      const oppTag = interaction.options.getString("opponent_tag")?.trim().toUpperCase();
      let awayClub = null;
      if (oppTag) {
        if (oppTag === homeClub.tag) {
          await interaction.reply({ content: "❌ You can't play against your own club.", ephemeral: true });
          return;
        }
        awayClub = await ctx.prisma.proClub.findUnique({
          where: { guildId_tag: { guildId, tag: oppTag } },
          include: { members: { include: { user: true } } },
        });
        if (!awayClub) {
          await interaction.reply({ content: `❌ Opponent club \`${oppTag}\` not found in this server.`, ephemeral: true });
          return;
        }
      }

      const rival = getDivisionRival(homeClub.division);
      const sim = simulateProClubMatch(homeClub, {
        club: awayClub,
        aiName: rival.name,
        aiOvr: rival.ovr,
      });

      const homeWin = sim.homeScore > sim.awayScore;
      const draw = sim.homeScore === sim.awayScore;
      const homePtsEarned = homeWin ? 3 : draw ? 1 : 0;
      const homeForm = `${homeClub.form}${homeWin ? "W" : draw ? "D" : "L"}`.slice(-5);

      const promo = computeNextDivision(
        homeClub.division,
        homeClub.points + homePtsEarned,
        homeClub.played + 1,
      );

      await ctx.prisma.$transaction(async (tx) => {
        await tx.proClub.update({
          where: { id: homeClub.id },
          data: {
            division: promo.nextDiv,
            points: promo.resetPoints ? 0 : { increment: homePtsEarned },
            played: { increment: 1 },
            wins: { increment: homeWin ? 1 : 0 },
            draws: { increment: draw ? 1 : 0 },
            losses: { increment: !homeWin && !draw ? 1 : 0 },
            goalsFor: { increment: sim.homeScore },
            goalsAgainst: { increment: sim.awayScore },
            form: homeForm,
            rating: { increment: homeWin ? 15 : draw ? 3 : -10 },
          },
        });

        for (const p of sim.homePerformances) {
          if (!p.userId) continue;
          const ovrGain = p.goals > 0 || p.assists > 0 || homeWin ? 1 : 0;
          await tx.proClubMember.update({
            where: { userId: p.userId },
            data: {
              goals: { increment: p.goals },
              assists: { increment: p.assists },
              cleanSheets: { increment: sim.awayScore === 0 && (p.pos === "GK" || p.pos === "DEF") ? 1 : 0 },
              motmCount: { increment: p.name === sim.motmName ? 1 : 0 },
              proOverall: { set: Math.min(94, p.overall + ovrGain) },
            },
          });
        }

        if (awayClub) {
          const awayPts = !homeWin && !draw ? 3 : draw ? 1 : 0;
          const awayForm = `${awayClub.form}${!homeWin && !draw ? "W" : draw ? "D" : "L"}`.slice(-5);
          await tx.proClub.update({
            where: { id: awayClub.id },
            data: {
              points: { increment: awayPts },
              played: { increment: 1 },
              wins: { increment: !homeWin && !draw ? 1 : 0 },
              draws: { increment: draw ? 1 : 0 },
              losses: { increment: homeWin ? 1 : 0 },
              goalsFor: { increment: sim.awayScore },
              goalsAgainst: { increment: sim.homeScore },
              form: awayForm,
              rating: { increment: !homeWin && !draw ? 15 : draw ? 3 : -10 },
            },
          });
        }

        await tx.proClubMatch.create({
          data: {
            guildId,
            homeClubId: homeClub.id,
            awayClubId: awayClub?.id ?? null,
            awayClubName: awayClub ? awayClub.name : rival.name,
            homeScore: sim.homeScore,
            awayScore: sim.awayScore,
            division: homeClub.division,
            summaryJson: sim as unknown as Prisma.InputJsonValue,
          },
        });
      });

      await awardMatchCoins(ctx, interaction.user.id, homeWin);
      await recordTaskEvent(ctx.prisma, interaction.user.id, "match");

      const gifUrl = VERIFIED_FOOTBALL_GIFS[sim.highlightType];
      const embed = buildProClubMatchEmbed(
        `${homeClub.crest} ${homeClub.name}`,
        awayClub ? `${awayClub.crest} ${awayClub.name}` : `🤖 ${rival.name}`,
        sim,
        gifUrl,
        promo.banner,
      );

      await interaction.reply({ embeds: [embed] });
    }
  },
};

export const proclubsModule: BotModule = {
  id: "proclubs",
  name: "🏟️ Pro Clubs & League",
  description: "Found Pro Clubs, level up your Virtual Pro, play league matches, and climb the League Table",
  commands: [proclubCommand],
};
