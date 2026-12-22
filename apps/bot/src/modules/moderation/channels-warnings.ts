import {
  ChannelType,
  EmbedBuilder,
  PermissionFlagsBits,
  SlashCommandBuilder,
  TextChannel,
  type ChatInputCommandInteraction,
} from "discord.js";
import type { BotContext, SlashCommand } from "../../core/types.js";
import { buildModActionEmbed, checkTargetHierarchy, recordModCase } from "./helpers.js";

export const purgeCommand: SlashCommand = {
  name: "purge",
  description: "Bulk delete up to 100 messages in this channel",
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
    await interaction.editReply(`🧹 Deleted **${deletedCount}** message(s) (Discord cannot bulk-delete messages older than 14 days).`);
  },
};

export const warnCommand: SlashCommand = {
  name: "warn",
  description: "Issue an official warning to a member",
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

    await ctx.prisma.warning.create({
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
        buildModActionEmbed(caseId, `Member Warned (${activeCount} active)`, `<@${user.id}>`, reason),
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
    if (!interaction.guild) {
      await interaction.reply({ content: "Moderation commands can only be used in a server.", ephemeral: true });
      return;
    }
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
                (w, i) =>
                  `**${i + 1}.** ${w.reason} *(by <@${w.moderatorId}> • <t:${Math.floor(w.createdAt.getTime() / 1000)}:R>)*`,
              )
              .join("\n"),
      );
    await interaction.reply({ embeds: [embed], ephemeral: true });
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
    if (!interaction.guild) {
      await interaction.reply({ content: "Moderation commands can only be used in a server.", ephemeral: true });
      return;
    }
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
    if (!interaction.guild) {
      await interaction.reply({ content: "Moderation commands can only be used in a server.", ephemeral: true });
      return;
    }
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

export const slowmodeCommand: SlashCommand = {
  name: "slowmode",
  description: "Set channel slowmode in seconds (0 to disable)",
  moduleId: "moderation",
  toJSON() {
    return new SlashCommandBuilder()
      .setName(this.name)
      .setDescription(this.description)
      .setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels)
      .addIntegerOption((o) =>
        o.setName("seconds").setDescription("Cooldown in seconds (0–21600)").setMinValue(0).setMaxValue(21600).setRequired(true),
      )
      .toJSON();
  },
  async execute(interaction: ChatInputCommandInteraction) {
    if (!interaction.guild || !interaction.channel || !("setRateLimitPerUser" in interaction.channel)) {
      await interaction.reply({ content: "❌ Slowmode can only be changed on server text channels.", ephemeral: true });
      return;
    }
    const seconds = interaction.options.getInteger("seconds", true);
    await (interaction.channel as TextChannel).setRateLimitPerUser(seconds);
    await interaction.reply({
      content: seconds === 0 ? "🐢 Slowmode disabled in this channel." : `🐢 Slowmode set to **${seconds}s** in this channel.`,
    });
  },
};

export const lockCommand: SlashCommand = {
  name: "lock",
  description: "Lock this channel so @everyone cannot send messages",
  moduleId: "moderation",
  toJSON() {
    return new SlashCommandBuilder()
      .setName(this.name)
      .setDescription(this.description)
      .setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels)
      .toJSON();
  },
  async execute(interaction: ChatInputCommandInteraction) {
    if (!interaction.guild || !interaction.channel || !("permissionOverwrites" in interaction.channel)) {
      await interaction.reply({ content: "❌ Can only lock server text channels.", ephemeral: true });
      return;
    }
    await (interaction.channel as TextChannel).permissionOverwrites.edit(interaction.guild.roles.everyone, {
      SendMessages: false,
    });
    await interaction.reply({ content: "🔒 Channel locked for `@everyone`." });
  },
};

export const unlockCommand: SlashCommand = {
  name: "unlock",
  description: "Unlock this channel for @everyone",
  moduleId: "moderation",
  toJSON() {
    return new SlashCommandBuilder()
      .setName(this.name)
      .setDescription(this.description)
      .setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels)
      .toJSON();
  },
  async execute(interaction: ChatInputCommandInteraction) {
    if (!interaction.guild || !interaction.channel || !("permissionOverwrites" in interaction.channel)) {
      await interaction.reply({ content: "❌ Can only unlock server text channels.", ephemeral: true });
      return;
    }
    await (interaction.channel as TextChannel).permissionOverwrites.edit(interaction.guild.roles.everyone, {
      SendMessages: null,
    });
    await interaction.reply({ content: "🔓 Channel unlocked for `@everyone`." });
  },
};
