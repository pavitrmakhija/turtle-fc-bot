/**
 * Centralized, versioned balancing layer for Football Club Universe.
 * All OVR curves, rank/training costs, Breakthrough odds, rewards, packs, and divisions live here.
 */

import type {
  FootballDivision,
  FootballRarity,
  ResourceBundle,
  SeasonCardCategory,
  SpawnKind,
} from "./types.js";

export const BALANCE_VERSION = "1.0.0";
export const CURRENT_SEASON_KEY = "S1-2026";

export const RARITY_ORDER: readonly FootballRarity[] = [
  "COMMON",
  "RARE",
  "ELITE",
  "CHAMPION",
  "WORLD_CLASS",
  "LEGENDARY",
];

export const RARITY_META: Record<
  FootballRarity,
  { label: string; emoji: string; color: number; ovrBand: [number, number] }
> = {
  COMMON: { label: "Common", emoji: "⚪", color: 0x94a3b8, ovrBand: [55, 69] },
  RARE: { label: "Rare", emoji: "🟢", color: 0x22c55e, ovrBand: [70, 79] },
  ELITE: { label: "Elite", emoji: "🔵", color: 0x3b82f6, ovrBand: [80, 87] },
  CHAMPION: { label: "Champion", emoji: "🟣", color: 0xa855f7, ovrBand: [88, 93] },
  WORLD_CLASS: { label: "World Class", emoji: "🟠", color: 0xf97316, ovrBand: [94, 97] },
  LEGENDARY: { label: "Legendary", emoji: "🟡", color: 0xfacc15, ovrBand: [98, 100] },
};

export const RANK_STAGES: ReadonlyArray<{
  rank: number;
  name: string;
  emoji: string;
  ovrBonus: number;
  maxTrainingLevel: number;
  guaranteedTokens: number;
  guaranteedCoins: number;
  duplicatesEquivalent: number;
  breakthroughTokens: number;
  breakthroughCoins: number;
  breakthroughSuccessChance: number;
  pityThreshold: number;
}> = [
  { rank: 0, name: "Base", emoji: "⬜", ovrBonus: 0, maxTrainingLevel: 5, guaranteedTokens: 0, guaranteedCoins: 0, duplicatesEquivalent: 0, breakthroughTokens: 0, breakthroughCoins: 0, breakthroughSuccessChance: 1, pityThreshold: 0 },
  { rank: 1, name: "Green", emoji: "🟩", ovrBonus: 1, maxTrainingLevel: 10, guaranteedTokens: 10, guaranteedCoins: 400, duplicatesEquivalent: 1, breakthroughTokens: 6, breakthroughCoins: 200, breakthroughSuccessChance: 0.7, pityThreshold: 2 },
  { rank: 2, name: "Blue", emoji: "🟦", ovrBonus: 2, maxTrainingLevel: 15, guaranteedTokens: 25, guaranteedCoins: 900, duplicatesEquivalent: 2, breakthroughTokens: 14, breakthroughCoins: 450, breakthroughSuccessChance: 0.55, pityThreshold: 3 },
  { rank: 3, name: "Purple", emoji: "🟪", ovrBonus: 3, maxTrainingLevel: 20, guaranteedTokens: 50, guaranteedCoins: 1800, duplicatesEquivalent: 3, breakthroughTokens: 28, breakthroughCoins: 900, breakthroughSuccessChance: 0.4, pityThreshold: 3 },
  { rank: 4, name: "Red", emoji: "🟥", ovrBonus: 4, maxTrainingLevel: 25, guaranteedTokens: 90, guaranteedCoins: 3200, duplicatesEquivalent: 4, breakthroughTokens: 48, breakthroughCoins: 1600, breakthroughSuccessChance: 0.3, pityThreshold: 4 },
  { rank: 5, name: "Gold", emoji: "🟨", ovrBonus: 5, maxTrainingLevel: 30, guaranteedTokens: 150, guaranteedCoins: 5500, duplicatesEquivalent: 5, breakthroughTokens: 80, breakthroughCoins: 2800, breakthroughSuccessChance: 0.22, pityThreshold: 5 },
];

export const TRAINING_STAT_CAP = 115;
export const TRAINING_FOCUS_LIMIT = 15;

export const ECONOMY_CONFIG = {
  marketFeeBps: 500, // 5% listing sale fee
  listingTtlHours: 48,
  tradeTtlMinutes: 30,
  minListingPrice: 100,
  maxListingPrice: 500_000,
  maxPacksPerOpen: 5,
  dailyGuaranteedCooldownHours: 20,
  spawnDefaultMessages: 16,
  spawnDefaultCooldownSec: 180,
  spawnDefaultTtlSec: 300,
  guessCooldownSec: 4,
  antiFarmMaxDailySameOpponent: 3,
  pveDailyFullRewardMatches: 5,
  starterWallet: {
    COINS: 1500,
    GEMS: 100,
    STARS: 0,
    RANK_TOKENS: 25,
    TRAINING_XP: 300,
  } satisfies ResourceBundle,
};

export const SPAWN_RARITY_TABLES: Record<SpawnKind, Record<FootballRarity, number>> = {
  STANDARD: { COMMON: 70, RARE: 25, ELITE: 5, CHAMPION: 0, WORLD_CLASS: 0, LEGENDARY: 0 },
  RARE: { COMMON: 0, RARE: 80, ELITE: 20, CHAMPION: 0, WORLD_CLASS: 0, LEGENDARY: 0 },
  MYSTERY: { COMMON: 70, RARE: 25, ELITE: 5, CHAMPION: 0, WORLD_CLASS: 0, LEGENDARY: 0 },
  EVENT: { COMMON: 0, RARE: 0, ELITE: 25, CHAMPION: 60, WORLD_CLASS: 15, LEGENDARY: 0 },
  LEGEND: { COMMON: 0, RARE: 0, ELITE: 70, CHAMPION: 20, WORLD_CLASS: 10, LEGENDARY: 0 },
  CLUB: { COMMON: 70, RARE: 25, ELITE: 5, CHAMPION: 0, WORLD_CLASS: 0, LEGENDARY: 0 },
  COMMUNITY: { COMMON: 70, RARE: 25, ELITE: 5, CHAMPION: 0, WORLD_CLASS: 0, LEGENDARY: 0 },
};

/** Category-level spawn weights separating Season 01 SILVER (70%), GOLD (25%), and ICON (5%). */
export const SPAWN_CATEGORY_TABLES: Record<SpawnKind, Partial<Record<SeasonCardCategory, number>>> = {
  STANDARD: { SILVER: 70, GOLD: 25, ICON: 5 },
  RARE: { GOLD: 80, ICON: 20 },
  MYSTERY: { SILVER: 70, GOLD: 25, ICON: 5 },
  EVENT: { ICON: 15, TOTY: 55, HONORABLE_MENTION: 20, UTOTY: 10 },
  LEGEND: { ICON: 70, TOTY: 15, UTOTY: 15 },
  CLUB: { SILVER: 70, GOLD: 25, ICON: 5 },
  COMMUNITY: { SILVER: 70, GOLD: 25, ICON: 5 },
};

export const DIVISION_LADDER: ReadonlyArray<{
  division: FootballDivision;
  label: string;
  emoji: string;
  minMmr: number;
  seasonReward: ResourceBundle;
}> = [
  { division: "ROOKIE", label: "Rookie", emoji: "🥉", minMmr: 0, seasonReward: { COINS: 500, RANK_TOKENS: 10 } },
  { division: "ACADEMY", label: "Academy", emoji: "📘", minMmr: 1080, seasonReward: { COINS: 900, GEMS: 25, RANK_TOKENS: 18 } },
  { division: "SEMI_PRO", label: "Semi-Pro", emoji: "🟢", minMmr: 1180, seasonReward: { COINS: 1400, GEMS: 40, RANK_TOKENS: 28 } },
  { division: "PROFESSIONAL", label: "Professional", emoji: "🔵", minMmr: 1300, seasonReward: { COINS: 2100, GEMS: 60, RANK_TOKENS: 40 } },
  { division: "ELITE", label: "Elite", emoji: "🟣", minMmr: 1440, seasonReward: { COINS: 3200, GEMS: 90, RANK_TOKENS: 60 } },
  { division: "MASTER", label: "Master", emoji: "🟠", minMmr: 1600, seasonReward: { COINS: 4500, GEMS: 130, RANK_TOKENS: 85 } },
  { division: "CHAMPION", label: "Champion", emoji: "🔴", minMmr: 1780, seasonReward: { COINS: 6500, GEMS: 180, RANK_TOKENS: 120 } },
  { division: "LEGEND", label: "Legend", emoji: "👑", minMmr: 1980, seasonReward: { COINS: 9500, GEMS: 260, RANK_TOKENS: 175 } },
];

export interface PackDefinition {
  id: string;
  name: string;
  description: string;
  cost: { resource: "COINS" | "GEMS" | "STARS"; amount: number };
  cardCount: number;
  odds: Record<FootballRarity, number>;
  filter?: { league?: string; posGroup?: string; nationality?: string; eventOnly?: boolean };
  guaranteedMinRarity?: FootballRarity;
}

export const PACK_CATALOG: PackDefinition[] = [
  {
    id: "academy",
    name: "Academy Pack",
    description: "3 players — great for building depth and Dex discovery.",
    cost: { resource: "COINS", amount: 600 },
    cardCount: 3,
    odds: { COMMON: 55, RARE: 32, ELITE: 10, CHAMPION: 2.5, WORLD_CLASS: 0.4, LEGENDARY: 0.1 },
  },
  {
    id: "league",
    name: "Premier League Pack",
    description: "3 players from the Premier League.",
    cost: { resource: "COINS", amount: 1100 },
    cardCount: 3,
    odds: { COMMON: 30, RARE: 40, ELITE: 22, CHAMPION: 6, WORLD_CLASS: 1.5, LEGENDARY: 0.5 },
    filter: { league: "Premier League" },
  },
  {
    id: "position_fwd",
    name: "Attacker Position Pack",
    description: "2 forwards (ST/CF/LW/RW).",
    cost: { resource: "COINS", amount: 1200 },
    cardCount: 2,
    odds: { COMMON: 25, RARE: 40, ELITE: 24, CHAMPION: 8, WORLD_CLASS: 2.2, LEGENDARY: 0.8 },
    filter: { posGroup: "FWD" },
  },
  {
    id: "national_brazil",
    name: "Brazil National Pack",
    description: "2 Brazilian footballers.",
    cost: { resource: "COINS", amount: 1300 },
    cardCount: 2,
    odds: { COMMON: 20, RARE: 38, ELITE: 27, CHAMPION: 10, WORLD_CLASS: 3.5, LEGENDARY: 1.5 },
    filter: { nationality: "Brazil" },
  },
  {
    id: "elite",
    name: "Elite Pack",
    description: "3 players with 1 guaranteed Elite (80+) or better.",
    cost: { resource: "GEMS", amount: 60 },
    cardCount: 3,
    odds: { COMMON: 0, RARE: 30, ELITE: 48, CHAMPION: 16, WORLD_CLASS: 4.5, LEGENDARY: 1.5 },
    guaranteedMinRarity: "ELITE",
  },
  {
    id: "event",
    name: "Event Spotlight Pack",
    description: "2 players featuring boosted Champion+ odds.",
    cost: { resource: "STARS", amount: 15 },
    cardCount: 2,
    odds: { COMMON: 0, RARE: 15, ELITE: 45, CHAMPION: 28, WORLD_CLASS: 9, LEGENDARY: 3 },
    guaranteedMinRarity: "ELITE",
  },
  {
    id: "legendary_sel",
    name: "Legendary Selection Pack",
    description: "1 guaranteed Champion (88+) or higher star.",
    cost: { resource: "GEMS", amount: 180 },
    cardCount: 1,
    odds: { COMMON: 0, RARE: 0, ELITE: 0, CHAMPION: 62, WORLD_CLASS: 27, LEGENDARY: 11 },
    guaranteedMinRarity: "CHAMPION",
  },
];

export const STORE_BUNDLES: ReadonlyArray<{
  id: string;
  section: "TOKENS" | "TRAINING" | "COSMETIC" | "DAILY";
  name: string;
  cost: { resource: "COINS" | "GEMS" | "STARS"; amount: number };
  grant: ResourceBundle;
  badgeUnlock?: string;
}> = [
  { id: "tokens_sm", section: "TOKENS", name: "15 Rank Tokens", cost: { resource: "COINS", amount: 550 }, grant: { RANK_TOKENS: 15 } },
  { id: "tokens_lg", section: "TOKENS", name: "50 Rank Tokens", cost: { resource: "GEMS", amount: 45 }, grant: { RANK_TOKENS: 50 } },
  { id: "xp_pack", section: "TRAINING", name: "500 Training XP", cost: { resource: "COINS", amount: 400 }, grant: { TRAINING_XP: 500 } },
  { id: "xp_mega", section: "TRAINING", name: "1,500 Training XP", cost: { resource: "GEMS", amount: 35 }, grant: { TRAINING_XP: 1500 } },
  { id: "badge_gold_crest", section: "COSMETIC", name: "Golden Crest Badge", cost: { resource: "GEMS", amount: 80 }, grant: {}, badgeUnlock: "✨ Golden Crest" },
  { id: "daily_supply", section: "DAILY", name: "Daily Coaching Supply", cost: { resource: "COINS", amount: 250 }, grant: { TRAINING_XP: 350, RANK_TOKENS: 8 } },
];

export const DEX_MILESTONES: ReadonlyArray<{ count: number; key: string; reward: ResourceBundle; badge?: string }> = [
  { count: 10, key: "dex_10", reward: { COINS: 500, RANK_TOKENS: 12 } },
  { count: 25, key: "dex_25", reward: { COINS: 1000, GEMS: 30, TRAINING_XP: 400 } },
  { count: 50, key: "dex_50", reward: { COINS: 2000, GEMS: 60, RANK_TOKENS: 35 } },
  { count: 100, key: "dex_100", reward: { COINS: 4000, GEMS: 120, RANK_TOKENS: 70 }, badge: "📖 Collection Master" },
  { count: 200, key: "dex_200", reward: { COINS: 8000, GEMS: 220, RANK_TOKENS: 130 }, badge: "🏆 Football Historian" },
];

export const MATCH_BALANCE = {
  maxInteractivePhases: 10,
  extraTimePhases: 2,
  maxSubsPerMatch: 5,
  turnDeadlineSec: 45,
  baseGoalScale: 0.25,
  ovrDiffScale: 0.0055, // bounded: +10 OVR yields ~66-72% win rate so underdogs remain competitive
  chemistryDiffScale: 0.0007, // modest bounded benefit so mixed squads stay competitive
  staminaPenaltyFloor: 0.72,
  randomSpread: 0.22,
  eloKFactor: 28,
  drawStars: 1,
  winStars: 3,
  lossStars: 0,
  winCoins: 280,
  drawCoins: 140,
  lossCoins: 80,
  winXp: 90,
  drawXp: 45,
  lossXp: 25,
  winTrainingXp: 140,
  drawTrainingXp: 80,
  lossTrainingXp: 50,
  winRankTokens: 6,
  lossRankTokens: 2,
};

export const ACHIEVEMENT_DEFS: Record<string, { label: string; description: string }> = {
  FIRST_SIGNING: { label: "✍️ First Signing", description: "Found your football club" },
  FIRST_VICTORY: { label: "🏆 First Victory", description: "Win your first match" },
  TACTICAL_GENIUS: { label: "🧠 Tactical Genius", description: "Win by 2+ goals with a tactical counter" },
  PERFECT_CIRCUIT: { label: "🎯 Perfect Circuit", description: "Score 9+ goals in a Chance Circuit run" },
  GOLDEN_SEASON: { label: "🌟 Golden Season", description: "Reach 30 seasonal stars" },
  COMEBACK_KING: { label: "🔥 Comeback King", description: "Win a match after trailing" },
  COLLECTION_MASTER: { label: "📖 Collection Master", description: "Discover 100 unique cards in Football Dex" },
  CLUB_LEGEND: { label: "👑 Club Legend", description: "Reach Club Level 10 or Division Legend" },
};

/** Computes the FootballDivision for a given hidden skill MMR. */
export function divisionForMmr(mmr: number): FootballDivision {
  let result: FootballDivision = "ROOKIE";
  for (const tier of DIVISION_LADDER) {
    if (mmr >= tier.minMmr) result = tier.division;
  }
  return result;
}

/** Returns numeric rank order (0..7) for comparing highest division reached. */
export function divisionIndex(div: FootballDivision): number {
  return DIVISION_LADDER.findIndex((d) => d.division === div);
}

/** Returns Club XP required to advance from a given level. */
export function xpForNextLevel(level: number): number {
  return 200 + (level - 1) * 140;
}

/** Returns the training cost (XP & Coins) to move from current level to next level. */
export function getTrainingStepCost(currentLevel: number): { trainingXp: number; coins: number } {
  const step = currentLevel + 1;
  return {
    trainingXp: 60 + step * 25,
    coins: 90 + step * 40,
  };
}
