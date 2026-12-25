import {
  EmbedBuilder,
  type Guild,
  type GuildMember,
  type PermissionResolvable,
  type TextBasedChannel,
  type User,
} from "discord.js";
import type { ModAction } from "@turtle/database";
import type { BotContext } from "../../core/types.js";

export const MAX_TIMEOUT_SECONDS = 28 * 24 * 60 * 60;
export const MAX_TEMPBAN_SECONDS = 365 * 24 * 60 * 60;

/** Parses compact duration strings like `30s`, `10m`, `2h`, `7d`, `2w` into seconds. */
export function parseDurationSeconds(input: string, maxSeconds = MAX_TIMEOUT_SECONDS): number | null {
  const match = input.trim().toLowerCase().match(/^(\d+)(s|m|h|d|w)$/);
  if (!match) return null;
  const amount = Number.parseInt(match[1] ?? "0", 10);
  const unit = match[2];
  if (!Number.isFinite(amount) || amount <= 0) return null;

  const mult =
    unit === "s" ? 1 : unit === "m" ? 60 : unit === "h" ? 3600 : unit === "d" ? 86400 : 604800;
  const seconds = amount * mult;
  return Math.min(seconds, maxSeconds);
}

/** Formats duration in seconds back into a readable label. */
export function formatDuration(seconds: number): string {
  if (seconds % 604800 === 0) return `${seconds / 604800}w`;
  if (seconds % 86400 === 0) return `${seconds / 86400}d`;
  if (seconds % 3600 === 0) return `${seconds / 3600}h`;
  if (seconds % 60 === 0) return `${seconds / 60}m`;
  return `${seconds}s`;
}

/** Returns a clear error string if the bot itself lacks the required Discord permission. */
export function checkBotPermission(
  botMember: GuildMember,
  perm: PermissionResolvable,
  permLabel: string,
): string | null {
  if (!botMember.permissions.has(perm)) {
    return `❌ I need the **${permLabel}** permission to execute this command.`;
  }
  return null;
}

/** Validates Discord role hierarchy before kicking, banning, timing out, warning, or nicking. */
export function checkTargetHierarchy(
  guild: Guild,
  moderator: GuildMember,
  target: GuildMember,
  botMember: GuildMember,
): string | null {
  if (target.id === moderator.id) return "❌ You cannot run moderation actions on yourself.";
  if (target.id === botMember.id) return "❌ I cannot moderate myself.";
  if (target.id === guild.ownerId) return "❌ You cannot moderate the server owner.";

  if (
    moderator.id !== guild.ownerId &&
    target.roles.highest.comparePositionTo(moderator.roles.highest) >= 0
  ) {
    return "❌ You cannot moderate a member with an equal or higher role than yours.";
  }

  if (target.roles.highest.comparePositionTo(botMember.roles.highest) >= 0) {
    return "❌ My highest role is not high enough to moderate that member.";
  }

  return null;
}

/** Sends an optional Dyno-style DM notice to the target user without failing if DMs are closed. */
export async function notifyUserDm(
  user: User,
  guildName: string,
  actionTitle: string,
  reason?: string,
  durationSec?: number,
): Promise<void> {
  const durLine = durationSec !== undefined ? `\n**Duration:** ${formatDuration(durationSec)}` : "";
  const embed = new EmbedBuilder()
    .setTitle(`🛡️ ${actionTitle} in ${guildName}`)
    .setColor(0xf97316)
    .setDescription(`**Reason:** ${reason?.trim() || "No reason provided"}${durLine}`)
    .setTimestamp();
  await user.send({ embeds: [embed] }).catch(() => undefined);
}

/** Persists a ModerationCase row and posts an audit embed to the guild's configured mod-log channel. */
export async function recordModCase(
  ctx: BotContext,
  guild: Guild,
  params: {
    targetId: string;
    targetTag: string;
    moderatorId: string;
    moderatorTag: string;
    action: ModAction;
    reason?: string;
    durationSec?: number;
  },
): Promise<number> {
  const created = await ctx.prisma.moderationCase.create({
    data: {
      guildId: guild.id,
      targetId: params.targetId,
      moderatorId: params.moderatorId,
      action: params.action,
      ...(params.reason ? { reason: params.reason } : {}),
      ...(params.durationSec !== undefined ? { durationSec: params.durationSec } : {}),
    },
  });

  const cfg = await ctx.prisma.guildConfig.findUnique({ where: { guildId: guild.id } });
  if (cfg?.modLogChannelId) {
    const channel = await guild.channels.fetch(cfg.modLogChannelId).catch(() => null);
    if (channel && channel.isTextBased() && channel.isSendable()) {
      const logEmbed = new EmbedBuilder()
        .setTitle(`🛡️ Case #${created.id}  •  ${params.action}`)
        .setColor(params.action === "UNBAN" || params.action === "UNTIMEOUT" ? 0x22c55e : 0xf97316)
        .addFields(
          { name: "Target", value: `${params.targetTag} (\`${params.targetId}\`)`, inline: true },
          { name: "Moderator", value: `<@${params.moderatorId}>`, inline: true },
          ...(params.durationSec !== undefined
            ? [{ name: "Duration", value: formatDuration(params.durationSec), inline: true }]
            : []),
          { name: "Reason", value: params.reason ?? "*No reason provided*", inline: false },
        )
        .setTimestamp(created.createdAt);

      await (channel as TextBasedChannel & { send: (p: { embeds: EmbedBuilder[] }) => Promise<unknown> })
        .send({ embeds: [logEmbed] })
        .catch(() => undefined);
    }
  }

  return created.id;
}

/** Builds a crisp confirmation embed for completed moderation actions. */
export function buildModActionEmbed(
  caseId: number | null,
  action: string,
  targetLabel: string,
  reason?: string,
): EmbedBuilder {
  return new EmbedBuilder()
    .setTitle(`🛡️ ${action}${caseId !== null ? `  •  Case #${caseId}` : ""}`)
    .setColor(0x22c55e)
    .setDescription(
      `**Target:** ${targetLabel}\n` +
        `**Reason:** ${reason?.trim() || "*No reason provided*"}`,
    );
}
