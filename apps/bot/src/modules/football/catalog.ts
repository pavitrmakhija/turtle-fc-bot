import type { Player, Position, PrismaClient, Rarity, UserPlayer } from "@turtle/database";

export const RARITY_META: Record<
  Rarity,
  { label: string; emoji: string; color: number }
> = {
  BRONZE: { label: "Bronze", emoji: "🟤", color: 0xcd7f32 },
  SILVER: { label: "Silver", emoji: "⚪", color: 0xbdc3c7 },
  GOLD: { label: "Gold", emoji: "🟡", color: 0xf1c40f },
  HERO: { label: "Hero", emoji: "🦸", color: 0xf97316 },
  SPECIAL: { label: "Special", emoji: "💎", color: 0x3498db },
  ICON: { label: "Icon", emoji: "👑", color: 0xf5e6c4 },
};

export interface FormationSlotDef {
  index: number;
  role: Position;
  label: string;
  xPct: number;
  yPct: number;
}

export const MENTALITIES = ["Balanced", "Attacking", "Counter", "High Press"] as const;

export const FORMATIONS: Record<string, FormationSlotDef[]> = {
  "4-2-3-1": [
    { index: 0, role: "GK", label: "GK", xPct: 50, yPct: 89 },
    { index: 1, role: "DEF", label: "LB", xPct: 16, yPct: 71 },
    { index: 2, role: "DEF", label: "LCB", xPct: 38, yPct: 74 },
    { index: 3, role: "DEF", label: "RCB", xPct: 62, yPct: 74 },
    { index: 4, role: "DEF", label: "RB", xPct: 84, yPct: 71 },
    { index: 5, role: "MID", label: "LDM", xPct: 36, yPct: 54 },
    { index: 6, role: "MID", label: "RDM", xPct: 64, yPct: 54 },
    { index: 7, role: "MID", label: "LAM", xPct: 18, yPct: 34 },
    { index: 8, role: "MID", label: "CAM", xPct: 50, yPct: 36 },
    { index: 9, role: "MID", label: "RAM", xPct: 82, yPct: 34 },
    { index: 10, role: "FWD", label: "ST", xPct: 50, yPct: 15 },
  ],
  "4-3-3": [
    { index: 0, role: "GK", label: "GK", xPct: 50, yPct: 89 },
    { index: 1, role: "DEF", label: "LB", xPct: 16, yPct: 71 },
    { index: 2, role: "DEF", label: "LCB", xPct: 38, yPct: 74 },
    { index: 3, role: "DEF", label: "RCB", xPct: 62, yPct: 74 },
    { index: 4, role: "DEF", label: "RB", xPct: 84, yPct: 71 },
    { index: 5, role: "MID", label: "LCM", xPct: 26, yPct: 48 },
    { index: 6, role: "MID", label: "CM", xPct: 50, yPct: 52 },
    { index: 7, role: "MID", label: "RCM", xPct: 74, yPct: 48 },
    { index: 8, role: "FWD", label: "LW", xPct: 18, yPct: 22 },
    { index: 9, role: "FWD", label: "ST", xPct: 50, yPct: 15 },
    { index: 10, role: "FWD", label: "RW", xPct: 82, yPct: 22 },
  ],
  "4-3-3 Attack": [
    { index: 0, role: "GK", label: "GK", xPct: 50, yPct: 89 },
    { index: 1, role: "DEF", label: "LB", xPct: 16, yPct: 71 },
    { index: 2, role: "DEF", label: "LCB", xPct: 38, yPct: 74 },
    { index: 3, role: "DEF", label: "RCB", xPct: 62, yPct: 74 },
    { index: 4, role: "DEF", label: "RB", xPct: 84, yPct: 71 },
    { index: 5, role: "MID", label: "LCM", xPct: 28, yPct: 52 },
    { index: 6, role: "MID", label: "CAM", xPct: 50, yPct: 36 },
    { index: 7, role: "MID", label: "RCM", xPct: 72, yPct: 52 },
    { index: 8, role: "FWD", label: "LW", xPct: 18, yPct: 21 },
    { index: 9, role: "FWD", label: "ST", xPct: 50, yPct: 14 },
    { index: 10, role: "FWD", label: "RW", xPct: 82, yPct: 21 },
  ],
  "4-4-2": [
    { index: 0, role: "GK", label: "GK", xPct: 50, yPct: 89 },
    { index: 1, role: "DEF", label: "LB", xPct: 16, yPct: 71 },
    { index: 2, role: "DEF", label: "LCB", xPct: 38, yPct: 74 },
    { index: 3, role: "DEF", label: "RCB", xPct: 62, yPct: 74 },
    { index: 4, role: "DEF", label: "RB", xPct: 84, yPct: 71 },
    { index: 5, role: "MID", label: "LM", xPct: 16, yPct: 45 },
    { index: 6, role: "MID", label: "LCM", xPct: 39, yPct: 48 },
    { index: 7, role: "MID", label: "RCM", xPct: 61, yPct: 48 },
    { index: 8, role: "MID", label: "RM", xPct: 84, yPct: 45 },
    { index: 9, role: "FWD", label: "LST", xPct: 35, yPct: 18 },
    { index: 10, role: "FWD", label: "RST", xPct: 65, yPct: 18 },
  ],
  "3-5-2": [
    { index: 0, role: "GK", label: "GK", xPct: 50, yPct: 89 },
    { index: 1, role: "DEF", label: "LCB", xPct: 24, yPct: 73 },
    { index: 2, role: "DEF", label: "CB", xPct: 50, yPct: 75 },
    { index: 3, role: "DEF", label: "RCB", xPct: 76, yPct: 73 },
    { index: 4, role: "MID", label: "LM", xPct: 15, yPct: 45 },
    { index: 5, role: "MID", label: "LDM", xPct: 36, yPct: 53 },
    { index: 6, role: "MID", label: "CAM", xPct: 50, yPct: 35 },
    { index: 7, role: "MID", label: "RDM", xPct: 64, yPct: 53 },
    { index: 8, role: "MID", label: "RM", xPct: 85, yPct: 45 },
    { index: 9, role: "FWD", label: "LST", xPct: 35, yPct: 17 },
    { index: 10, role: "FWD", label: "RST", xPct: 65, yPct: 17 },
  ],
  "4-1-2-1-2": [
    { index: 0, role: "GK", label: "GK", xPct: 50, yPct: 89 },
    { index: 1, role: "DEF", label: "LB", xPct: 16, yPct: 71 },
    { index: 2, role: "DEF", label: "LCB", xPct: 38, yPct: 74 },
    { index: 3, role: "DEF", label: "RCB", xPct: 62, yPct: 74 },
    { index: 4, role: "DEF", label: "RB", xPct: 84, yPct: 71 },
    { index: 5, role: "MID", label: "CDM", xPct: 50, yPct: 57 },
    { index: 6, role: "MID", label: "LM", xPct: 20, yPct: 43 },
    { index: 7, role: "MID", label: "RM", xPct: 80, yPct: 43 },
    { index: 8, role: "MID", label: "CAM", xPct: 50, yPct: 34 },
    { index: 9, role: "FWD", label: "LST", xPct: 35, yPct: 17 },
    { index: 10, role: "FWD", label: "RST", xPct: 65, yPct: 17 },
  ],
};

export type RarityWeights = Record<Rarity, number>;

export const SPAWN_WEIGHTS: RarityWeights = {
  BRONZE: 44,
  SILVER: 32,
  GOLD: 18,
  HERO: 2.5,
  SPECIAL: 2.9,
  ICON: 0.6,
};

export const DAILY_PACK_WEIGHTS: RarityWeights = {
  BRONZE: 36,
  SILVER: 36,
  GOLD: 20,
  HERO: 3.5,
  SPECIAL: 3.7,
  ICON: 0.8,
};

export const WEEKLY_PACK_WEIGHTS: RarityWeights = {
  BRONZE: 12,
  SILVER: 33,
  GOLD: 38,
  HERO: 7,
  SPECIAL: 8,
  ICON: 2,
};

export const WEEKLY_GUARANTEE_WEIGHTS: RarityWeights = {
  BRONZE: 0,
  SILVER: 0,
  GOLD: 68,
  HERO: 13,
  SPECIAL: 15,
  ICON: 4,
};

/** Normalizes text by stripping diacritics, punctuation, and extra whitespace. */
export function normalizeText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Checks if a user's guess matches a footballer's name, shortName, surname, or alias. */
export function doesGuessMatchPlayer(
  guess: string,
  player: Pick<Player, "name" | "shortName" | "aliases">,
): boolean {
  const normGuess = normalizeText(guess);
  if (normGuess.length < 2) return false;

  const accepted = new Set<string>([
    normalizeText(player.name),
    normalizeText(player.shortName),
    ...player.aliases.map(normalizeText),
  ]);

  const parts = normalizeText(player.name).split(" ");
  const lastName = parts[parts.length - 1];
  if (lastName && lastName.length >= 4) {
    accepted.add(lastName);
  }

  return accepted.has(normGuess);
}

/** Picks a rarity tier according to configured weights. */
export function rollRarity(weights: RarityWeights, rng = Math.random): Rarity {
  const entries = Object.entries(weights) as [Rarity, number][];
  const total = entries.reduce((sum, [, w]) => sum + w, 0);
  let cursor = rng() * total;
  for (const [rarity, weight] of entries) {
    cursor -= weight;
    if (cursor <= 0) return rarity;
  }
  return "BRONZE";
}

/** Rolls a random player from PostgreSQL using weighted rarity tiers. */
export async function rollRandomPlayer(
  prisma: PrismaClient,
  weights: RarityWeights,
): Promise<Player | null> {
  const rarity = rollRarity(weights);
  const pool = await prisma.player.findMany({ where: { rarity } });
  if (pool.length > 0) {
    return pool[Math.floor(Math.random() * pool.length)] ?? null;
  }
  const all = await prisma.player.findMany();
  if (all.length === 0) return null;
  return all[Math.floor(Math.random() * all.length)] ?? null;
}

export type OwnedCardWithPlayer = UserPlayer & { player: Player };

const SLOT_ACCEPTED_POSITIONS: Record<string, string[]> = {
  GK: ["GK"],
  LB: ["LB", "LWB"],
  LCB: ["CB"],
  CB: ["CB"],
  RCB: ["CB"],
  RB: ["RB", "RWB"],
  LDM: ["CDM"],
  CDM: ["CDM"],
  RDM: ["CDM"],
  LCM: ["CM"],
  CM: ["CM"],
  RCM: ["CM"],
  LAM: ["CAM"],
  CAM: ["CAM"],
  RAM: ["CAM"],
  LM: ["LM", "LW"],
  LW: ["LW", "LM"],
  RM: ["RM", "RW"],
  RW: ["RW", "RM"],
  LST: ["ST", "CF"],
  ST: ["ST", "CF"],
  RST: ["ST", "CF"],
};

/** Checks whether a footballer can play in a given formation slot via primary or altPositions. */
export function isPlayerEligibleForSlot(
  player: Pick<Player, "exactPos" | "altPositions">,
  slotLabel: string,
): boolean {
  const accepted = SLOT_ACCEPTED_POSITIONS[slotLabel] ?? [slotLabel];
  if (accepted.includes(player.exactPos)) return true;
  return player.altPositions.some((alt) => accepted.includes(alt));
}

/** Greedily builds the highest-rated 11-player lineup strictly honoring primary and altPositions. */
export function selectBestEleven(
  owned: OwnedCardWithPlayer[],
  formation: string,
): Array<{ slot: FormationSlotDef; card: OwnedCardWithPlayer }> {
  const slots = FORMATIONS[formation] ?? FORMATIONS["4-3-3"]!;
  const sorted = [...owned].sort((a, b) => b.player.overall - a.player.overall);
  const usedCardIds = new Set<string>();
  const usedPlayerIds = new Set<number>();
  const assignments = new Map<number, OwnedCardWithPlayer>();

  // First pass: exact primary exactPos matches.
  for (const slot of slots) {
    const accepted = SLOT_ACCEPTED_POSITIONS[slot.label] ?? [slot.label];
    const match = sorted.find(
      (c) =>
        !usedCardIds.has(c.id) &&
        !usedPlayerIds.has(c.playerId) &&
        accepted.includes(c.player.exactPos),
    );
    if (match) {
      assignments.set(slot.index, match);
      usedCardIds.add(match.id);
      usedPlayerIds.add(match.playerId);
    }
  }

  // Second pass: fill remaining slots ONLY with players who have valid altPositions for that slot.
  for (const slot of slots) {
    if (assignments.has(slot.index)) continue;
    const altMatch = sorted.find(
      (c) =>
        !usedCardIds.has(c.id) &&
        !usedPlayerIds.has(c.playerId) &&
        isPlayerEligibleForSlot(c.player, slot.label),
    );
    if (altMatch) {
      assignments.set(slot.index, altMatch);
      usedCardIds.add(altMatch.id);
      usedPlayerIds.add(altMatch.playerId);
    }
  }

  return slots
    .filter((slot) => assignments.has(slot.index))
    .map((slot) => ({ slot, card: assignments.get(slot.index)! }));
}

/** Searches players by name or shortName for Discord slash-command autocomplete. */
export async function searchPlayersForAutocomplete(
  prisma: PrismaClient,
  query: string,
): Promise<Player[]> {
  const focused = query.trim();
  return prisma.player.findMany({
    ...(focused
      ? {
          where: {
            OR: [
              { name: { contains: focused, mode: "insensitive" } },
              { shortName: { contains: focused, mode: "insensitive" } },
            ],
          },
        }
      : {}),
    orderBy: { overall: "desc" },
    take: 25,
  });
}
