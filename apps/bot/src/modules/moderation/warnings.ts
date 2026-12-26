import {
  EmbedBuilder,
  PermissionFlagsBits,
  SlashCommandBuilder,
  type ChatInputCommandInteraction,
  type User,
} from "discord.js";
import type { BotContext, SlashCommand } from "../../core/types.js";
import { descWithAlias } from "./aliases.js";
import {
  buildModActionEmbed,
  checkTargetHierarchy,
  modInvFromInteraction,
  type ModInvocation,
  notifyUserDm,
  recordModCase,
} from "./helpers.js";

/** Shared warn execution used by /warn and -m strike/@Bot strike. */
export async function runWarn(ctx: BotContext, inv: ModInvocation, user: User, rawReason: string) {
  const reason = rawReason.trim();
  if (!reason) {
    await inv.reply({ content: "❌ Provide a warning reason.", ephemeral: true });
    return;
  }

  const [mod, target, bot] = await Promise.all([
    inv.guild.members.fetch(inv.moderatorUser.id).catch(() => null),
    inv.guild.members.fetch(user.id).catch(() => null),
    inv.guild.members.fetchMe().catch(() => null),
  ]);
  if (mod && target && bot) {
    const err = checkTargetHierarchy(inv.guild, mod, target, bot);
    if (err) {
      await inv.reply({ content: err, ephemeral: true });
      return;
    }
  }

  const warning = await ctx.prisma.warning.create({
    data: {
      guildId: inv.guild.id,
      userId: user.id,
      moderatorId: inv.moderatorUser.id,
      reason,
    },
  });
  const activeCount = await ctx.prisma.warning.count({
    where: { guildId: inv.guild.id, userId: user.id, active: true },
  });
  await notifyUserDm(user, inv.guild.name, `You were Warned (#${warning.id})`, reason);
  const caseId = await recordModCase(ctx, inv.guild, {
    targetId: user.id,
    targetTag: user.username,
    moderatorId: inv.moderatorUser.id,
    moderatorTag: inv.moderatorUser.username,
    action: "WARN",
    reason,
  });

  await inv.reply({
    embeds: [
      buildModActionEmbed(caseId, `Member Warned (Warn #${warning.id} • ${activeCount} active)`, `<@${user.id}>`, reason),
    ],
  });
}

/** Shared warnings inspector used by /warnings and -m crime/@Bot crime. */
export async function runWarnings(ctx: BotContext, inv: ModInvocation, user: User) {
  const list = await ctx.prisma.warning.findMany({
    where: { guildId: inv.guild.id, userId: user.id, active: true },
    orderBy: { createdAt: "desc" },
    take: 15,
  });

  const embed = new EmbedBuilder()
    .setTitle(`⚠️ Active Warnings — ${user.username}`)
    .setColor(list.length > 0 ? 0xf97316 : 0x22c55e)
    .setDescription(
      list.length === 0
        ? "No active warnings."
        : list
            .map(
              (w) =>
                `**#${w.id}** — ${w.reason} *(by <@${w.moderatorId}> • <t:${Math.floor(w.createdAt.getTime() / 1000)}:R>)*`,
            )
            .join("\n"),
    )
    .setFooter({ text: "Use /delwarn <id> (-m waive) or /clearwarns @user (-m purify)" });
  await inv.reply({ embeds: [embed], ephemeral: true });
}

/** Shared delete-warning execution used by /delwarn and -m waive/@Bot waive. */
export async function runDelwarn(ctx: BotContext, inv: ModInvocation, warningId: number) {
  if (!Number.isFinite(warningId) || warningId < 1) {
    await inv.reply({ content: "❌ Provide a valid Warning ID.", ephemeral: true });
    return;
  }
  const res = await ctx.prisma.warning.updateMany({
    where: { id: warningId, guildId: inv.guild.id, active: true },
    data: { active: false },
  });
  await inv.reply({
    content: res.count > 0 ? `✅ Removed warning **#${warningId}**.` : `❌ Active warning **#${warningId}** was not found in this server.`,
    ephemeral: true,
  });
}

/** Shared clear-warnings execution used by /clearwarns and -m purify/@Bot purify. */
export async function runClearwarns(ctx: BotContext, inv: ModInvocation, user: User) {
  const res = await ctx.prisma.warning.updateMany({
    where: { guildId: inv.guild.id, userId: user.id, active: true },
    data: { active: false },
  });
  await inv.reply({ content: `✅ Cleared **${res.count}** active warning(s) for <@${user.id}>.` });
}

export const warnCommand: SlashCommand = {
  name: "warn",
  description: descWithAlias("warn", "Issue a warning (logged & DMed)"),
  moduleId: "moderation",
  toJSON() {
    return new SlashCommandBuilder()
      .setName(this.name)
      .setDescription(this.description)
      .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers)
      .addUserOption((o) => o.setName("user").setDescription("Member to warn").setRequired(true))
      .addStringOption((o) => o.setName("reason").setDescription("Warning reason").setRequired(true))
      .toJSON();
  },
  async execute(interaction: ChatInputCommandInteraction, ctx: BotContext) {
    const inv = modInvFromInteraction(interaction);
    if (!inv) { await interaction.reply({ content: "Use inside a server.", ephemeral: true }); return; }
    await runWarn(ctx, inv, interaction.options.getUser("user", true), interaction.options.getString("reason", true));
  },
};

export const warningsCommand: SlashCommand = {
  name: "warnings",
  description: descWithAlias("warnings", "View active warnings for a member"),
  moduleId: "moderation",
  toJSON() {
    return new SlashCommandBuilder()
      .setName(this.name)
      .setDescription(this.description)
      .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers)
      .addUserOption((o) => o.setName("user").setDescription("Member to inspect").setRequired(true))
      .toJSON();
  },
  async execute(interaction: ChatInputCommandInteraction, ctx: BotContext) {
    const inv = modInvFromInteraction(interaction);
    if (!inv) return;
    await runWarnings(ctx, inv, interaction.options.getUser("user", true));
  },
};

export const delwarnCommand: SlashCommand = {
  name: "delwarn",
  description: descWithAlias("delwarn", "Delete a warning by Warning ID"),
  moduleId: "moderation",
  toJSON() {
    return new SlashCommandBuilder()
      .setName(this.name)
      .setDescription(this.description)
      .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers)
      .addIntegerOption((o) => o.setName("warning_id").setDescription("Warning ID from /warnings").setMinValue(1).setRequired(true))
      .toJSON();
  },
  async execute(interaction: ChatInputCommandInteraction, ctx: BotContext) {
    const inv = modInvFromInteraction(interaction);
    if (!inv) return;
    await runDelwarn(ctx, inv, interaction.options.getInteger("warning_id", true));
  },
};

export const clearwarnsCommand: SlashCommand = {
  name: "clearwarns",
  description: descWithAlias("clearwarns", "Clear all active warnings"),
  moduleId: "moderation",
  toJSON() {
    return new SlashCommandBuilder()
      .setName(this.name)
      .setDescription(this.description)
      .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers)
      .addUserOption((o) => o.setName("user").setDescription("Member").setRequired(true))
      .toJSON();
  },
  async execute(interaction: ChatInputCommandInteraction, ctx: BotContext) {
    const inv = modInvFromInteraction(interaction);
    if (!inv) return;
    await runClearwarns(ctx, inv, interaction.options.getUser("user", true));
  },
};
