import {
  ChannelType,
  EmbedBuilder,
  PermissionFlagsBits,
  SlashCommandBuilder,
  TextChannel,
  type ChatInputCommandInteraction,
  type User,
} from "discord.js";
import type { BotContext, SlashCommand } from "../../core/types.js";
import { descWithAlias } from "./aliases.js";
import { checkBotPermission, formatDuration, modInvFromInteraction, type ModInvocation, recordModCase } from "./helpers.js";

/** Shared bulk purge handler used by /purge and -m shred/@Bot shred. */
export async function runPurge(ctx: BotContext, inv: ModInvocation, amount: number, filterUser?: User | null) {
  if (!Number.isFinite(amount) || amount < 1 || amount > 100) {
    await inv.reply({ content: "❌ Purge amount must be between `1` and `100`.", ephemeral: true });
    return;
  }
  const ch = inv.channel as TextChannel | null;
  if (!ch || !("bulkDelete" in ch)) {
    await inv.reply({ content: "❌ Purge can only be used in a server text channel.", ephemeral: true });
    return;
  }
  const bot = inv.guild.members.me ?? (await inv.guild.members.fetchMe().catch(() => null));
  const botErr = bot ? checkBotPermission(bot, PermissionFlagsBits.ManageMessages, "Manage Messages") : null;
  if (botErr) { await inv.reply({ content: botErr, ephemeral: true }); return; }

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

  await recordModCase(ctx, inv.guild, {
    targetId: filterUser?.id ?? inv.channelId,
    targetTag: filterUser ? filterUser.username : `#${ch.name}`,
    moderatorId: inv.moderatorUser.id,
    moderatorTag: inv.moderatorUser.username,
    action: "PURGE",
    reason: `Purged ${deletedCount} message(s) in #${ch.name}`,
  });
  await inv.reply({ content: `🧹 Deleted **${deletedCount}** message(s) (Discord ignores messages older than 14 days).`, ephemeral: true });
}

/** Shared case lookup used by /case and -m verdict/@Bot verdict. */
export async function runCase(ctx: BotContext, inv: ModInvocation, caseId: number) {
  if (!Number.isFinite(caseId) || caseId < 1) {
    await inv.reply({ content: "❌ Provide a valid Case ID.", ephemeral: true });
    return;
  }
  const row = await ctx.prisma.moderationCase.findFirst({ where: { id: caseId, guildId: inv.guild.id } });
  if (!row) {
    await inv.reply({ content: `❌ Case **#${caseId}** not found in this server.`, ephemeral: true });
    return;
  }
  const embed = new EmbedBuilder()
    .setTitle(`📋 Case #${row.id}  •  ${row.action}`)
    .setColor(0x38bdf8)
    .addFields(
      { name: "Target", value: `<@${row.targetId}> (\`${row.targetId}\`)`, inline: true },
      { name: "Moderator", value: `<@${row.moderatorId}>`, inline: true },
      ...(row.durationSec ? [{ name: "Duration", value: formatDuration(row.durationSec), inline: true }] : []),
      { name: "Reason", value: row.reason ?? "*No reason provided*", inline: false },
    )
    .setTimestamp(row.createdAt);
  await inv.reply({ embeds: [embed], ephemeral: true });
}

/** Shared modlog history lookup used by /modlogs and -m record/@Bot record. */
export async function runModlogs(ctx: BotContext, inv: ModInvocation, user: User) {
  const cases = await ctx.prisma.moderationCase.findMany({
    where: { guildId: inv.guild.id, targetId: user.id },
    orderBy: { createdAt: "desc" },
    take: 15,
  });
  const embed = new EmbedBuilder()
    .setTitle(`📜 Modlogs — ${user.username}`)
    .setColor(cases.length > 0 ? 0xf97316 : 0x22c55e)
    .setDescription(
      cases.length === 0
        ? "Clean record — zero moderation cases."
        : cases
            .map(
              (c) =>
                `**#${c.id} [${c.action}]** ${c.reason ?? "No reason"} *(by <@${c.moderatorId}> • <t:${Math.floor(c.createdAt.getTime() / 1000)}:R>)*`,
            )
            .join("\n"),
    );
  await inv.reply({ embeds: [embed], ephemeral: true });
}

/** Shared case reason updater used by /reason and -m revise/@Bot revise. */
export async function runReason(ctx: BotContext, inv: ModInvocation, caseId: number, rawReason: string) {
  const reason = rawReason.trim();
  if (!Number.isFinite(caseId) || caseId < 1 || !reason) {
    await inv.reply({ content: "❌ Provide a valid Case ID and new reason.", ephemeral: true });
    return;
  }
  const res = await ctx.prisma.moderationCase.updateMany({
    where: { id: caseId, guildId: inv.guild.id },
    data: { reason },
  });
  await inv.reply({
    content: res.count > 0 ? `✅ Updated **Case #${caseId}** reason to: ${reason}` : `❌ Case **#${caseId}** not found.`,
    ephemeral: true,
  });
}

/** Shared audit log channel config used by /modlog and -m archive/@Bot archive. */
export async function runModlog(ctx: BotContext, inv: ModInvocation, channelId?: string | null) {
  await ctx.prisma.guildConfig.upsert({
    where: { guildId: inv.guild.id },
    update: { modLogChannelId: channelId ?? null },
    create: { guildId: inv.guild.id, modLogChannelId: channelId ?? null },
  });
  await inv.reply({
    content: channelId
      ? `📋 Moderation audit logs will now be posted in <#${channelId}>.`
      : "📋 Moderation audit log channel disabled.",
    ephemeral: true,
  });
}

export const purgeCommand: SlashCommand = {
  name: "purge",
  description: descWithAlias("purge", "Bulk delete 1–100 messages"),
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
    const inv = modInvFromInteraction(interaction);
    if (!inv) { await interaction.reply({ content: "Use inside a server.", ephemeral: true }); return; }
    await interaction.deferReply({ ephemeral: true });
    await runPurge(ctx, { ...inv, reply: (p) => interaction.editReply(p) }, interaction.options.getInteger("amount", true), interaction.options.getUser("user"));
  },
};

export const caseCommand: SlashCommand = {
  name: "case",
  description: descWithAlias("case", "Inspect a moderation case by ID"),
  moduleId: "moderation",
  toJSON() {
    return new SlashCommandBuilder()
      .setName(this.name)
      .setDescription(this.description)
      .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers)
      .addIntegerOption((o) => o.setName("case_id").setDescription("Case ID number").setMinValue(1).setRequired(true))
      .toJSON();
  },
  async execute(interaction: ChatInputCommandInteraction, ctx: BotContext) {
    const inv = modInvFromInteraction(interaction);
    if (!inv) return;
    await runCase(ctx, inv, interaction.options.getInteger("case_id", true));
  },
};

export const modlogsCommand: SlashCommand = {
  name: "modlogs",
  description: descWithAlias("modlogs", "View full moderation history"),
  moduleId: "moderation",
  toJSON() {
    return new SlashCommandBuilder()
      .setName(this.name)
      .setDescription(this.description)
      .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers)
      .addUserOption((o) => o.setName("user").setDescription("User to inspect").setRequired(true))
      .toJSON();
  },
  async execute(interaction: ChatInputCommandInteraction, ctx: BotContext) {
    const inv = modInvFromInteraction(interaction);
    if (!inv) return;
    await runModlogs(ctx, inv, interaction.options.getUser("user", true));
  },
};

export const reasonCommand: SlashCommand = {
  name: "reason",
  description: descWithAlias("reason", "Update a moderation case reason"),
  moduleId: "moderation",
  toJSON() {
    return new SlashCommandBuilder()
      .setName(this.name)
      .setDescription(this.description)
      .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers)
      .addIntegerOption((o) => o.setName("case_id").setDescription("Case ID number").setMinValue(1).setRequired(true))
      .addStringOption((o) => o.setName("reason").setDescription("New reason").setRequired(true))
      .toJSON();
  },
  async execute(interaction: ChatInputCommandInteraction, ctx: BotContext) {
    const inv = modInvFromInteraction(interaction);
    if (!inv) return;
    await runReason(ctx, inv, interaction.options.getInteger("case_id", true), interaction.options.getString("reason", true));
  },
};

export const modlogCommand: SlashCommand = {
  name: "modlog",
  description: descWithAlias("modlog", "Set or disable audit log channel"),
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
    const inv = modInvFromInteraction(interaction);
    if (!inv) return;
    await runModlog(ctx, inv, interaction.options.getChannel("channel")?.id ?? null);
  },
};
