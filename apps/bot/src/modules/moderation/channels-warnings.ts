import {
  ChannelType,
  EmbedBuilder,
  PermissionFlagsBits,
  SlashCommandBuilder,
  TextChannel,
  type ChatInputCommandInteraction,
} from "discord.js";
import type { BotContext, SlashCommand } from "../../core/types.js";
import { checkBotPermission, formatDuration, recordModCase } from "./helpers.js";

export const purgeCommand: SlashCommand = {
  name: "purge",
  description: "Bulk delete up to 100 messages in a channel",
  moduleId: "moderation",
  toJSON() {
    return new SlashCommandBuilder()
      .setName(this.name)
      .setDescription(this.description)
      .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages)
      .addIntegerOption((o) =>
        o.setName("amount").setDescription("Messages to delete (1–100)").setMinValue(1).setMaxValue(100).setRequired(true),
      )
      .addUserOption((o) => o.setName("user").setDescription("Only delete messages from this user").setRequired(false))
      .toJSON();
  },
  async execute(interaction: ChatInputCommandInteraction, ctx: BotContext) {
    if (!interaction.guild || !interaction.channel || !("bulkDelete" in interaction.channel)) {
      await interaction.reply({ content: "❌ Purge can only be used in a server text channel.", ephemeral: true });
      return;
    }
    const bot = await interaction.guild.members.fetchMe().catch(() => null);
    const botErr = bot ? checkBotPermission(bot, PermissionFlagsBits.ManageMessages, "Manage Messages") : null;
    if (botErr) {
      await interaction.reply({ content: botErr, ephemeral: true });
      return;
    }

    const amount = interaction.options.getInteger("amount", true);
    const filterUser = interaction.options.getUser("user");
    const ch = interaction.channel as TextChannel;

    await interaction.deferReply({ ephemeral: true });
    let deletedCount = 0;
    if (filterUser) {
      const fetched = await ch.messages.fetch({ limit: Math.min(100, amount * 2) });
      const matching = fetched.filter((m) => m.author.id === filterUser.id).first(amount);
      const res = await ch.bulkDelete(matching, true);
      deletedCount = res.size;
    } else {
      const res = await ch.bulkDelete(amount, true);
      deletedCount = res.size;
    }

    await recordModCase(ctx, interaction.guild, {
      targetId: filterUser?.id ?? interaction.channelId,
      targetTag: filterUser ? filterUser.username : `#${ch.name}`,
      moderatorId: interaction.user.id,
      moderatorTag: interaction.user.username,
      action: "PURGE",
      reason: `Purged ${deletedCount} message(s) in #${ch.name}`,
    });
    await interaction.editReply(`🧹 Deleted **${deletedCount}** message(s) (Discord ignores messages older than 14 days).`);
  },
};

export const caseCommand: SlashCommand = {
  name: "case",
  description: "Inspect a moderation case by Case ID",
  moduleId: "moderation",
  toJSON() {
    return new SlashCommandBuilder()
      .setName(this.name)
      .setDescription(this.description)
      .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers)
      .addIntegerOption((o) => o.setName("case_id").setDescription("Case ID number").setMinValue(1).setRequired(true))
      .toJSON();
  },
  async execute(interaction: ChatInputCommandInteraction, ctx: BotContext) {
    if (!interaction.guild) return;
    const caseId = interaction.options.getInteger("case_id", true);
    const row = await ctx.prisma.moderationCase.findFirst({
      where: { id: caseId, guildId: interaction.guild.id },
    });
    if (!row) {
      await interaction.reply({ content: `❌ Case **#${caseId}** not found in this server.`, ephemeral: true });
      return;
    }
    const embed = new EmbedBuilder()
      .setTitle(`📋 Case #${row.id}  •  ${row.action}`)
      .setColor(0x38bdf8)
      .addFields(
        { name: "Target", value: `<@${row.targetId}> (\`${row.targetId}\`)`, inline: true },
        { name: "Moderator", value: `<@${row.moderatorId}>`, inline: true },
        ...(row.durationSec ? [{ name: "Duration", value: formatDuration(row.durationSec), inline: true }] : []),
        { name: "Reason", value: row.reason ?? "*No reason provided*", inline: false },
      )
      .setTimestamp(row.createdAt);
    await interaction.reply({ embeds: [embed], ephemeral: true });
  },
};

export const modlogsCommand: SlashCommand = {
  name: "modlogs",
  description: "View full moderation history for a user",
  moduleId: "moderation",
  toJSON() {
    return new SlashCommandBuilder()
      .setName(this.name)
      .setDescription(this.description)
      .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers)
      .addUserOption((o) => o.setName("user").setDescription("User to inspect").setRequired(true))
      .toJSON();
  },
  async execute(interaction: ChatInputCommandInteraction, ctx: BotContext) {
    if (!interaction.guild) return;
    const user = interaction.options.getUser("user", true);
    const cases = await ctx.prisma.moderationCase.findMany({
      where: { guildId: interaction.guild.id, targetId: user.id },
      orderBy: { createdAt: "desc" },
      take: 15,
    });
    const embed = new EmbedBuilder()
      .setTitle(`📜 Modlogs — ${user.username}`)
      .setColor(cases.length > 0 ? 0xf97316 : 0x22c55e)
      .setDescription(
        cases.length === 0
          ? "Clean record — zero moderation cases."
          : cases
              .map(
                (c) =>
                  `**#${c.id} [${c.action}]** ${c.reason ?? "No reason"} *(by <@${c.moderatorId}> • <t:${Math.floor(c.createdAt.getTime() / 1000)}:R>)*`,
              )
              .join("\n"),
      );
    await interaction.reply({ embeds: [embed], ephemeral: true });
  },
};

export const reasonCommand: SlashCommand = {
  name: "reason",
  description: "Update the reason on an existing moderation case",
  moduleId: "moderation",
  toJSON() {
    return new SlashCommandBuilder()
      .setName(this.name)
      .setDescription(this.description)
      .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers)
      .addIntegerOption((o) => o.setName("case_id").setDescription("Case ID number").setMinValue(1).setRequired(true))
      .addStringOption((o) => o.setName("reason").setDescription("New reason").setRequired(true))
      .toJSON();
  },
  async execute(interaction: ChatInputCommandInteraction, ctx: BotContext) {
    if (!interaction.guild) return;
    const caseId = interaction.options.getInteger("case_id", true);
    const reason = interaction.options.getString("reason", true).trim();
    const res = await ctx.prisma.moderationCase.updateMany({
      where: { id: caseId, guildId: interaction.guild.id },
      data: { reason },
    });
    await interaction.reply({
      content: res.count > 0 ? `✅ Updated **Case #${caseId}** reason to: ${reason}` : `❌ Case **#${caseId}** not found.`,
      ephemeral: true,
    });
  },
};

export const modlogCommand: SlashCommand = {
  name: "modlog",
  description: "Set or disable the moderation audit log channel",
  moduleId: "moderation",
  toJSON() {
    return new SlashCommandBuilder()
      .setName(this.name)
      .setDescription(this.description)
      .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
      .addChannelOption((o) =>
        o
          .setName("channel")
          .setDescription("Log channel (leave empty to disable)")
          .addChannelTypes(ChannelType.GuildText)
          .setRequired(false),
      )
      .toJSON();
  },
  async execute(interaction: ChatInputCommandInteraction, ctx: BotContext) {
    if (!interaction.guild) return;
    const channel = interaction.options.getChannel("channel");
    await ctx.prisma.guildConfig.upsert({
      where: { guildId: interaction.guild.id },
      update: { modLogChannelId: channel ? channel.id : null },
      create: { guildId: interaction.guild.id, modLogChannelId: channel ? channel.id : null },
    });
    await interaction.reply({
      content: channel
        ? `📋 Moderation audit logs will now be posted in <#${channel.id}>.`
        : "📋 Moderation audit log channel disabled.",
      ephemeral: true,
    });
  },
};
