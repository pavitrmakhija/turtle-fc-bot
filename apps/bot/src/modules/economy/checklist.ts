import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  SlashCommandBuilder,
  type ButtonInteraction,
  type ChatInputCommandInteraction,
} from "discord.js";
import type { BotContext, SlashCommand } from "../../core/types.js";
import { COIN_BUTTON_EMOJI, creditTuc, econInvDeferred, type EconInvocation, ensureEconomyUser, formatTuc, GEM_EMOJI, getUtcDateKey, TUC_EMOJI, TUC_NAME, updateSafe } from "./helpers.js";

export interface EconChecklistTask {
  key: "daily" | "cookie" | "social" | "gamble" | "win_bet";
  label: string;
  target: number;
  reward: number;
}

export const ECON_CHECKLIST_TASKS: readonly EconChecklistTask[] = [
  { key: "daily", label: "Claim `/daily` TUC reward", target: 1, reward: 150 },
  { key: "cookie", label: "Send a `/cookie` to a friend", target: 1, reward: 150 },
  { key: "social", label: "Use `/pray` or `/curse`", target: 1, reward: 100 },
  { key: "gamble", label: "Play 3 betting games (`/coinflip`, `/bj`, `/slots`, `/highlow`, `/mines`)", target: 3, reward: 350 },
  { key: "win_bet", label: "Win any betting game", target: 1, reward: 250 },
];

export const CHECKLIST_FULL_BONUS = 500;

async function buildChecklistView(ctx: BotContext, userId: string, username: string) {
  const user = await ensureEconomyUser(ctx, userId, username);
  const periodKey = getUtcDateKey();
  const rows = await ctx.prisma.userTaskProgress.findMany({
    where: { userId, periodKey },
  });
  const byKey = new Map(rows.map((r) => [r.taskKey, r]));

  let claimableCount = 0;
  let allComplete = true;
  const lines = ECON_CHECKLIST_TASKS.map((task) => {
    const rec = byKey.get(task.key);
    const prog = Math.min(task.target, rec?.progress ?? 0);
    const done = prog >= task.target;
    const claimed = rec?.claimed ?? false;
    if (!done) allComplete = false;
    if (done && !claimed) claimableCount++;

    const icon = claimed ? "✅" : done ? "🎁" : "⬜";
    return `${icon} **${task.label}** — \`${prog}/${task.target}\` (+${task.reward} ${TUC_NAME})`;
  });

  const bonusRow = byKey.get("checklist_bonus");
  const bonusEligible = allComplete && !(bonusRow?.claimed ?? false);
  if (bonusEligible) claimableCount++;

  const embed = new EmbedBuilder()
    .setTitle("📋 OwO Daily TUC Checklist")
    .setColor(0x22c55e)
    .setDescription(
      `${lines.join("\n")}\n\n` +
        `${GEM_EMOJI} **Full Completion Bonus:** ${bonusRow?.claimed ? "✅ Claimed" : allComplete ? "🎁 Ready (+500 TUC!)" : `⬜ Complete all 5 (+${CHECKLIST_FULL_BONUS} ${TUC_NAME})`}\n` +
        `${TUC_EMOJI} **Balance:** ${formatTuc(user.coins)}`,
    )
    .setFooter({ text: `Resets daily at 00:00 UTC (${periodKey})` });

  const buttonRow = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId(`econ:cl:claim:${userId}`)
      .setLabel(claimableCount > 0 ? `Claim Rewards (${claimableCount})` : "No Rewards Ready")
      .setEmoji(COIN_BUTTON_EMOJI)
      .setStyle(claimableCount > 0 ? ButtonStyle.Success : ButtonStyle.Secondary)
      .setDisabled(claimableCount === 0),
  );

  return { embed, components: [buttonRow] };
}

/** Shared checklist viewer used by /checklist and `tuc checklist` / `tuc cl`. */
export async function runChecklist(ctx: BotContext, inv: EconInvocation) {
  const view = await buildChecklistView(ctx, inv.user.id, inv.user.username);
  await inv.reply({ embeds: [view.embed], components: view.components });
}

export const checklistCommand: SlashCommand = {
  name: "checklist",
  description: "View your daily TUC checklist & quests and claim bonus rewards",
  moduleId: "economy",
  toJSON() {
    return new SlashCommandBuilder().setName(this.name).setDescription(this.description).toJSON();
  },
  async execute(interaction: ChatInputCommandInteraction, ctx: BotContext) {
    const inv = await econInvDeferred(interaction);
    await runChecklist(ctx, inv);
  },
};

/** Handles claiming completed OwO-style daily checklist tasks & full-sweep bonus. */
export async function handleChecklistButton(interaction: ButtonInteraction, ctx: BotContext): Promise<boolean> {
  if (!interaction.customId.startsWith("econ:cl:")) return false;
  const [, , , ownerId] = interaction.customId.split(":");
  if (ownerId !== interaction.user.id) {
    await interaction.reply({ content: "Run `/checklist` to claim your own daily tasks!", ephemeral: true });
    return true;
  }

  await interaction.deferUpdate();
  const periodKey = getUtcDateKey();
  const rows = await ctx.prisma.userTaskProgress.findMany({ where: { userId: ownerId, periodKey } });
  const byKey = new Map(rows.map((r) => [r.taskKey, r]));

  let payout = 0;
  let allComplete = true;

  for (const task of ECON_CHECKLIST_TASKS) {
    const rec = byKey.get(task.key);
    if ((rec?.progress ?? 0) < task.target) {
      allComplete = false;
      continue;
    }
    if (rec && !rec.claimed) {
      const updated = await ctx.prisma.userTaskProgress.updateMany({
        where: { id: rec.id, claimed: false },
        data: { claimed: true },
      });
      if (updated.count === 1) payout += task.reward;
    }
  }

  if (allComplete) {
    const alreadyBonus = byKey.get("checklist_bonus")?.claimed ?? false;
    if (!alreadyBonus) {
      const bonusCreate = await ctx.prisma.userTaskProgress
        .create({
          data: { userId: ownerId, taskKey: "checklist_bonus", periodKey, progress: 1, claimed: true },
        })
        .catch(() => null);
      if (bonusCreate) payout += CHECKLIST_FULL_BONUS;
    }
  }

  if (payout > 0) {
    await creditTuc(ctx, ownerId, interaction.user.username, payout);
  }

  const view = await buildChecklistView(ctx, ownerId, interaction.user.username);
  await updateSafe(interaction, { embeds: [view.embed], components: view.components });
  if (payout > 0) {
    await interaction.followUp({ content: `🎁 Claimed ${formatTuc(payout)} from your daily checklist!`, ephemeral: true });
  }
  return true;
}
