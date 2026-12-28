import {
  EmbedBuilder,
  type ChatInputCommandInteraction,
  type Guild,
  type GuildMember,
  type GuildTextBasedChannel,
  type Message,
  type PermissionResolvable,
  type TextBasedChannel,
  type User,
} from "discord.js";
import type { ModAction } from "@turtle/database";
import type { BotContext } from "../../core/types.js";

export const MAX_TIMEOUT_SECONDS = 28 * 24 * 60 * 60;
export const MAX_TEMPBAN_SECONDS = 365 * 24 * 60 * 60;

export interface ModInvocation {
  guild: Guild;
  channelId: string;
  channel: GuildTextBasedChannel | null;
  moderatorUser: User;
  reply: (payload: { content?: string; embeds?: EmbedBuilder[]; ephemeral?: boolean }) => Promise<unknown>;
}

/** Wraps a slash command interaction into a uniform moderation invocation. */
export function modInvFromInteraction(interaction: ChatInputCommandInteraction): ModInvocation | null {
  if (!interaction.guild) return null;
  const ch = interaction.channel?.isTextBased() && !interaction.channel.isDMBased() ? interaction.channel : null;
  return {
    guild: interaction.guild,
    channelId: interaction.channelId,
    channel: ch,
    moderatorUser: interaction.user,
    reply: (payload) =>
      interaction.deferred || interaction.replied
        ? interaction.editReply({
            ...(payload.content !== undefined ? { content: payload.content } : {}),
            ...(payload.embeds !== undefined ? { embeds: payload.embeds } : {}),
          })
        : interaction.reply(payload),
  };
}

/** Immediately acknowledges a Discord slash interaction before running DB/REST moderation checks. */
export async function modInvDeferred(
  interaction: ChatInputCommandInteraction,
  ephemeral = false,
): Promise<ModInvocation | null> {
  if (!interaction.guild) {
    await interaction.reply({ content: "Moderation commands can only be used in a server.", ephemeral: true });
    return null;
  }
  await interaction.deferReply({ ephemeral });
  return modInvFromInteraction(interaction);
}

/** Wraps a chat message (-m / @Bot) into a uniform moderation invocation. */
export function modInvFromMessage(message: Message): ModInvocation | null {
  if (!message.guild) return null;
  const ch = message.channel.isTextBased() && !message.channel.isDMBased() ? message.channel : null;
  return {
    guild: message.guild,
    channelId: message.channelId,
    channel: ch,
    moderatorUser: message.author,
    reply: (payload) =>
      message.reply({
        ...(payload.content ? { content: payload.content } : {}),
        ...(payload.embeds ? { embeds: payload.embeds } : {}),
        allowedMentions: { repliedUser: false },
      }),
  };
}

/** Parses compact duration strings like `30s`, `10m`, `2h`, `7d`, `2w` into seconds. */
export function parseDurationSeconds(input: string, maxSeconds = MAX_TIMEOUT_SECONDS): number | null {
  const match = input.trim().toLowerCase().match(/^(\d+)(s|m|h|d|w)$/);
  if (!match) return null;
  const amount = Number.parseInt(match[1] ?? "0", 10);
  const unit = match[2];
  if (!Number.isFinite(amount) || amount <= 0) return null;

  const mult =
    unit === "s" ? 1 : unit === "m" ? 60 : unit === "h" ? 3600 : unit === "d" ? 86400 : 604800;
  return Math.min(amount * mult, maxSeconds);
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

/** Resolves moderator, target, and bot GuildMembers while enforcing permissions & hierarchy. */
export async function resolveMemberAction(
  inv: ModInvocation,
  targetUserId: string,
  requiredPerm: PermissionResolvable,
  permLabel: string,
): Promise<{ ok: false } | { ok: true; moderator: GuildMember; target: GuildMember; bot: GuildMember }> {
  const moderator =
    inv.guild.members.cache.get(inv.moderatorUser.id) ??
    (await inv.guild.members.fetch(inv.moderatorUser.id).catch(() => null));
  const target =
    inv.guild.members.cache.get(targetUserId) ??
    (await inv.guild.members.fetch(targetUserId).catch(() => null));
  const bot =
    inv.guild.members.me ??
    (await inv.guild.members.fetchMe().catch(() => null));

  if (!moderator || !bot) {
    await inv.reply({ content: "❌ Could not verify server permissions.", ephemeral: true });
    return { ok: false };
  }
  if (!moderator.permissions.has(requiredPerm)) {
    await inv.reply({ content: `❌ You need the **${permLabel}** permission to use this command.`, ephemeral: true });
    return { ok: false };
  }
  const botErr = checkBotPermission(bot, requiredPerm, permLabel);
  if (botErr) {
    await inv.reply({ content: botErr, ephemeral: true });
    return { ok: false };
  }
  if (!target) {
    await inv.reply({ content: "❌ That user is not a member of this server.", ephemeral: true });
    return { ok: false };
  }
  const err = checkTargetHierarchy(inv.guild, moderator, target, bot);
  if (err) {
    await inv.reply({ content: err, ephemeral: true });
    return { ok: false };
  }
  return { ok: true, moderator, target, bot };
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

  void (async () => {
    try {
      const cfg = await ctx.prisma.guildConfig.findUnique({ where: { guildId: guild.id } });
      if (!cfg?.modLogChannelId) return;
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
    } catch {
      // Keep audit channel dispatch non-blocking and resilient
    }
  })();

  return created.id;
}

/** Verified Tenor CDN direct GIFs for all 9 member moderation actions. */
export const MOD_ACTION_GIFS = {
  kick: "https://media.tenor.com/pPBMCBgaORAAAAAC/wizard-cat-vanish.gif",
  ban: "https://media.tenor.com/uBXw33B8tlIAAAAC/thor-banhammer.gif",
  softban: "https://media.tenor.com/309dd7OpamIAAAAC/cleaning-mr-clean.gif",
  tempban: "https://media.tenor.com/Z4kMX8n6h9wAAAAC/judge-gavel.gif",
  unban: "https://media.tenor.com/tIlyxf7OAuYAAAAC/mercy-reverse.gif",
  timeout: "https://media.tenor.com/2461PN-Hf2sAAAAC/will-arnett-jail.gif",
  untimeout: "https://media.tenor.com/Go6ccoIzxEkAAAAC/lustiger-ben-jailbreak.gif",
  nick: "https://media.tenor.com/lRWm2Dq6srMAAAAC/mask-off-ethan-hunt.gif",
  role: "https://media.tenor.com/3q3qbn_OFNQAAAAC/king-crown.gif",
} as const;

/** Builds a crisp confirmation embed for completed moderation actions, optionally with a GIF. */
export function buildModActionEmbed(
  caseId: number | null,
  action: string,
  targetOrHeadline: string,
  reason?: string,
  gifUrl?: string,
): EmbedBuilder {
  const isHeadline = targetOrHeadline.includes(" has been ") || targetOrHeadline.includes(" identity ");
  const desc = isHeadline
    ? `**${targetOrHeadline}**${reason !== undefined ? `\n**Reason:** ${reason.trim() || "*No reason provided*"}` : ""}`
    : `**Target:** ${targetOrHeadline}\n**Reason:** ${reason?.trim() || "*No reason provided*"}`;
  const embed = new EmbedBuilder()
    .setTitle(`🛡️ ${action}${caseId !== null ? `  •  Case #${caseId}` : ""}`)
    .setColor(0x22c55e)
    .setDescription(desc);
  if (gifUrl) embed.setImage(gifUrl);
  return embed;
}
