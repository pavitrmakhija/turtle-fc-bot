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
  formatDuration,
  modInvFromInteraction,
  type ModInvocation,
  notifyUserDm,
  parseDurationSeconds,
  recordModCase,
  resolveMemberAction,
} from "./helpers.js";

/** Shared timeout execution used by /timeout and -m jail/@Bot jail. */
export async function runTimeout(ctx: BotContext, inv: ModInvocation, user: User, rawDur: string, reason?: string) {
  const durationSec = parseDurationSeconds(rawDur);
  if (!durationSec) {
    await inv.reply({ content: "❌ Invalid duration. Examples: `30s`, `10m`, `2h`, `7d` (max 28d).", ephemeral: true });
    return;
  }

  const resolved = await resolveMemberAction(inv, user.id, PermissionFlagsBits.ModerateMembers, "Timeout Members");
  if (!resolved.ok) return;

  await notifyUserDm(user, inv.guild.name, "You were Timed Out", reason, durationSec);
  await resolved.target.timeout(durationSec * 1000, reason);
  const caseId = await recordModCase(ctx, inv.guild, {
    targetId: user.id,
    targetTag: user.username,
    moderatorId: inv.moderatorUser.id,
    moderatorTag: inv.moderatorUser.username,
    action: "TIMEOUT",
    durationSec,
    ...(reason ? { reason } : {}),
  });
  await inv.reply({
    embeds: [buildModActionEmbed(caseId, `Member Timed Out (${formatDuration(durationSec)})`, `<@${user.id}>`, reason)],
  });
}

/** Shared untimeout execution used by /untimeout and -m bail/@Bot bail. */
export async function runUntimeout(ctx: BotContext, inv: ModInvocation, user: User, reason?: string) {
  const resolved = await resolveMemberAction(inv, user.id, PermissionFlagsBits.ModerateMembers, "Timeout Members");
  if (!resolved.ok) return;

  await resolved.target.timeout(null, reason);
  const caseId = await recordModCase(ctx, inv.guild, {
    targetId: user.id,
    targetTag: user.username,
    moderatorId: inv.moderatorUser.id,
    moderatorTag: inv.moderatorUser.username,
    action: "UNTIMEOUT",
    ...(reason ? { reason } : {}),
  });
  await inv.reply({ embeds: [buildModActionEmbed(caseId, "Timeout Removed", `<@${user.id}>`, reason)] });
}

/** Shared nickname execution used by /nick and -m identity/@Bot identity. */
export async function runNick(ctx: BotContext, inv: ModInvocation, user: User, rawNickname?: string) {
  const nickname = rawNickname?.trim().slice(0, 32) || null;
  const resolved = await resolveMemberAction(inv, user.id, PermissionFlagsBits.ManageNicknames, "Manage Nicknames");
  if (!resolved.ok) return;

  await resolved.target.setNickname(nickname, `Changed by ${inv.moderatorUser.username}`);
  const caseId = await recordModCase(ctx, inv.guild, {
    targetId: user.id,
    targetTag: user.username,
    moderatorId: inv.moderatorUser.id,
    moderatorTag: inv.moderatorUser.username,
    action: "NICK",
    reason: nickname ? `Nickname set to "${nickname}"` : "Nickname reset",
  });
  await inv.reply({
    embeds: [
      buildModActionEmbed(
        caseId,
        "Nickname Updated",
        `<@${user.id}>`,
        nickname ? `Set to **${nickname}**` : "Reset to username",
      ),
    ],
  });
}

export const timeoutCommand: SlashCommand = {
  name: "timeout",
  description: descWithAlias("timeout", "Timeout/mute a member (30s–28d)"),
  moduleId: "moderation",
  toJSON() {
    return new SlashCommandBuilder()
      .setName(this.name)
      .setDescription(this.description)
      .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers)
      .addUserOption((o) => o.setName("user").setDescription("Member to timeout").setRequired(true))
      .addStringOption((o) => o.setName("duration").setDescription("Duration (e.g. 30s, 10m, 2h, 1d)").setRequired(true))
      .addStringOption((o) => o.setName("reason").setDescription("Reason").setRequired(false))
      .toJSON();
  },
  async execute(interaction: ChatInputCommandInteraction, ctx: BotContext) {
    const inv = modInvFromInteraction(interaction);
    if (!inv) { await interaction.reply({ content: "Use inside a server.", ephemeral: true }); return; }
    await runTimeout(
      ctx,
      inv,
      interaction.options.getUser("user", true),
      interaction.options.getString("duration", true),
      interaction.options.getString("reason") ?? undefined,
    );
  },
};

export const untimeoutCommand: SlashCommand = {
  name: "untimeout",
  description: descWithAlias("untimeout", "Remove an active timeout"),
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
    const inv = modInvFromInteraction(interaction);
    if (!inv) { await interaction.reply({ content: "Use inside a server.", ephemeral: true }); return; }
    await runUntimeout(ctx, inv, interaction.options.getUser("user", true), interaction.options.getString("reason") ?? undefined);
  },
};

export const nickCommand: SlashCommand = {
  name: "nick",
  description: descWithAlias("nick", "Change or reset a member's nickname"),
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
    const inv = modInvFromInteraction(interaction);
    if (!inv) { await interaction.reply({ content: "Use inside a server.", ephemeral: true }); return; }
    await runNick(ctx, inv, interaction.options.getUser("user", true), interaction.options.getString("nickname") ?? undefined);
  },
};
