import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  SlashCommandBuilder,
  type ButtonInteraction,
} from "discord.js";
import type { PrismaClient } from "@turtle/database";
import type { BotContext, SlashCommand } from "../../core/types.js";
import { ensureUser } from "../../core/user-service.js";

export type TaskEvent = "pack_daily" | "pack_weekly" | "spawn" | "match" | "trade";

export interface TaskDef {
  key: string;
  cadence: "DAILY" | "WEEKLY";
  title: string;
  goal: number;
  rewardCoins: number;
  triggers: TaskEvent[];
}

export const TASK_DEFS: TaskDef[] = [
  // Daily Tasks
  { key: "daily_pack", cadence: "DAILY", title: "Open a Daily Pack (/daily)", goal: 1, rewardCoins: 150, triggers: ["pack_daily"] },
  { key: "daily_spawn", cadence: "DAILY", title: "Catch 1 Pitch Spawn", goal: 1, rewardCoins: 200, triggers: ["spawn"] },
  { key: "daily_match", cadence: "DAILY", title: "Play 1 Match (/duel, /tactics, or /proclub)", goal: 1, rewardCoins: 250, triggers: ["match"] },
  { key: "daily_trade", cadence: "DAILY", title: "Complete 1 Player Trade (/trade)", goal: 1, rewardCoins: 300, triggers: ["trade"] },

  // Weekly Tasks
  { key: "weekly_pack", cadence: "WEEKLY", title: "Open a Weekly Pack (/weekly)", goal: 1, rewardCoins: 400, triggers: ["pack_weekly"] },
  { key: "weekly_spawns", cadence: "WEEKLY", title: "Catch 5 Pitch Spawns", goal: 5, rewardCoins: 800, triggers: ["spawn"] },
  { key: "weekly_matches", cadence: "WEEKLY", title: "Play 5 Matches", goal: 5, rewardCoins: 900, triggers: ["match"] },
  { key: "weekly_trades", cadence: "WEEKLY", title: "Complete 3 Player Trades", goal: 3, rewardCoins: 1000, triggers: ["trade"] },
];

/** Returns UTC day key YYYY-MM-DD. */
export function getDailyPeriodKey(now = new Date()): string {
  return now.toISOString().slice(0, 10);
}

/** Returns ISO week key YYYY-Wxx. */
export function getWeeklyPeriodKey(now = new Date()): string {
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, "0")}`;
}

function periodKeyFor(cadence: "DAILY" | "WEEKLY", now = new Date()): string {
  return cadence === "DAILY" ? getDailyPeriodKey(now) : getWeeklyPeriodKey(now);
}

/** Records progress for all daily and weekly tasks matching an event. */
export async function recordTaskEvent(
  prisma: PrismaClient,
  userId: string,
  event: TaskEvent,
): Promise<void> {
  const now = new Date();
  const matching = TASK_DEFS.filter((t) => t.triggers.includes(event));
  for (const task of matching) {
    const periodKey = periodKeyFor(task.cadence, now);
    await prisma.userTaskProgress.upsert({
      where: { userId_taskKey_periodKey: { userId, taskKey: task.key, periodKey } },
      update: { progress: { increment: 1 } },
      create: { userId, taskKey: task.key, periodKey, progress: 1 },
    });
  }
}

async function renderTasksView(ctx: BotContext, userId: string, username: string) {
  const user = await ensureUser(ctx.prisma, userId, username);
  const now = new Date();
  const dailyKey = getDailyPeriodKey(now);
  const weeklyKey = getWeeklyPeriodKey(now);

  const rows = await ctx.prisma.userTaskProgress.findMany({
    where: { userId, periodKey: { in: [dailyKey, weeklyKey] } },
  });
  const map = new Map(rows.map((r) => [`${r.taskKey}:${r.periodKey}`, r]));

  let claimableCoins = 0;
  const formatGroup = (cadence: "DAILY" | "WEEKLY", pKey: string) =>
    TASK_DEFS.filter((t) => t.cadence === cadence)
      .map((t) => {
        const entry = map.get(`${t.key}:${pKey}`);
        const prog = Math.min(t.goal, entry?.progress ?? 0);
        const done = prog >= t.goal;
        const claimed = entry?.claimed ?? false;
        if (done && !claimed) claimableCoins += t.rewardCoins;
        const badge = claimed ? "✅ Claimed" : done ? "🎁 Ready!" : `\`${prog}/${t.goal}\``;
        return `${badge} **${t.title}** — \`+${t.rewardCoins} Coins\``;
      })
      .join("\n");

  const embed = new EmbedBuilder()
    .setTitle(`${username}'s Daily & Weekly Tasks`)
    .setColor(claimableCoins > 0 ? 0x22c55e : 0x38bdf8)
    .setDescription(`**Balance:** \`${user.coins.toLocaleString()} Coins\``)
    .addFields(
      { name: `Daily Tasks (${dailyKey})`, value: formatGroup("DAILY", dailyKey), inline: false },
      { name: `Weekly Tasks (${weeklyKey})`, value: formatGroup("WEEKLY", weeklyKey), inline: false },
    )
    .setFooter({ text: "Complete tasks by playing matches, trading, opening packs, and catching spawns" });

  const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId(`football:tasks:claim:${userId}`)
      .setLabel(claimableCoins > 0 ? `Claim ${claimableCoins} Coins` : "Nothing to Claim")
      .setEmoji("🪙")
      .setStyle(ButtonStyle.Success)
      .setDisabled(claimableCoins === 0),
  );

  return { embed, row };
}

export const tasksCommand: SlashCommand = {
  name: "tasks",
  description: "View and claim Daily & Weekly tasks to earn Turtle Coins",
  moduleId: "football",
  toJSON() {
    return new SlashCommandBuilder()
      .setName(this.name)
      .setDescription(this.description)
      .toJSON();
  },
  async execute(interaction, ctx) {
    const { embed, row } = await renderTasksView(ctx, interaction.user.id, interaction.user.username);
    await interaction.reply({ embeds: [embed], components: [row] });
  },
};

export async function handleTasksButton(
  interaction: ButtonInteraction,
  ctx: BotContext,
): Promise<boolean> {
  if (!interaction.customId.startsWith("football:tasks:claim:")) return false;
  const ownerId = interaction.customId.slice("football:tasks:claim:".length);
  if (ownerId !== interaction.user.id) {
    await interaction.reply({ content: "❌ Run `/tasks` to claim your own rewards.", ephemeral: true });
    return true;
  }

  const now = new Date();
  const dailyKey = getDailyPeriodKey(now);
  const weeklyKey = getWeeklyPeriodKey(now);

  const earned = await ctx.prisma.$transaction(async (tx) => {
    const rows = await tx.userTaskProgress.findMany({
      where: { userId: ownerId, periodKey: { in: [dailyKey, weeklyKey] }, claimed: false },
    });
    let total = 0;
    for (const row of rows) {
      const def = TASK_DEFS.find((t) => t.key === row.taskKey && periodKeyFor(t.cadence, now) === row.periodKey);
      if (def && row.progress >= def.goal) {
        total += def.rewardCoins;
        await tx.userTaskProgress.update({ where: { id: row.id }, data: { claimed: true } });
      }
    }
    if (total > 0) {
      await tx.user.update({ where: { id: ownerId }, data: { coins: { increment: total } } });
    }
    return total;
  });

  const { embed, row } = await renderTasksView(ctx, ownerId, interaction.user.username);
  if (earned > 0) {
    embed.setFooter({ text: `Claimed +${earned} Coins!` });
  }
  await interaction.update({ embeds: [embed], components: [row] });
  return true;
}
