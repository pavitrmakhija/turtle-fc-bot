import {
  ChannelType,
  PermissionFlagsBits,
  SlashCommandBuilder,
  TextChannel,
  type ChatInputCommandInteraction,
  type Role,
  type User,
} from "discord.js";
import type { SlashCommand } from "../../core/types.js";
import { descWithAlias } from "./aliases.js";
import { buildModActionEmbed, checkBotPermission, MOD_ACTION_GIFS, modInvDeferred, type ModInvocation } from "./helpers.js";

/** Shared slowmode handler used by /slowmode and -m throttle/@Bot throttle. */
export async function runSlowmode(inv: ModInvocation, seconds: number, targetCh?: TextChannel | null) {
  if (!Number.isFinite(seconds) || seconds < 0 || seconds > 21600) {
    await inv.reply({ content: "❌ Slowmode seconds must be between `0` and `21600`.", ephemeral: true });
    return;
  }
  const bot = inv.guild.members.me ?? (await inv.guild.members.fetchMe().catch(() => null));
  const botErr = bot ? checkBotPermission(bot, PermissionFlagsBits.ManageChannels, "Manage Channels") : null;
  if (botErr) { await inv.reply({ content: botErr, ephemeral: true }); return; }

  const ch = (targetCh ?? inv.channel) as TextChannel | null;
  if (!ch || !("setRateLimitPerUser" in ch)) {
    await inv.reply({ content: "❌ Select a server text channel.", ephemeral: true });
    return;
  }
  await ch.setRateLimitPerUser(seconds);
  await inv.reply({
    content: seconds === 0 ? `🐢 Slowmode disabled in <#${ch.id}>.` : `🐢 Slowmode set to **${seconds}s** in <#${ch.id}>.`,
  });
}

/** Shared lock handler used by /lock and -m lockdown/@Bot lockdown. */
export async function runLock(inv: ModInvocation, targetCh?: TextChannel | null, reason?: string) {
  const bot = inv.guild.members.me ?? (await inv.guild.members.fetchMe().catch(() => null));
  const botErr = bot ? checkBotPermission(bot, PermissionFlagsBits.ManageChannels, "Manage Channels") : null;
  if (botErr) { await inv.reply({ content: botErr, ephemeral: true }); return; }

  const ch = (targetCh ?? inv.channel) as TextChannel | null;
  if (!ch || !("permissionOverwrites" in ch)) {
    await inv.reply({ content: "❌ Can only lock server text channels.", ephemeral: true });
    return;
  }
  await ch.permissionOverwrites.edit(inv.guild.roles.everyone, { SendMessages: false });
  await inv.reply({ content: `🔒 <#${ch.id}> locked for \`@everyone\`.${reason ? ` **Reason:** ${reason}` : ""}` });
}

/** Shared unlock handler used by /unlock and -m reopen/@Bot reopen. */
export async function runUnlock(inv: ModInvocation, targetCh?: TextChannel | null) {
  const bot = inv.guild.members.me ?? (await inv.guild.members.fetchMe().catch(() => null));
  const botErr = bot ? checkBotPermission(bot, PermissionFlagsBits.ManageChannels, "Manage Channels") : null;
  if (botErr) { await inv.reply({ content: botErr, ephemeral: true }); return; }

  const ch = (targetCh ?? inv.channel) as TextChannel | null;
  if (!ch || !("permissionOverwrites" in ch)) {
    await inv.reply({ content: "❌ Can only unlock server text channels.", ephemeral: true });
    return;
  }
  await ch.permissionOverwrites.edit(inv.guild.roles.everyone, { SendMessages: null });
  await inv.reply({ content: `🔓 <#${ch.id}> unlocked for \`@everyone\`.` });
}

/** Shared role handler used by /role and -m entitle/@Bot entitle. */
export async function runRole(inv: ModInvocation, action: "add" | "remove" | "toggle", user: User, role: Role) {
  const [mod, target, bot] = await Promise.all([
    inv.guild.members.fetch(inv.moderatorUser.id).catch(() => null),
    inv.guild.members.fetch(user.id).catch(() => null),
    inv.guild.members.fetchMe().catch(() => null),
  ]);
  if (!mod || !target || !bot) {
    await inv.reply({ content: "❌ Member not found in this server.", ephemeral: true });
    return;
  }
  if (!mod.permissions.has(PermissionFlagsBits.ManageRoles)) {
    await inv.reply({ content: "❌ You need the **Manage Roles** permission.", ephemeral: true });
    return;
  }
  const botErr = checkBotPermission(bot, PermissionFlagsBits.ManageRoles, "Manage Roles");
  if (botErr) { await inv.reply({ content: botErr, ephemeral: true }); return; }

  if (role.position >= bot.roles.highest.position || role.managed) {
    await inv.reply({ content: "❌ My role is not high enough to manage that role (or it's a managed role).", ephemeral: true });
    return;
  }
  if (mod.id !== inv.guild.ownerId && role.position >= mod.roles.highest.position) {
    await inv.reply({ content: "❌ You cannot assign/remove a role equal to or higher than yours.", ephemeral: true });
    return;
  }

  const hasRole = target.roles.cache.has(role.id);
  const shouldAdd = action === "add" || (action === "toggle" && !hasRole);
  if (shouldAdd) {
    await target.roles.add(role.id, `Updated by ${inv.moderatorUser.username}`);
    await inv.reply({
      embeds: [buildModActionEmbed(null, "Entitled", `<@${target.id}> has been entitled with <@&${role.id}>!`, undefined, MOD_ACTION_GIFS.role)],
    });
  } else {
    await target.roles.remove(role.id, `Updated by ${inv.moderatorUser.username}`);
    await inv.reply({
      embeds: [buildModActionEmbed(null, "Title Revoked", `<@&${role.id}> has been removed from <@${target.id}>!`, undefined, MOD_ACTION_GIFS.role)],
    });
  }
}

export const slowmodeCommand: SlashCommand = {
  name: "slowmode",
  description: descWithAlias("slowmode", "Set channel slowmode (0–21600s)"),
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
    const inv = await modInvDeferred(interaction);
    if (!inv) return;
    await runSlowmode(inv, interaction.options.getInteger("seconds", true), interaction.options.getChannel("channel") as TextChannel | null);
  },
};

export const lockCommand: SlashCommand = {
  name: "lock",
  description: descWithAlias("lock", "Lock a channel for @everyone"),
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
    const inv = await modInvDeferred(interaction);
    if (!inv) return;
    await runLock(inv, interaction.options.getChannel("channel") as TextChannel | null, interaction.options.getString("reason")?.trim());
  },
};

export const unlockCommand: SlashCommand = {
  name: "unlock",
  description: descWithAlias("unlock", "Unlock a channel for @everyone"),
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
    const inv = await modInvDeferred(interaction);
    if (!inv) return;
    await runUnlock(inv, interaction.options.getChannel("channel") as TextChannel | null);
  },
};

export const roleCommand: SlashCommand = {
  name: "role",
  description: descWithAlias("role", "Add, remove, or toggle a member's role"),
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
  async execute(interaction: ChatInputCommandInteraction) {
    const inv = await modInvDeferred(interaction);
    if (!inv) return;
    const action = interaction.options.getString("action", true) as "add" | "remove" | "toggle";
    const user = interaction.options.getUser("user", true);
    const role = interaction.options.getRole("role", true) as Role;
    await runRole(inv, action, user, role);
  },
};
