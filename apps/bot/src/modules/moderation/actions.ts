import {
  PermissionFlagsBits,
  SlashCommandBuilder,
  type ChatInputCommandInteraction,
  type GuildMember,
} from "discord.js";
import type { BotContext, SlashCommand } from "../../core/types.js";
import {
  buildModActionEmbed,
  checkTargetHierarchy,
  formatDuration,
  parseDurationSeconds,
  recordModCase,
} from "./helpers.js";

async function resolveMemberContext(
  interaction: ChatInputCommandInteraction,
  targetUserId: string,
): Promise<
  | { ok: false }
  | { ok: true; guild: NonNullable<ChatInputCommandInteraction["guild"]>; moderator: GuildMember; target: GuildMember; bot: GuildMember }
> {
  if (!interaction.guild) {
    await interaction.reply({ content: "Moderation commands can only be used in a server.", ephemeral: true });
    return { ok: false };
  }
  const [moderator, target, bot] = await Promise.all([
    interaction.guild.members.fetch(interaction.user.id).catch(() => null),
    interaction.guild.members.fetch(targetUserId).catch(() => null),
    interaction.guild.members.fetchMe().catch(() => null),
  ]);
  if (!moderator || !bot) {
    await interaction.reply({ content: "❌ Could not verify server permissions.", ephemeral: true });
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
    const resolved = await resolveMemberContext(interaction, user.id);
    if (!resolved.ok) return;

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
  description: "Ban a user from the server",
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
    const user = interaction.options.getUser("user", true);
    const reason = interaction.options.getString("reason") ?? undefined;
    const deleteDays = interaction.options.getInteger("delete_days") ?? 0;

    const targetMember = await interaction.guild.members.fetch(user.id).catch(() => null);
    if (targetMember) {
      const resolved = await resolveMemberContext(interaction, user.id);
      if (!resolved.ok) return;
    }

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

export const timeoutCommand: SlashCommand = {
  name: "timeout",
  description: "Timeout/mute a member (e.g. 10m, 2h, 1d)",
  moduleId: "moderation",
  toJSON() {
    return new SlashCommandBuilder()
      .setName(this.name)
      .setDescription(this.description)
      .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers)
      .addUserOption((o) => o.setName("user").setDescription("Member to timeout").setRequired(true))
      .addStringOption((o) => o.setName("duration").setDescription("Duration (e.g. 10m, 2h, 1d)").setRequired(true))
      .addStringOption((o) => o.setName("reason").setDescription("Reason").setRequired(false))
      .toJSON();
  },
  async execute(interaction: ChatInputCommandInteraction, ctx: BotContext) {
    const user = interaction.options.getUser("user", true);
    const rawDur = interaction.options.getString("duration", true);
    const reason = interaction.options.getString("reason") ?? undefined;
    const durationSec = parseDurationSeconds(rawDur);
    if (!durationSec) {
      await interaction.reply({ content: "❌ Invalid duration. Examples: `30s`, `10m`, `2h`, `7d` (max 28d).", ephemeral: true });
      return;
    }

    const resolved = await resolveMemberContext(interaction, user.id);
    if (!resolved.ok) return;

    await resolved.target.timeout(durationSec * 1000, reason);
    const caseId = await recordModCase(ctx, resolved.guild, {
      targetId: user.id,
      targetTag: user.username,
      moderatorId: interaction.user.id,
      moderatorTag: interaction.user.username,
      action: "TIMEOUT",
      durationSec,
      ...(reason ? { reason } : {}),
    });
    await interaction.reply({
      embeds: [buildModActionEmbed(caseId, `Member Timed Out (${formatDuration(durationSec)})`, `<@${user.id}>`, reason)],
    });
  },
};

export const untimeoutCommand: SlashCommand = {
  name: "untimeout",
  description: "Remove an active timeout from a member",
  moduleId: "moderation",
  toJSON() {
    return new SlashCommandBuilder()
      .setName(this.name)
      .setDescription(this.description)
      .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers)
      .addUserOption((o) => o.setName("user").setDescription("Member to untimeout").setRequired(true))
      .addStringOption((o) => o.setName("reason").setDescription("Reason").setRequired(false))
      .toJSON();
  },
  async execute(interaction: ChatInputCommandInteraction, ctx: BotContext) {
    const user = interaction.options.getUser("user", true);
    const reason = interaction.options.getString("reason") ?? undefined;
    const resolved = await resolveMemberContext(interaction, user.id);
    if (!resolved.ok) return;

    await resolved.target.timeout(null, reason);
    const caseId = await recordModCase(ctx, resolved.guild, {
      targetId: user.id,
      targetTag: user.username,
      moderatorId: interaction.user.id,
      moderatorTag: interaction.user.username,
      action: "UNTIMEOUT",
      ...(reason ? { reason } : {}),
    });
    await interaction.reply({ embeds: [buildModActionEmbed(caseId, "Timeout Removed", `<@${user.id}>`, reason)] });
  },
};

export const nickCommand: SlashCommand = {
  name: "nick",
  description: "Change or reset a member's server nickname",
  moduleId: "moderation",
  toJSON() {
    return new SlashCommandBuilder()
      .setName(this.name)
      .setDescription(this.description)
      .setDefaultMemberPermissions(PermissionFlagsBits.ManageNicknames)
      .addUserOption((o) => o.setName("user").setDescription("Member").setRequired(true))
      .addStringOption((o) =>
        o.setName("nickname").setDescription("New nickname (leave empty to reset)").setMaxLength(32).setRequired(false),
      )
      .toJSON();
  },
  async execute(interaction: ChatInputCommandInteraction, ctx: BotContext) {
    const user = interaction.options.getUser("user", true);
    const nickname = interaction.options.getString("nickname")?.trim() || null;
    const resolved = await resolveMemberContext(interaction, user.id);
    if (!resolved.ok) return;

    await resolved.target.setNickname(nickname, `Changed by ${interaction.user.username}`);
    const caseId = await recordModCase(ctx, resolved.guild, {
      targetId: user.id,
      targetTag: user.username,
      moderatorId: interaction.user.id,
      moderatorTag: interaction.user.username,
      action: "NICK",
      reason: nickname ? `Nickname set to "${nickname}"` : "Nickname reset",
    });
    await interaction.reply({
      embeds: [
        buildModActionEmbed(
          caseId,
          "Nickname Updated",
          `<@${user.id}>`,
          nickname ? `Set to **${nickname}**` : "Reset to username",
        ),
      ],
    });
  },
};
