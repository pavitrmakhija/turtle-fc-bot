import type { BotContext } from "../../core/types.js";
import { recordModCase } from "./helpers.js";

/** Checks PostgreSQL every 60s for expired tempbans and automatically unbans them. */
export function startTempBanSweeper(ctx: BotContext): NodeJS.Timeout {
  const sweep = async () => {
    try {
      const tempBans = await ctx.prisma.moderationCase.findMany({
        where: { action: "BAN", durationSec: { not: null } },
        orderBy: { createdAt: "desc" },
        take: 100,
      });

      const now = Date.now();
      for (const banCase of tempBans) {
        if (!banCase.durationSec) continue;
        const expiresAt = banCase.createdAt.getTime() + banCase.durationSec * 1000;
        if (now < expiresAt) continue;

        const alreadyUnbanned = await ctx.prisma.moderationCase.findFirst({
          where: {
            guildId: banCase.guildId,
            targetId: banCase.targetId,
            action: "UNBAN",
            createdAt: { gt: banCase.createdAt },
          },
        });
        if (alreadyUnbanned) continue;

        const guild = await ctx.client.guilds.fetch(banCase.guildId).catch(() => null);
        if (!guild) continue;
        await guild.members.unban(banCase.targetId, "Tempban expired").catch(() => undefined);
        await recordModCase(ctx, guild, {
          targetId: banCase.targetId,
          targetTag: banCase.targetId,
          moderatorId: ctx.client.user?.id ?? banCase.moderatorId,
          moderatorTag: "Auto-Tempban",
          action: "UNBAN",
          reason: `Tempban expired (Case #${banCase.id})`,
        });
      }
    } catch {
      // Keep sweeper resilient on transient errors
    }
  };

  const initialTimer = setTimeout(() => void sweep(), 15_000);
  initialTimer.unref();
  return setInterval(() => void sweep(), 60_000);
}
