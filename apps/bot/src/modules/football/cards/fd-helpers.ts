import type { Player, PrismaClient, UserPlayer } from "@turtle/database";

export const MAX_UPGRADE_LEVEL = 5;

/** Coin cost to upgrade a card from (nextLevel - 1) to nextLevel. */
export function getUpgradeCost(nextLevel: number): number {
  return Math.max(1, nextLevel) * 250;
}

/** Effective OVR including training/upgrade level. */
export function getEffectiveOvr(card: Pick<UserPlayer, "upgradeLevel"> & { player: Pick<Player, "overall"> }): number {
  return card.player.overall + card.upgradeLevel;
}

/** Formats a concise one-line label for an owned card. */
export function formatOwnedCardLine(
  card: UserPlayer & { player: Player; squadSlot?: { id: string } | null },
  prefix?: string,
): string {
  const fav = card.isFavorite ? "⭐ " : "";
  const lvl = card.upgradeLevel > 0 ? `+${card.upgradeLevel}` : "";
  const xi = card.squadSlot ? " `[XI]`" : "";
  return `${prefix ?? ""}${fav}**${card.player.name}** — \`${card.player.overall}${lvl} ${card.player.exactPos}\` • ${card.player.club}${xi}`;
}

/** Autocomplete helper returning up to 25 owned cards matching user input. */
export async function autocompleteOwnedCards(
  prisma: PrismaClient,
  userId: string,
  query: string,
  opts?: { unslottedOnly?: boolean; minLevel?: number },
) {
  const focused = query.trim().toLowerCase();
  const cards = await prisma.userPlayer.findMany({
    where: {
      userId,
      ...(opts?.unslottedOnly ? { squadSlot: null } : {}),
      ...(opts?.minLevel ? { upgradeLevel: { gte: opts.minLevel } } : {}),
    },
    include: { player: true },
    orderBy: [{ isFavorite: "desc" }, { player: { overall: "desc" } }, { obtainedAt: "desc" }],
    take: 80,
  });

  const filtered = focused
    ? cards.filter(
        (c) =>
          c.player.name.toLowerCase().includes(focused) ||
          c.player.club.toLowerCase().includes(focused),
      )
    : cards;

  return filtered.slice(0, 25).map((c) => {
    const fav = c.isFavorite ? "⭐ " : "";
    const lvl = c.upgradeLevel > 0 ? ` (+${c.upgradeLevel})` : "";
    return {
      name: `${fav}${c.player.name}${lvl} — ${c.player.overall} ${c.player.exactPos} • ${c.player.club}`.slice(0, 100),
      value: c.id,
    };
  });
}
