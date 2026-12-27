/**
 * Stage 5: Football Store & Packs (disclosed odds, earned resources only),
 * daily/weekly deduplicated rewards, fixed-price Player Market (reserved listings,
 * fee, expiry, atomic buy, reliable median price), and Direct Trading.
 */

import {
  ECONOMY_CONFIG,
  PACK_CATALOG,
  RARITY_ORDER,
  STORE_BUNDLES,
  type PackDefinition,
} from "./balance.js";
import type { FootballRepository, TxResult } from "./repository.js";
import { pickOne, pickWeighted, type RngFn } from "./rng.js";
import type {
  FootballRarity,
  FootballResource,
  FootballTradeData,
  MarketListingData,
  PlayerTemplateData,
} from "./types.js";

/** Formats exact disclosed probabilities for a pack so users see every tier percentage. */
export function formatPackOdds(pack: PackDefinition): string {
  const total = Object.values(pack.odds).reduce((s, w) => s + w, 0);
  return RARITY_ORDER.filter((r) => pack.odds[r] > 0)
    .map((r) => `${r}: ${((pack.odds[r] / total) * 100).toFixed(1)}%`)
    .join(" • ");
}

function matchesPackFilter(t: PlayerTemplateData, filter?: PackDefinition["filter"]): boolean {
  if (!filter) return true;
  if (filter.league && t.league.toLowerCase() !== filter.league.toLowerCase()) return false;
  if (filter.nationality && t.nationality.toLowerCase() !== filter.nationality.toLowerCase()) return false;
  if (filter.posGroup) {
    const fwd = ["ST", "CF", "LW", "RW", "LF", "RF"];
    if (filter.posGroup === "FWD" && !fwd.includes(t.primaryPos)) return false;
  }
  return true;
}

/** Opens 1..5 earned-currency packs with exact disclosed odds and atomic card grants. */
export async function openStorePack(
  repo: FootballRepository,
  userId: string,
  packId: string,
  count = 1,
  rng: RngFn = Math.random,
): Promise<TxResult<{ pack: PackDefinition; pulled: PlayerTemplateData[]; costPaid: number }>> {
  const club = await repo.getClub(userId);
  if (!club) return { ok: false, error: "Found a club first with `/football start`." };
  const pack = PACK_CATALOG.find((p) => p.id === packId);
  if (!pack) return { ok: false, error: `Unknown pack \`${packId}\`.` };

  const qty = Math.max(1, Math.min(ECONOMY_CONFIG.maxPacksPerOpen, Math.floor(count)));
  const totalCost = pack.cost.amount * qty;
  const debit = await repo.applyWalletDelta(userId, { [pack.cost.resource]: -totalCost }, `PACK_${pack.id.toUpperCase()}`, pack.id);
  if (!debit.ok) return { ok: false, error: debit.error };

  const allTemplates = await repo.listTemplates();
  const pool = allTemplates.filter((t) => matchesPackFilter(t, pack.filter));
  const safePool = pool.length > 0 ? pool : allTemplates;
  const minIdx = pack.guaranteedMinRarity ? RARITY_ORDER.indexOf(pack.guaranteedMinRarity) : -1;

  const pulled: PlayerTemplateData[] = [];
  for (let p = 0; p < qty; p++) {
    for (let i = 0; i < pack.cardCount; i++) {
      const isGuaranteedSlot = i === pack.cardCount - 1 && minIdx >= 0;
      const entries = RARITY_ORDER.filter((r, rIdx) => pack.odds[r] > 0 && (!isGuaranteedSlot || rIdx >= minIdx) && safePool.some((t) => t.rarity === r))
        .map((value) => ({ value, weight: pack.odds[value] }));
      const rarity: FootballRarity = entries.length > 0 ? pickWeighted(entries, rng) : safePool[0]!.rarity;
      const candidates = safePool.filter((t) => t.rarity === rarity);
      pulled.push(pickOne(candidates.length > 0 ? candidates : safePool, rng));
    }
  }

  await repo.grantCardsAtomic(userId, pulled.map((t) => ({ templateId: t.id, acquiredVia: `PACK_${pack.id}` })));
  return { ok: true, data: { pack, pulled, costPaid: totalCost } };
}

/** Purchases a non-random guaranteed resource bundle or cosmetic badge from the Football Store. */
export async function buyStoreBundle(
  repo: FootballRepository,
  userId: string,
  bundleId: string,
): Promise<TxResult<{ bundleName: string; granted: Record<string, number>; badgeUnlocked?: string | undefined }>> {
  const club = await repo.getClub(userId);
  if (!club) return { ok: false, error: "Found a club first with `/football start`." };
  const bundle = STORE_BUNDLES.find((b) => b.id === bundleId);
  if (!bundle) return { ok: false, error: `Unknown store item \`${bundleId}\`.` };

  const debit = await repo.applyWalletDelta(userId, { [bundle.cost.resource]: -bundle.cost.amount }, `STORE_${bundle.id.toUpperCase()}`, bundle.id);
  if (!debit.ok) return { ok: false, error: debit.error };

  if (Object.keys(bundle.grant).length > 0) {
    await repo.applyWalletDelta(userId, bundle.grant, `STORE_GRANT_${bundle.id.toUpperCase()}`, bundle.id);
  }
  if (bundle.badgeUnlock && !club.featuredBadges.includes(bundle.badgeUnlock)) {
    await repo.updateClub(userId, { featuredBadges: [...club.featuredBadges, bundle.badgeUnlock] });
  }
  return { ok: true, data: { bundleName: bundle.name, granted: bundle.grant as Record<string, number>, badgeUnlocked: bundle.badgeUnlock } };
}

/** Claims deduplicated Daily / First-Match / Weekly Football Universe objectives. */
export async function claimFootballObjective(
  repo: FootballRepository,
  userId: string,
  objectiveKey: "first_match_day" | "daily_training" | "weekly_grind",
  now = new Date(),
): Promise<TxResult<{ label: string; rewards: Partial<Record<FootballResource, number>> }>> {
  const club = await repo.getClub(userId);
  if (!club) return { ok: false, error: "Found a club first with `/football start`." };

  const dayKey = now.toISOString().slice(0, 10);
  const weekNum = Math.floor(now.getTime() / (7 * 86_400_000));
  const specs = {
    first_match_day: { period: dayKey, label: "First Match of the Day", rewards: { COINS: 350, RANK_TOKENS: 8, TRAINING_XP: 180 }, ready: club.matchesPlayed >= 1 },
    daily_training: { period: dayKey, label: "Daily Coach Check-In", rewards: { COINS: 250, GEMS: 10, TRAINING_XP: 220 }, ready: true },
    weekly_grind: { period: `W${weekNum}`, label: "Weekly Club Objective", rewards: { COINS: 1200, GEMS: 50, RANK_TOKENS: 25, STARS: 4 }, ready: club.matchesPlayed >= 3 },
  };
  const spec = specs[objectiveKey];
  if (!spec.ready) return { ok: false, error: `Complete the requirement first for **${spec.label}**!` };

  const res = await repo.claimRewardOnce(userId, objectiveKey, spec.period, spec.rewards, `OBJ_${objectiveKey.toUpperCase()}`);
  if (!res.ok) return { ok: false, error: `You already claimed **${spec.label}** for this period.` };
  return { ok: true, data: { label: spec.label, rewards: spec.rewards } };
}

/** Lists an owned card at a fixed price (reserves the card atomically). */
export async function listCardOnMarket(
  repo: FootballRepository,
  sellerId: string,
  ownedCardId: string,
  priceCoins: number,
  now = new Date(),
): Promise<TxResult<MarketListingData>> {
  if (!Number.isInteger(priceCoins) || priceCoins < ECONOMY_CONFIG.minListingPrice || priceCoins > ECONOMY_CONFIG.maxListingPrice) {
    return { ok: false, error: `Price must be an integer between ${ECONOMY_CONFIG.minListingPrice} and ${ECONOMY_CONFIG.maxListingPrice} coins.` };
  }
  const expiresAt = new Date(now.getTime() + ECONOMY_CONFIG.listingTtlHours * 3_600_000);
  return repo.createListingAtomic(sellerId, ownedCardId, priceCoins, ECONOMY_CONFIG.marketFeeBps, expiresAt);
}

/** Buys an active market listing atomically (fee deducted, card & coins transferred together). */
export async function buyMarketCard(repo: FootballRepository, listingId: string, buyerId: string, now = new Date()) {
  const club = await repo.getClub(buyerId);
  if (!club) return { ok: false, error: "Found a club first with `/football start`." };
  return repo.buyListingAtomic(listingId, buyerId, now);
}

/** Computes historical median sale price ONLY when at least 3 genuine sales exist. */
export async function getMarketMedianPrice(repo: FootballRepository, templateId: string): Promise<{ salesCount: number; medianPrice: number | null }> {
  const sold = await repo.listMarketListings({ templateId, status: "SOLD" });
  if (sold.length < 3) return { salesCount: sold.length, medianPrice: null };
  const sorted = sold.map((s) => s.priceCoins).sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const median = sorted.length % 2 === 1 ? sorted[mid]! : Math.round((sorted[mid - 1]! + sorted[mid]!) / 2);
  return { salesCount: sorted.length, medianPrice: median };
}

/** Creates a direct trade between two clubs with automatic expiration. */
export async function createDirectTrade(
  repo: FootballRepository,
  guildId: string,
  initiatorId: string,
  targetId: string,
  now = new Date(),
): Promise<TxResult<FootballTradeData>> {
  const [c1, c2] = await Promise.all([repo.getClub(initiatorId), repo.getClub(targetId)]);
  if (!c1 || !c2) return { ok: false, error: "Both managers must have a Football Club (`/football start`)." };
  return repo.createTradeAtomic(guildId, initiatorId, targetId, new Date(now.getTime() + ECONOMY_CONFIG.tradeTtlMinutes * 60_000));
}

/** Confirms a direct trade; when executed, increments successfulTrades on both clubs. */
export async function confirmDirectTrade(repo: FootballRepository, tradeId: string, actorId: string) {
  const res = await repo.confirmTradeAtomic(tradeId, actorId);
  if (res.ok && res.data?.executed) {
    const t = res.data.trade;
    const [a, b] = await Promise.all([repo.getClub(t.initiatorId), repo.getClub(t.targetId)]);
    if (a) await repo.updateClub(a.userId, { successfulTrades: a.successfulTrades + 1 });
    if (b) await repo.updateClub(b.userId, { successfulTrades: b.successfulTrades + 1 });
  }
  return res;
}
