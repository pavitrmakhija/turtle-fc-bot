import {
  ChannelType,
  PermissionFlagsBits,
  SlashCommandBuilder,
  TextChannel,
  type ChatInputCommandInteraction,
} from "discord.js";
import type { BotContext, SlashCommand } from "../../core/types.js";
import { checkBotPermission } from "./helpers.js";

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
      .addChannelOption((o) =>
        o.setName("channel").setDescription("Target channel (defaults to current)").addChannelTypes(ChannelType.GuildText).setRequired(false),
      )
      .toJSON();
  },
  async execute(interaction: ChatInputCommandInteraction) {
    if (!interaction.guild) {
      await interaction.reply({ content: "❌ Can only be used in a server.", ephemeral: true });
      return;
    }
    const bot = await interaction.guild.members.fetchMe().catch(() => null);
    const botErr = bot ? checkBotPermission(bot, PermissionFlagsBits.ManageChannels, "Manage Channels") : null;
    if (botErr) {
      await interaction.reply({ content: botErr, ephemeral: true });
      return;
    }
    const seconds = interaction.options.getInteger("seconds", true);
    const ch = (interaction.options.getChannel("channel") ?? interaction.channel) as TextChannel | null;
    if (!ch || !("setRateLimitPerUser" in ch)) {
      await interaction.reply({ content: "❌ Select a server text channel.", ephemeral: true });
      return;
    }
    await ch.setRateLimitPerUser(seconds);
    await interaction.reply({
      content: seconds === 0 ? `🐢 Slowmode disabled in <#${ch.id}>.` : `🐢 Slowmode set to **${seconds}s** in <#${ch.id}>.`,
    });
  },
};

export const lockCommand: SlashCommand = {
  name: "lock",
  description: "Lock a channel so @everyone cannot send messages",
  moduleId: "moderation",
  toJSON() {
    return new SlashCommandBuilder()
      .setName(this.name)
      .setDescription(this.description)
      .setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels)
      .addChannelOption((o) =>
        o.setName("channel").setDescription("Channel to lock (defaults to current)").addChannelTypes(ChannelType.GuildText).setRequired(false),
      )
      .addStringOption((o) => o.setName("reason").setDescription("Reason").setRequired(false))
      .toJSON();
  },
  async execute(interaction: ChatInputCommandInteraction) {
    if (!interaction.guild) return;
    const bot = await interaction.guild.members.fetchMe().catch(() => null);
    const botErr = bot ? checkBotPermission(bot, PermissionFlagsBits.ManageChannels, "Manage Channels") : null;
    if (botErr) {
      await interaction.reply({ content: botErr, ephemeral: true });
      return;
    }
    const ch = (interaction.options.getChannel("channel") ?? interaction.channel) as TextChannel | null;
    const reason = interaction.options.getString("reason")?.trim();
    if (!ch || !("permissionOverwrites" in ch)) {
      await interaction.reply({ content: "❌ Can only lock server text channels.", ephemeral: true });
      return;
    }
    await ch.permissionOverwrites.edit(interaction.guild.roles.everyone, { SendMessages: false });
    await interaction.reply({
      content: `🔒 <#${ch.id}> locked for \`@everyone\`.${reason ? ` **Reason:** ${reason}` : ""}`,
    });
  },
};

export const unlockCommand: SlashCommand = {
  name: "unlock",
  description: "Unlock a channel for @everyone",
  moduleId: "moderation",
  toJSON() {
    return new SlashCommandBuilder()
      .setName(this.name)
      .setDescription(this.description)
      .setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels)
      .addChannelOption((o) =>
        o.setName("channel").setDescription("Channel to unlock (defaults to current)").addChannelTypes(ChannelType.GuildText).setRequired(false),
      )
      .toJSON();
  },
  async execute(interaction: ChatInputCommandInteraction) {
    if (!interaction.guild) return;
    const bot = await interaction.guild.members.fetchMe().catch(() => null);
    const botErr = bot ? checkBotPermission(bot, PermissionFlagsBits.ManageChannels, "Manage Channels") : null;
    if (botErr) {
      await interaction.reply({ content: botErr, ephemeral: true });
      return;
    }
    const ch = (interaction.options.getChannel("channel") ?? interaction.channel) as TextChannel | null;
    if (!ch || !("permissionOverwrites" in ch)) {
      await interaction.reply({ content: "❌ Can only unlock server text channels.", ephemeral: true });
      return;
    }
    await ch.permissionOverwrites.edit(interaction.guild.roles.everyone, { SendMessages: null });
    await interaction.reply({ content: `🔓 <#${ch.id}> unlocked for \`@everyone\`.` });
  },
};

export const roleCommand: SlashCommand = {
  name: "role",
  description: "Add, remove, or toggle a role on a member",
  moduleId: "moderation",
  toJSON() {
    return new SlashCommandBuilder()
      .setName(this.name)
      .setDescription(this.description)
      .setDefaultMemberPermissions(PermissionFlagsBits.ManageRoles)
      .addStringOption((o) =>
        o
          .setName("action")
          .setDescription("Action")
          .addChoices(
            { name: "Add", value: "add" },
            { name: "Remove", value: "remove" },
            { name: "Toggle", value: "toggle" },
          )
          .setRequired(true),
      )
      .addUserOption((o) => o.setName("user").setDescription("Target member").setRequired(true))
      .addRoleOption((o) => o.setName("role").setDescription("Role to assign/remove").setRequired(true))
      .toJSON();
  },
  async execute(interaction: ChatInputCommandInteraction, _ctx: BotContext) {
    if (!interaction.guild) return;
    const action = interaction.options.getString("action", true);
    const user = interaction.options.getUser("user", true);
    const role = interaction.options.getRole("role", true);

    const [mod, target, bot] = await Promise.all([
      interaction.guild.members.fetch(interaction.user.id).catch(() => null),
      interaction.guild.members.fetch(user.id).catch(() => null),
      interaction.guild.members.fetchMe().catch(() => null),
    ]);
    if (!mod || !target || !bot) {
      await interaction.reply({ content: "❌ Member not found in this server.", ephemeral: true });
      return;
    }
    const botErr = checkBotPermission(bot, PermissionFlagsBits.ManageRoles, "Manage Roles");
    if (botErr) {
      await interaction.reply({ content: botErr, ephemeral: true });
      return;
    }
    if (role.position >= bot.roles.highest.position || role.managed) {
      await interaction.reply({ content: "❌ My role is not high enough to manage that role (or it's a managed bot role).", ephemeral: true });
      return;
    }
    if (mod.id !== interaction.guild.ownerId && role.position >= mod.roles.highest.position) {
      await interaction.reply({ content: "❌ You cannot assign/remove a role equal to or higher than yours.", ephemeral: true });
      return;
    }

    const hasRole = target.roles.cache.has(role.id);
    const shouldAdd = action === "add" || (action === "toggle" && !hasRole);
    if (shouldAdd) {
      await target.roles.add(role.id, `Updated by ${interaction.user.username}`);
      await interaction.reply({ content: `✅ Added role <@&${role.id}> to <@${target.id}>.` });
    } else {
      await target.roles.remove(role.id, `Updated by ${interaction.user.username}`);
      await interaction.reply({ content: `✅ Removed role <@&${role.id}> from <@${target.id}>.` });
    }
  },
};
