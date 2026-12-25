import {
  PermissionFlagsBits,
  SlashCommandBuilder,
  type ChatInputCommandInteraction,
  type GuildMember,
  type PermissionResolvable,
} from "discord.js";
import type { BotContext, SlashCommand } from "../../core/types.js";
import {
  buildModActionEmbed,
  checkBotPermission,
  checkTargetHierarchy,
  formatDuration,
  MAX_TEMPBAN_SECONDS,
  notifyUserDm,
  parseDurationSeconds,
  recordModCase,
} from "./helpers.js";

/** Resolves moderator, target, and bot GuildMembers while enforcing permissions & hierarchy. */
export async function resolveMemberContext(
  interaction: ChatInputCommandInteraction,
  targetUserId: string,
  requiredBotPerm: PermissionResolvable,
  permLabel: string,
): Promise<
  | { ok: false }
  | { ok: true; guild: NonNullable<ChatInputCommandInteraction["guild"]>; moderator: GuildMember; target: GuildMember; bot: GuildMember }
> {
  if (!interaction.guild) {
    await interaction.reply({ content: "Moderation commands can only be used in a server.", ephemeral: true });
    return { ok: false };
  }
  const moderator =
    interaction.guild.members.cache.get(interaction.user.id) ??
    (await interaction.guild.members.fetch(interaction.user.id).catch(() => null));
  const target =
    interaction.guild.members.cache.get(targetUserId) ??
    (await interaction.guild.members.fetch(targetUserId).catch(() => null));
  const bot =
    interaction.guild.members.me ??
    (await interaction.guild.members.fetchMe().catch(() => null));
  if (!moderator || !bot) {
    await interaction.reply({ content: "❌ Could not verify server permissions.", ephemeral: true });
    return { ok: false };
  }
  const botErr = checkBotPermission(bot, requiredBotPerm, permLabel);
  if (botErr) {
    await interaction.reply({ content: botErr, ephemeral: true });
    return { ok: false };
  }
  if (!target) {
    await interaction.reply({ content: "❌ That user is not a member of this server.", ephemeral: true });
    return { ok: false };
  }
  const err = checkTargetHierarchy(interaction.guild, moderator, target, bot);
  if (err) {
    await interaction.reply({ content: err, ephemeral: true });
    return { ok: false };
  }
  return { ok: true, guild: interaction.guild, moderator, target, bot };
}

export const kickCommand: SlashCommand = {
  name: "kick",
  description: "Kick a member from the server",
  moduleId: "moderation",
  toJSON() {
    return new SlashCommandBuilder()
      .setName(this.name)
      .setDescription(this.description)
      .setDefaultMemberPermissions(PermissionFlagsBits.KickMembers)
      .addUserOption((o) => o.setName("user").setDescription("Member to kick").setRequired(true))
      .addStringOption((o) => o.setName("reason").setDescription("Reason").setRequired(false))
      .toJSON();
  },
  async execute(interaction: ChatInputCommandInteraction, ctx: BotContext) {
    const user = interaction.options.getUser("user", true);
    const reason = interaction.options.getString("reason") ?? undefined;
    const resolved = await resolveMemberContext(interaction, user.id, PermissionFlagsBits.KickMembers, "Kick Members");
    if (!resolved.ok) return;

    await notifyUserDm(user, resolved.guild.name, "You were Kicked", reason);
    await resolved.target.kick(reason);
    const caseId = await recordModCase(ctx, resolved.guild, {
      targetId: user.id,
      targetTag: user.username,
      moderatorId: interaction.user.id,
      moderatorTag: interaction.user.username,
      action: "KICK",
      ...(reason ? { reason } : {}),
    });
    await interaction.reply({ embeds: [buildModActionEmbed(caseId, "Member Kicked", `<@${user.id}>`, reason)] });
  },
};

export const banCommand: SlashCommand = {
  name: "ban",
  description: "Permanently ban a user from the server",
  moduleId: "moderation",
  toJSON() {
    return new SlashCommandBuilder()
      .setName(this.name)
      .setDescription(this.description)
      .setDefaultMemberPermissions(PermissionFlagsBits.BanMembers)
      .addUserOption((o) => o.setName("user").setDescription("User to ban").setRequired(true))
      .addStringOption((o) => o.setName("reason").setDescription("Reason").setRequired(false))
      .addIntegerOption((o) =>
        o.setName("delete_days").setDescription("Delete message history (0–7 days)").setMinValue(0).setMaxValue(7).setRequired(false),
      )
      .toJSON();
  },
  async execute(interaction: ChatInputCommandInteraction, ctx: BotContext) {
    if (!interaction.guild) {
      await interaction.reply({ content: "Moderation commands can only be used in a server.", ephemeral: true });
      return;
    }
    const bot = await interaction.guild.members.fetchMe().catch(() => null);
    if (!bot) return;
    const botErr = checkBotPermission(bot, PermissionFlagsBits.BanMembers, "Ban Members");
    if (botErr) {
      await interaction.reply({ content: botErr, ephemeral: true });
      return;
    }

    const user = interaction.options.getUser("user", true);
    const reason = interaction.options.getString("reason") ?? undefined;
    const deleteDays = interaction.options.getInteger("delete_days") ?? 0;

    const targetMember = await interaction.guild.members.fetch(user.id).catch(() => null);
    if (targetMember) {
      const resolved = await resolveMemberContext(interaction, user.id, PermissionFlagsBits.BanMembers, "Ban Members");
      if (!resolved.ok) return;
    }

    await notifyUserDm(user, interaction.guild.name, "You were Banned", reason);
    await interaction.guild.members.ban(user.id, {
      deleteMessageSeconds: deleteDays * 86400,
      ...(reason ? { reason } : {}),
    });
    const caseId = await recordModCase(ctx, interaction.guild, {
      targetId: user.id,
      targetTag: user.username,
      moderatorId: interaction.user.id,
      moderatorTag: interaction.user.username,
      action: "BAN",
      ...(reason ? { reason } : {}),
    });
    await interaction.reply({ embeds: [buildModActionEmbed(caseId, "User Banned", `${user.username} (\`${user.id}\`)`, reason)] });
  },
};

export const softbanCommand: SlashCommand = {
  name: "softban",
  description: "Ban and immediately unban to clear a user's recent messages",
  moduleId: "moderation",
  toJSON() {
    return new SlashCommandBuilder()
      .setName(this.name)
      .setDescription(this.description)
      .setDefaultMemberPermissions(PermissionFlagsBits.BanMembers)
      .addUserOption((o) => o.setName("user").setDescription("Member to softban").setRequired(true))
      .addIntegerOption((o) =>
        o.setName("delete_days").setDescription("Days of messages to delete (1–7, default 7)").setMinValue(1).setMaxValue(7).setRequired(false),
      )
      .addStringOption((o) => o.setName("reason").setDescription("Reason").setRequired(false))
      .toJSON();
  },
  async execute(interaction: ChatInputCommandInteraction, ctx: BotContext) {
    const user = interaction.options.getUser("user", true);
    const deleteDays = interaction.options.getInteger("delete_days") ?? 7;
    const reason = interaction.options.getString("reason") ?? `Softban (${deleteDays}d message cleanup)`;
    const resolved = await resolveMemberContext(interaction, user.id, PermissionFlagsBits.BanMembers, "Ban Members");
    if (!resolved.ok) return;

    await notifyUserDm(user, resolved.guild.name, "You were Softbanned", reason);
    await resolved.guild.members.ban(user.id, { deleteMessageSeconds: deleteDays * 86400, reason });
    await resolved.guild.members.unban(user.id, "Softban auto-unban");
    const caseId = await recordModCase(ctx, resolved.guild, {
      targetId: user.id,
      targetTag: user.username,
      moderatorId: interaction.user.id,
      moderatorTag: interaction.user.username,
      action: "KICK",
      reason: `[SOFTBAN] ${reason}`,
    });
    await interaction.reply({ embeds: [buildModActionEmbed(caseId, `Member Softbanned (${deleteDays}d wiped)`, `<@${user.id}>`, reason)] });
  },
};

export const tempbanCommand: SlashCommand = {
  name: "tempban",
  description: "Temporarily ban a user (e.g. 1h, 1d, 7d) with auto-unban",
  moduleId: "moderation",
  toJSON() {
    return new SlashCommandBuilder()
      .setName(this.name)
      .setDescription(this.description)
      .setDefaultMemberPermissions(PermissionFlagsBits.BanMembers)
      .addUserOption((o) => o.setName("user").setDescription("User to temporarily ban").setRequired(true))
      .addStringOption((o) => o.setName("duration").setDescription("Duration (e.g. 30m, 2h, 1d, 1w)").setRequired(true))
      .addStringOption((o) => o.setName("reason").setDescription("Reason").setRequired(false))
      .toJSON();
  },
  async execute(interaction: ChatInputCommandInteraction, ctx: BotContext) {
    if (!interaction.guild) {
      await interaction.reply({ content: "Moderation commands can only be used in a server.", ephemeral: true });
      return;
    }
    const user = interaction.options.getUser("user", true);
    const rawDur = interaction.options.getString("duration", true);
    const reason = interaction.options.getString("reason") ?? undefined;
    const durationSec = parseDurationSeconds(rawDur, MAX_TEMPBAN_SECONDS);
    if (!durationSec) {
      await interaction.reply({ content: "❌ Invalid duration. Examples: `30m`, `2h`, `1d`, `1w`.", ephemeral: true });
      return;
    }

    const targetMember = await interaction.guild.members.fetch(user.id).catch(() => null);
    if (targetMember) {
      const resolved = await resolveMemberContext(interaction, user.id, PermissionFlagsBits.BanMembers, "Ban Members");
      if (!resolved.ok) return;
    } else {
      const bot = await interaction.guild.members.fetchMe().catch(() => null);
      const botErr = bot ? checkBotPermission(bot, PermissionFlagsBits.BanMembers, "Ban Members") : null;
      if (botErr) {
        await interaction.reply({ content: botErr, ephemeral: true });
        return;
      }
    }

    await notifyUserDm(user, interaction.guild.name, "You were Temporarily Banned", reason, durationSec);
    await interaction.guild.members.ban(user.id, { ...(reason ? { reason } : {}) });
    const caseId = await recordModCase(ctx, interaction.guild, {
      targetId: user.id,
      targetTag: user.username,
      moderatorId: interaction.user.id,
      moderatorTag: interaction.user.username,
      action: "BAN",
      durationSec,
      ...(reason ? { reason } : {}),
    });
    await interaction.reply({
      embeds: [buildModActionEmbed(caseId, `User Temp-Banned (${formatDuration(durationSec)})`, `${user.username} (\`${user.id}\`)`, reason)],
    });
  },
};

export const unbanCommand: SlashCommand = {
  name: "unban",
  description: "Unban a user by Discord ID",
  moduleId: "moderation",
  toJSON() {
    return new SlashCommandBuilder()
      .setName(this.name)
      .setDescription(this.description)
      .setDefaultMemberPermissions(PermissionFlagsBits.BanMembers)
      .addStringOption((o) => o.setName("user_id").setDescription("Banned user's Discord ID").setRequired(true))
      .addStringOption((o) => o.setName("reason").setDescription("Reason").setRequired(false))
      .toJSON();
  },
  async execute(interaction: ChatInputCommandInteraction, ctx: BotContext) {
    if (!interaction.guild) {
      await interaction.reply({ content: "Moderation commands can only be used in a server.", ephemeral: true });
      return;
    }
    const bot = await interaction.guild.members.fetchMe().catch(() => null);
    const botErr = bot ? checkBotPermission(bot, PermissionFlagsBits.BanMembers, "Ban Members") : null;
    if (botErr) {
      await interaction.reply({ content: botErr, ephemeral: true });
      return;
    }

    const userId = interaction.options.getString("user_id", true).trim();
    const reason = interaction.options.getString("reason") ?? undefined;
    try {
      const unbanned = await interaction.guild.members.unban(userId, reason);
      const caseId = await recordModCase(ctx, interaction.guild, {
        targetId: userId,
        targetTag: unbanned?.username ?? userId,
        moderatorId: interaction.user.id,
        moderatorTag: interaction.user.username,
        action: "UNBAN",
        ...(reason ? { reason } : {}),
      });
      await interaction.reply({ embeds: [buildModActionEmbed(caseId, "User Unbanned", `<@${userId}>`, reason)] });
    } catch {
      await interaction.reply({ content: "❌ Could not unban that ID (check the ID or ban list).", ephemeral: true });
    }
  },
};
