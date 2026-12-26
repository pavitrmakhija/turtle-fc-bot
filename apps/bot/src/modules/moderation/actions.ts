import {
  PermissionFlagsBits,
  SlashCommandBuilder,
  type ChatInputCommandInteraction,
  type User,
} from "discord.js";
import type { BotContext, SlashCommand } from "../../core/types.js";
import { descWithAlias } from "./aliases.js";
import {
  buildModActionEmbed,
  checkBotPermission,
  formatDuration,
  MAX_TEMPBAN_SECONDS,
  modInvFromInteraction,
  type ModInvocation,
  notifyUserDm,
  parseDurationSeconds,
  recordModCase,
  resolveMemberAction,
} from "./helpers.js";

/** Shared kick execution used by /kick and -m vanish/@Bot vanish. */
export async function runKick(ctx: BotContext, inv: ModInvocation, user: User, reason?: string) {
  const resolved = await resolveMemberAction(inv, user.id, PermissionFlagsBits.KickMembers, "Kick Members");
  if (!resolved.ok) return;

  await notifyUserDm(user, inv.guild.name, "You were Kicked", reason);
  await resolved.target.kick(reason);
  const caseId = await recordModCase(ctx, inv.guild, {
    targetId: user.id,
    targetTag: user.username,
    moderatorId: inv.moderatorUser.id,
    moderatorTag: inv.moderatorUser.username,
    action: "KICK",
    ...(reason ? { reason } : {}),
  });
  await inv.reply({ embeds: [buildModActionEmbed(caseId, "Member Kicked", `<@${user.id}>`, reason)] });
}

/** Shared ban execution used by /ban and -m execute/@Bot execute. */
export async function runBan(ctx: BotContext, inv: ModInvocation, user: User, reason?: string, deleteDays = 0) {
  const targetMember = await inv.guild.members.fetch(user.id).catch(() => null);
  if (targetMember) {
    const resolved = await resolveMemberAction(inv, user.id, PermissionFlagsBits.BanMembers, "Ban Members");
    if (!resolved.ok) return;
  } else {
    const bot = inv.guild.members.me ?? (await inv.guild.members.fetchMe().catch(() => null));
    const botErr = bot ? checkBotPermission(bot, PermissionFlagsBits.BanMembers, "Ban Members") : null;
    if (botErr) {
      await inv.reply({ content: botErr, ephemeral: true });
      return;
    }
  }

  await notifyUserDm(user, inv.guild.name, "You were Banned", reason);
  await inv.guild.members.ban(user.id, {
    deleteMessageSeconds: Math.min(7, Math.max(0, deleteDays)) * 86400,
    ...(reason ? { reason } : {}),
  });
  const caseId = await recordModCase(ctx, inv.guild, {
    targetId: user.id,
    targetTag: user.username,
    moderatorId: inv.moderatorUser.id,
    moderatorTag: inv.moderatorUser.username,
    action: "BAN",
    ...(reason ? { reason } : {}),
  });
  await inv.reply({ embeds: [buildModActionEmbed(caseId, "User Banned", `${user.username} (\`${user.id}\`)`, reason)] });
}

/** Shared softban execution used by /softban and -m scrub/@Bot scrub. */
export async function runSoftban(ctx: BotContext, inv: ModInvocation, user: User, deleteDays = 7, reason?: string) {
  const safeDays = Math.min(7, Math.max(1, deleteDays));
  const finalReason = reason?.trim() || `Softban (${safeDays}d message cleanup)`;
  const resolved = await resolveMemberAction(inv, user.id, PermissionFlagsBits.BanMembers, "Ban Members");
  if (!resolved.ok) return;

  await notifyUserDm(user, inv.guild.name, "You were Softbanned", finalReason);
  await inv.guild.members.ban(user.id, { deleteMessageSeconds: safeDays * 86400, reason: finalReason });
  await inv.guild.members.unban(user.id, "Softban auto-unban");
  const caseId = await recordModCase(ctx, inv.guild, {
    targetId: user.id,
    targetTag: user.username,
    moderatorId: inv.moderatorUser.id,
    moderatorTag: inv.moderatorUser.username,
    action: "KICK",
    reason: `[SOFTBAN] ${finalReason}`,
  });
  await inv.reply({ embeds: [buildModActionEmbed(caseId, `Member Softbanned (${safeDays}d wiped)`, `<@${user.id}>`, finalReason)] });
}

/** Shared tempban execution used by /tempban and -m sentence/@Bot sentence. */
export async function runTempban(ctx: BotContext, inv: ModInvocation, user: User, rawDur: string, reason?: string) {
  const durationSec = parseDurationSeconds(rawDur, MAX_TEMPBAN_SECONDS);
  if (!durationSec) {
    await inv.reply({ content: "❌ Invalid duration. Examples: `30m`, `2h`, `1d`, `1w`.", ephemeral: true });
    return;
  }

  const targetMember = await inv.guild.members.fetch(user.id).catch(() => null);
  if (targetMember) {
    const resolved = await resolveMemberAction(inv, user.id, PermissionFlagsBits.BanMembers, "Ban Members");
    if (!resolved.ok) return;
  } else {
    const bot = inv.guild.members.me ?? (await inv.guild.members.fetchMe().catch(() => null));
    const botErr = bot ? checkBotPermission(bot, PermissionFlagsBits.BanMembers, "Ban Members") : null;
    if (botErr) {
      await inv.reply({ content: botErr, ephemeral: true });
      return;
    }
  }

  await notifyUserDm(user, inv.guild.name, "You were Temporarily Banned", reason, durationSec);
  await inv.guild.members.ban(user.id, { ...(reason ? { reason } : {}) });
  const caseId = await recordModCase(ctx, inv.guild, {
    targetId: user.id,
    targetTag: user.username,
    moderatorId: inv.moderatorUser.id,
    moderatorTag: inv.moderatorUser.username,
    action: "BAN",
    durationSec,
    ...(reason ? { reason } : {}),
  });
  await inv.reply({
    embeds: [buildModActionEmbed(caseId, `User Temp-Banned (${formatDuration(durationSec)})`, `${user.username} (\`${user.id}\`)`, reason)],
  });
}

/** Shared unban execution used by /unban and -m revive/@Bot revive. */
export async function runUnban(ctx: BotContext, inv: ModInvocation, userId: string, reason?: string) {
  const bot = inv.guild.members.me ?? (await inv.guild.members.fetchMe().catch(() => null));
  const botErr = bot ? checkBotPermission(bot, PermissionFlagsBits.BanMembers, "Ban Members") : null;
  if (botErr) {
    await inv.reply({ content: botErr, ephemeral: true });
    return;
  }

  try {
    const unbanned = await inv.guild.members.unban(userId.trim(), reason);
    const caseId = await recordModCase(ctx, inv.guild, {
      targetId: userId.trim(),
      targetTag: unbanned?.username ?? userId.trim(),
      moderatorId: inv.moderatorUser.id,
      moderatorTag: inv.moderatorUser.username,
      action: "UNBAN",
      ...(reason ? { reason } : {}),
    });
    await inv.reply({ embeds: [buildModActionEmbed(caseId, "User Unbanned", `<@${userId.trim()}>`, reason)] });
  } catch {
    await inv.reply({ content: "❌ Could not unban that ID (check the ID or ban list).", ephemeral: true });
  }
}

export const kickCommand: SlashCommand = {
  name: "kick",
  description: descWithAlias("kick", "Kick a member from the server"),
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
    const inv = modInvFromInteraction(interaction);
    if (!inv) { await interaction.reply({ content: "Use inside a server.", ephemeral: true }); return; }
    await runKick(ctx, inv, interaction.options.getUser("user", true), interaction.options.getString("reason") ?? undefined);
  },
};

export const banCommand: SlashCommand = {
  name: "ban",
  description: descWithAlias("ban", "Permanently ban a user"),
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
    const inv = modInvFromInteraction(interaction);
    if (!inv) { await interaction.reply({ content: "Use inside a server.", ephemeral: true }); return; }
    await runBan(
      ctx,
      inv,
      interaction.options.getUser("user", true),
      interaction.options.getString("reason") ?? undefined,
      interaction.options.getInteger("delete_days") ?? 0,
    );
  },
};

export const softbanCommand: SlashCommand = {
  name: "softban",
  description: descWithAlias("softban", "Ban & unban to wipe recent messages"),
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
    const inv = modInvFromInteraction(interaction);
    if (!inv) { await interaction.reply({ content: "Use inside a server.", ephemeral: true }); return; }
    await runSoftban(
      ctx,
      inv,
      interaction.options.getUser("user", true),
      interaction.options.getInteger("delete_days") ?? 7,
      interaction.options.getString("reason") ?? undefined,
    );
  },
};

export const tempbanCommand: SlashCommand = {
  name: "tempban",
  description: descWithAlias("tempban", "Temporarily ban with auto-unban"),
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
    const inv = modInvFromInteraction(interaction);
    if (!inv) { await interaction.reply({ content: "Use inside a server.", ephemeral: true }); return; }
    await runTempban(
      ctx,
      inv,
      interaction.options.getUser("user", true),
      interaction.options.getString("duration", true),
      interaction.options.getString("reason") ?? undefined,
    );
  },
};

export const unbanCommand: SlashCommand = {
  name: "unban",
  description: descWithAlias("unban", "Unban a user by Discord ID"),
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
    const inv = modInvFromInteraction(interaction);
    if (!inv) { await interaction.reply({ content: "Use inside a server.", ephemeral: true }); return; }
    await runUnban(ctx, inv, interaction.options.getString("user_id", true), interaction.options.getString("reason") ?? undefined);
  },
};
