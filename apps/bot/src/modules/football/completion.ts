import { EmbedBuilder, SlashCommandBuilder } from "discord.js";
import type { Player, Position } from "@turtle/database";
import type { BotContext, SlashCommand } from "../../core/types.js";
import { ensureUser } from "../../core/user-service.js";

export interface CompletionStats {
  uniqueOwned: number;
  totalCatalog: number;
  totalCopies: number;
  pct: number;
  byPosition: Record<Position, { owned: number; total: number }>;
  topClubs: Array<{ club: string; owned: number; total: number }>;
  missingSample: string[];
}

function progressBar(pct: number): string {
  const filled = Math.round(Math.max(0, Math.min(100, pct)) / 10);
  return `${"🟩".repeat(filled)}${"⬛".repeat(10 - filled)}`;
}

/** Computes unique collection completion across positions and clubs. */
export function computeCompletionStats(
  allPlayers: Array<Pick<Player, "id" | "name" | "position" | "club" | "overall">>,
  ownedPlayerIds: number[],
  totalCopies: number,
): CompletionStats {
  const ownedSet = new Set(ownedPlayerIds);
  const byPosition: Record<Position, { owned: number; total: number }> = {
    GK: { owned: 0, total: 0 },
    DEF: { owned: 0, total: 0 },
    MID: { owned: 0, total: 0 },
    FWD: { owned: 0, total: 0 },
  };
  const clubMap = new Map<string, { owned: number; total: number }>();

  for (const p of allPlayers) {
    byPosition[p.position].total += 1;
    const clubEntry = clubMap.get(p.club) ?? { owned: 0, total: 0 };
    clubEntry.total += 1;
    if (ownedSet.has(p.id)) {
      byPosition[p.position].owned += 1;
      clubEntry.owned += 1;
    }
    clubMap.set(p.club, clubEntry);
  }

  const uniqueOwned = ownedSet.size;
  const totalCatalog = allPlayers.length;
  const pct = totalCatalog > 0 ? Number(((uniqueOwned / totalCatalog) * 100).toFixed(1)) : 0;

  const topClubs = Array.from(clubMap.entries())
    .map(([club, counts]) => ({ club, ...counts }))
    .filter((c) => c.owned > 0)
    .sort((a, b) => b.owned / b.total - a.owned / a.total || b.owned - a.owned)
    .slice(0, 6);

  const missingSample = [...allPlayers]
    .filter((p) => !ownedSet.has(p.id))
    .sort((a, b) => b.overall - a.overall)
    .slice(0, 5)
    .map((p) => `${p.name} (${p.overall})`);

  return {
    uniqueOwned,
    totalCatalog,
    totalCopies,
    pct,
    byPosition,
    topClubs,
    missingSample,
  };
}

export const completionCommand: SlashCommand = {
  name: "completion",
  description: "Check how much of the player & manager catalog you have filled",
  moduleId: "football",
  toJSON() {
    return new SlashCommandBuilder()
      .setName(this.name)
      .setDescription(this.description)
      .addUserOption((o) => o.setName("user").setDescription("User to check").setRequired(false))
      .toJSON();
  },
  async execute(interaction, ctx) {
    const target = interaction.options.getUser("user") ?? interaction.user;
    await ensureUser(ctx.prisma, target.id, target.username);

    const [allPlayers, userCards, totalManagers, ownedManagers] = await Promise.all([
      ctx.prisma.player.findMany({
        select: { id: true, name: true, position: true, club: true, overall: true },
      }),
      ctx.prisma.userPlayer.findMany({
        where: { userId: target.id },
        select: { playerId: true },
      }),
      ctx.prisma.manager.count(),
      ctx.prisma.userManager.count({ where: { userId: target.id } }),
    ]);

    const stats = computeCompletionStats(
      allPlayers,
      userCards.map((c) => c.playerId),
      userCards.length,
    );

    const posLines = (["FWD", "MID", "DEF", "GK"] as Position[])
      .map((pos) => {
        const s = stats.byPosition[pos];
        return `\`${pos.padEnd(3)}\` ${s.owned}/${s.total}`;
      })
      .join("  •  ");

    const clubLines =
      stats.topClubs.length > 0
        ? stats.topClubs
            .map((c) => `**${c.club}:** ${c.owned}/${c.total}`)
            .join("\n")
        : "*No clubs started yet — open `/daily` or catch spawns!*";

    const mgrPct = totalManagers > 0 ? ((ownedManagers / totalManagers) * 100).toFixed(0) : "0";

    const embed = new EmbedBuilder()
      .setTitle(`${target.username}'s Collection Completion`)
      .setColor(stats.pct >= 50 ? 0x22c55e : 0x38bdf8)
      .setDescription(
        `${progressBar(stats.pct)}  **${stats.pct}%**\n` +
          `**Players:** \`${stats.uniqueOwned} / ${stats.totalCatalog}\` unique (${stats.totalCopies} total cards)\n` +
          `**Managers:** \`${ownedManagers} / ${totalManagers}\` (${mgrPct}%)`,
      )
      .addFields(
        { name: "By Position", value: posLines, inline: false },
        { name: "Closest Club Progress", value: clubLines, inline: true },
        {
          name: "Top Missing Targets",
          value: stats.missingSample.length > 0 ? stats.missingSample.join("\n") : "🎉 All players collected!",
          inline: true,
        },
      )
      .setFooter({ text: "Open /daily, /weekly, catch chat spawns, or /trade to fill your dex" });

    await interaction.reply({ embeds: [embed] });
  },
};
