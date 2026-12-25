import {
  PermissionFlagsBits,
  SlashCommandBuilder,
  type ChatInputCommandInteraction,
} from "discord.js";
import type { BotContext, SlashCommand } from "../../core/types.js";
import { resolveMemberContext } from "./actions.js";
import {
  buildModActionEmbed,
  formatDuration,
  notifyUserDm,
  parseDurationSeconds,
  recordModCase,
} from "./helpers.js";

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
      .addStringOption((o) => o.setName("duration").setDescription("Duration (e.g. 30s, 10m, 2h, 1d)").setRequired(true))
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

    const resolved = await resolveMemberContext(interaction, user.id, PermissionFlagsBits.ModerateMembers, "Timeout Members");
    if (!resolved.ok) return;

    await notifyUserDm(user, resolved.guild.name, "You were Timed Out", reason, durationSec);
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
    const resolved = await resolveMemberContext(interaction, user.id, PermissionFlagsBits.ModerateMembers, "Timeout Members");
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
    const resolved = await resolveMemberContext(interaction, user.id, PermissionFlagsBits.ManageNicknames, "Manage Nicknames");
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
