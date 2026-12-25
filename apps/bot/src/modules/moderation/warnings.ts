import {
  EmbedBuilder,
  PermissionFlagsBits,
  SlashCommandBuilder,
  type ChatInputCommandInteraction,
} from "discord.js";
import type { BotContext, SlashCommand } from "../../core/types.js";
import { buildModActionEmbed, checkTargetHierarchy, notifyUserDm, recordModCase } from "./helpers.js";

export const warnCommand: SlashCommand = {
  name: "warn",
  description: "Issue a warning to a member (logged & DMed)",
  moduleId: "moderation",
  toJSON() {
    return new SlashCommandBuilder()
      .setName(this.name)
      .setDescription(this.description)
      .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers)
      .addUserOption((o) => o.setName("user").setDescription("Member to warn").setRequired(true))
      .addStringOption((o) => o.setName("reason").setDescription("Warning reason").setRequired(true))
      .toJSON();
  },
  async execute(interaction: ChatInputCommandInteraction, ctx: BotContext) {
    if (!interaction.guild) {
      await interaction.reply({ content: "Moderation commands can only be used in a server.", ephemeral: true });
      return;
    }
    const user = interaction.options.getUser("user", true);
    const reason = interaction.options.getString("reason", true).trim();
    const [mod, target, bot] = await Promise.all([
      interaction.guild.members.fetch(interaction.user.id).catch(() => null),
      interaction.guild.members.fetch(user.id).catch(() => null),
      interaction.guild.members.fetchMe().catch(() => null),
    ]);
    if (mod && target && bot) {
      const err = checkTargetHierarchy(interaction.guild, mod, target, bot);
      if (err) {
        await interaction.reply({ content: err, ephemeral: true });
        return;
      }
    }

    const warning = await ctx.prisma.warning.create({
      data: {
        guildId: interaction.guild.id,
        userId: user.id,
        moderatorId: interaction.user.id,
        reason,
      },
    });
    const activeCount = await ctx.prisma.warning.count({
      where: { guildId: interaction.guild.id, userId: user.id, active: true },
    });
    await notifyUserDm(user, interaction.guild.name, `You were Warned (#${warning.id})`, reason);
    const caseId = await recordModCase(ctx, interaction.guild, {
      targetId: user.id,
      targetTag: user.username,
      moderatorId: interaction.user.id,
      moderatorTag: interaction.user.username,
      action: "WARN",
      reason,
    });

    await interaction.reply({
      embeds: [
        buildModActionEmbed(caseId, `Member Warned (Warn #${warning.id} • ${activeCount} active)`, `<@${user.id}>`, reason),
      ],
    });
  },
};

export const warningsCommand: SlashCommand = {
  name: "warnings",
  description: "View active warnings for a member",
  moduleId: "moderation",
  toJSON() {
    return new SlashCommandBuilder()
      .setName(this.name)
      .setDescription(this.description)
      .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers)
      .addUserOption((o) => o.setName("user").setDescription("Member to inspect").setRequired(true))
      .toJSON();
  },
  async execute(interaction: ChatInputCommandInteraction, ctx: BotContext) {
    if (!interaction.guild) return;
    const user = interaction.options.getUser("user", true);
    const list = await ctx.prisma.warning.findMany({
      where: { guildId: interaction.guild.id, userId: user.id, active: true },
      orderBy: { createdAt: "desc" },
      take: 15,
    });

    const embed = new EmbedBuilder()
      .setTitle(`⚠️ Active Warnings — ${user.username}`)
      .setColor(list.length > 0 ? 0xf97316 : 0x22c55e)
      .setDescription(
        list.length === 0
          ? "No active warnings."
          : list
              .map(
                (w) =>
                  `**#${w.id}** — ${w.reason} *(by <@${w.moderatorId}> • <t:${Math.floor(w.createdAt.getTime() / 1000)}:R>)*`,
              )
              .join("\n"),
      )
      .setFooter({ text: "Use /delwarn <id> to remove one warning or /clearwarns @user for all" });
    await interaction.reply({ embeds: [embed], ephemeral: true });
  },
};

export const delwarnCommand: SlashCommand = {
  name: "delwarn",
  description: "Delete a single warning by its Warning ID",
  moduleId: "moderation",
  toJSON() {
    return new SlashCommandBuilder()
      .setName(this.name)
      .setDescription(this.description)
      .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers)
      .addIntegerOption((o) => o.setName("warning_id").setDescription("Warning ID from /warnings").setMinValue(1).setRequired(true))
      .toJSON();
  },
  async execute(interaction: ChatInputCommandInteraction, ctx: BotContext) {
    if (!interaction.guild) return;
    const warningId = interaction.options.getInteger("warning_id", true);
    const res = await ctx.prisma.warning.updateMany({
      where: { id: warningId, guildId: interaction.guild.id, active: true },
      data: { active: false },
    });
    await interaction.reply({
      content: res.count > 0 ? `✅ Removed warning **#${warningId}**.` : `❌ Active warning **#${warningId}** was not found in this server.`,
      ephemeral: true,
    });
  },
};

export const clearwarnsCommand: SlashCommand = {
  name: "clearwarns",
  description: "Clear all active warnings for a member",
  moduleId: "moderation",
  toJSON() {
    return new SlashCommandBuilder()
      .setName(this.name)
      .setDescription(this.description)
      .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers)
      .addUserOption((o) => o.setName("user").setDescription("Member").setRequired(true))
      .toJSON();
  },
  async execute(interaction: ChatInputCommandInteraction, ctx: BotContext) {
    if (!interaction.guild) return;
    const user = interaction.options.getUser("user", true);
    const res = await ctx.prisma.warning.updateMany({
      where: { guildId: interaction.guild.id, userId: user.id, active: true },
      data: { active: false },
    });
    await interaction.reply({
      content: `✅ Cleared **${res.count}** active warning(s) for <@${user.id}>.`,
    });
  },
};
