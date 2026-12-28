/**
 * Stage 2: Rank-Up (guaranteed + duplicate exchange + optional non-destructive
 * Breakthrough Training with disclosed odds & pity threshold), separate Attribute
 * Training with stat caps and preview, and Playstyle tactical modifiers.
 */

import {
  RANK_STAGES,
  TRAINING_FOCUS_LIMIT,
  TRAINING_STAT_CAP,
  getTrainingStepCost,
} from "./balance.js";
import { computeEffectiveCard } from "./catalog-data.js";
import type { FootballRepository, TxResult } from "./repository.js";
import { clamp, type RngFn } from "./rng.js";
import type { EffectiveStats, OwnedCardData, TrainingFocus } from "./types.js";

const FOCUS_TO_FIELD: Record<TrainingFocus, keyof Pick<OwnedCardData, "trainedPac" | "trainedSho" | "trainedPas" | "trainedDri" | "trainedDef" | "trainedPhy" | "trainedGk">> = {
  PACE: "trainedPac",
  SHOOTING: "trainedSho",
  PASSING: "trainedPas",
  DRIBBLING: "trainedDri",
  DEFENDING: "trainedDef",
  PHYSICAL: "trainedPhy",
  GOALKEEPING: "trainedGk",
};

export interface RankUpPreview {
  cardId: string;
  playerName: string;
  currentRank: number;
  nextRank: number;
  nextRankName: string;
  guaranteedCost: { rankTokens: number; coins: number };
  breakthroughCost: { rankTokens: number; coins: number; successChance: number; pityCurrent: number; pityThreshold: number; guaranteedByPity: boolean };
  duplicateDiscountAvailable: number;
}

/** Previews exact costs and Breakthrough odds/pity before upgrading a card. */
export async function previewRankUp(repo: FootballRepository, userId: string, cardId: string): Promise<TxResult<RankUpPreview>> {
  const card = await repo.getOwnedCard(cardId);
  if (!card || card.ownerId !== userId) return { ok: false, error: "Card not found in your club." };
  if (card.reservedReason) return { ok: false, error: `Card is reserved (${card.reservedReason}).` };
  if (card.rank >= 5) return { ok: false, error: "This card is already at maximum Gold Rank (5)!" };

  const tpl = await repo.getTemplate(card.templateId);
  if (!tpl) return { ok: false, error: "Player template missing." };

  const next = RANK_STAGES[card.rank + 1]!;
  const allOwned = await repo.listOwnedCards(userId);
  const duplicates = allOwned.filter((c) => c.id !== card.id && c.templateId === card.templateId && !c.reservedReason && c.rank === 0);

  return {
    ok: true,
    data: {
      cardId: card.id,
      playerName: tpl.name,
      currentRank: card.rank,
      nextRank: next.rank,
      nextRankName: next.name,
      guaranteedCost: { rankTokens: next.guaranteedTokens, coins: next.guaranteedCoins },
      breakthroughCost: {
        rankTokens: next.breakthroughTokens,
        coins: next.breakthroughCoins,
        successChance: card.breakthroughPity + 1 >= next.pityThreshold ? 1 : next.breakthroughSuccessChance,
        pityCurrent: card.breakthroughPity,
        pityThreshold: next.pityThreshold,
        guaranteedByPity: card.breakthroughPity + 1 >= next.pityThreshold,
      },
      duplicateDiscountAvailable: duplicates.length,
    },
  };
}

/** Performs a standard guaranteed Rank-Up (optionally consuming 1 duplicate card to halve token/coin cost). */
export async function performGuaranteedRankUp(
  repo: FootballRepository,
  userId: string,
  cardId: string,
  useDuplicateCardId?: string,
): Promise<TxResult<{ card: OwnedCardData; newOvr: number; rankName: string; usedDuplicate: boolean }>> {
  const card = await repo.getOwnedCard(cardId);
  if (!card || card.ownerId !== userId) return { ok: false, error: "Card not found in your club." };
  if (card.reservedReason) return { ok: false, error: `Card is reserved (${card.reservedReason}).` };
  if (card.rank >= 5) return { ok: false, error: "Already max Gold Rank (5)." };

  const tpl = await repo.getTemplate(card.templateId);
  if (!tpl) return { ok: false, error: "Player template missing." };

  const next = RANK_STAGES[card.rank + 1]!;
  let usedDuplicate = false;
  if (useDuplicateCardId) {
    if (useDuplicateCardId === card.id) return { ok: false, error: "Cannot consume the card being upgraded." };
    const dup = await repo.getOwnedCard(useDuplicateCardId);
    if (!dup || dup.ownerId !== userId || dup.templateId !== card.templateId || dup.reservedReason) {
      return { ok: false, error: "Invalid duplicate card selected for exchange." };
    }
    usedDuplicate = true;
  }

  const tokenCost = usedDuplicate ? Math.ceil(next.guaranteedTokens * 0.45) : next.guaranteedTokens;
  const coinCost = usedDuplicate ? Math.ceil(next.guaranteedCoins * 0.5) : next.guaranteedCoins;
  const debit = await repo.applyWalletDelta(userId, { RANK_TOKENS: -tokenCost, COINS: -coinCost }, `RANK_UP_${next.rank}`, card.id);
  if (!debit.ok) return { ok: false, error: debit.error };

  if (usedDuplicate && useDuplicateCardId) {
    await repo.deleteOwnedCard(useDuplicateCardId);
  }
  const updated = await repo.updateOwnedCard(card.id, { rank: next.rank, breakthroughPity: 0 });
  const { effectiveOvr } = computeEffectiveCard(tpl, updated);
  return { ok: true, data: { card: updated, newOvr: effectiveOvr, rankName: next.name, usedDuplicate } };
}

/**
 * Optional earned-resource Breakthrough Training.
 * Discloses odds & pity threshold. NEVER destroys a card on failure.
 */
export async function performBreakthroughTraining(
  repo: FootballRepository,
  userId: string,
  cardId: string,
  rng: RngFn = Math.random,
): Promise<TxResult<{ succeeded: boolean; guaranteedByPity: boolean; card: OwnedCardData; newOvr: number; pityCurrent: number; pityThreshold: number; rankName: string }>> {
  const card = await repo.getOwnedCard(cardId);
  if (!card || card.ownerId !== userId) return { ok: false, error: "Card not found in your club." };
  if (card.reservedReason) return { ok: false, error: `Card is reserved (${card.reservedReason}).` };
  if (card.rank >= 5) return { ok: false, error: "Already max Gold Rank (5)." };

  const tpl = await repo.getTemplate(card.templateId);
  if (!tpl) return { ok: false, error: "Player template missing." };

  const next = RANK_STAGES[card.rank + 1]!;
  const debit = await repo.applyWalletDelta(
    userId,
    { RANK_TOKENS: -next.breakthroughTokens, COINS: -next.breakthroughCoins },
    `BREAKTHROUGH_${next.rank}`,
    card.id,
  );
  if (!debit.ok) return { ok: false, error: debit.error };

  const guaranteedByPity = card.breakthroughPity + 1 >= next.pityThreshold;
  const succeeded = guaranteedByPity || rng() < next.breakthroughSuccessChance;
  const updated = await repo.updateOwnedCard(
    card.id,
    succeeded
      ? { rank: next.rank, breakthroughPity: 0 }
      : { breakthroughPity: card.breakthroughPity + 1 }, // Card is NEVER destroyed!
  );
  const { effectiveOvr } = computeEffectiveCard(tpl, updated);
  return {
    ok: true,
    data: {
      succeeded,
      guaranteedByPity,
      card: updated,
      newOvr: effectiveOvr,
      pityCurrent: updated.breakthroughPity,
      pityThreshold: next.pityThreshold,
      rankName: next.name,
    },
  };
}

export interface TrainingPreview {
  cardId: string;
  playerName: string;
  focus: TrainingFocus;
  currentLevel: number;
  maxLevelForRank: number;
  cost: { trainingXp: number; coins: number };
  gain: number;
  before: EffectiveStats;
  after: EffectiveStats;
  ovrBefore: number;
  ovrAfter: number;
}

/** Previews exact before/after attributes and cost for one Attribute Training step. */
export async function previewAttributeTraining(
  repo: FootballRepository,
  userId: string,
  cardId: string,
  focus: TrainingFocus,
): Promise<TxResult<TrainingPreview>> {
  const card = await repo.getOwnedCard(cardId);
  if (!card || card.ownerId !== userId) return { ok: false, error: "Card not found in your club." };
  if (card.reservedReason) return { ok: false, error: `Card is reserved (${card.reservedReason}).` };

  const tpl = await repo.getTemplate(card.templateId);
  if (!tpl) return { ok: false, error: "Player template missing." };

  const isGk = tpl.primaryPos === "GK";
  if (isGk && focus !== "GOALKEEPING") {
    return { ok: false, error: "Goalkeepers can only train the **GOALKEEPING** focus (outfield stats are inapplicable)." };
  }
  if (!isGk && focus === "GOALKEEPING") {
    return { ok: false, error: "Outfield players cannot train **GOALKEEPING** (GK stats are inapplicable)." };
  }

  const maxLevelForRank = RANK_STAGES[card.rank]?.maxTrainingLevel ?? 5;
  if (card.trainingLevel >= maxLevelForRank) {
    return { ok: false, error: `Training capped at Lv.${maxLevelForRank} for Rank ${card.rank}. Rank up to unlock higher levels!` };
  }

  const field = FOCUS_TO_FIELD[focus];
  const currentBonus = card[field];
  if (currentBonus >= TRAINING_FOCUS_LIMIT) {
    return { ok: false, error: `${focus} specialization reached its cap (+${TRAINING_FOCUS_LIMIT}). Train another focus!` };
  }

  // Diminishing returns above +8 bonus in a single attribute focus.
  const gain = currentBonus >= 10 ? 1 : currentBonus >= 6 ? 1 : 2;
  const before = computeEffectiveCard(tpl, card);
  const simCard = { ...card, [field]: Math.min(TRAINING_FOCUS_LIMIT, currentBonus + gain), trainingLevel: card.trainingLevel + 1 };
  const after = computeEffectiveCard(tpl, simCard);
  const cost = getTrainingStepCost(card.trainingLevel);

  return {
    ok: true,
    data: {
      cardId: card.id,
      playerName: tpl.name,
      focus,
      currentLevel: card.trainingLevel,
      maxLevelForRank,
      cost,
      gain,
      before: before.effectiveStats,
      after: after.effectiveStats,
      ovrBefore: before.effectiveOvr,
      ovrAfter: after.effectiveOvr,
    },
  };
}

/** Applies one Attribute Training step after deducting Training XP & Coins. */
export async function applyAttributeTraining(
  repo: FootballRepository,
  userId: string,
  cardId: string,
  focus: TrainingFocus,
): Promise<TxResult<{ card: OwnedCardData; preview: TrainingPreview }>> {
  const prev = await previewAttributeTraining(repo, userId, cardId, focus);
  if (!prev.ok || !prev.data) return { ok: false, error: prev.error };

  const debit = await repo.applyWalletDelta(
    userId,
    { TRAINING_XP: -prev.data.cost.trainingXp, COINS: -prev.data.cost.coins },
    `TRAIN_${focus}`,
    cardId,
  );
  if (!debit.ok) return { ok: false, error: debit.error };

  const card = (await repo.getOwnedCard(cardId))!;
  const field = FOCUS_TO_FIELD[focus];
  const updated = await repo.updateOwnedCard(cardId, {
    trainingLevel: card.trainingLevel + 1,
    [field]: clamp(card[field] + prev.data.gain, 0, TRAINING_FOCUS_LIMIT),
  });
  const club = await repo.getClub(userId);
  if (club) await repo.updateClub(userId, { playersTrained: club.playersTrained + 1 });
  return { ok: true, data: { card: updated, preview: prev.data } };
}

/** Returns bounded situational match bonuses for a player's Playstyles (max +0.06 each). */
export function getPlaystyleModifier(playstyles: readonly string[], action: string): number {
  let mod = 0;
  const set = new Set(playstyles);
  if (action === "shoot" && (set.has("Clinical Finisher") || set.has("Poacher") || set.has("Long Shot Specialist"))) mod += 0.05;
  if (action === "through_ball" && (set.has("Deep Playmaker") || set.has("Advanced Creator"))) mod += 0.05;
  if (action === "carry" && (set.has("Explosive Winger") || set.has("Inverted Winger") || set.has("Press Resistant"))) mod += 0.04;
  if (action === "switch_play" && (set.has("Deep Playmaker") || set.has("Overlapping Fullback"))) mod += 0.04;
  if (action === "defend" && (set.has("Stopper") || set.has("Ball Winner") || set.has("Defensive Fullback"))) mod += 0.05;
  if (action === "save" && (set.has("Shot Stopper") || set.has("Sweeper Keeper"))) mod += 0.05;
  if (action === "penalty" && set.has("Penalty Specialist")) mod += 0.06;
  return clamp(mod, 0, 0.08);
}
