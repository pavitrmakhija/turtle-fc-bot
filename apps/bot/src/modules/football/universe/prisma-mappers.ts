/**
 * Shared Prisma <-> domain mapping helpers and transactional wallet update logic.
 */

import type { Prisma } from "@turtle/database";
import type {
  FootballClubData,
  FootballMatchRecord,
  FootballResource,
  FootballTradeData,
  FootballTournamentData,
  FootballWalletData,
  OwnedCardData,
  PlayerTemplateData,
  ResourceBundle,
  SquadPresetData,
  SquadSlotData,
  TournamentEntryData,
} from "./types.js";

export type TxClient = Prisma.TransactionClient;

const RESOURCE_COL: Record<FootballResource, "coins" | "gems" | "stars" | "rankTokens" | "trainingXp"> = {
  COINS: "coins",
  GEMS: "gems",
  STARS: "stars",
  RANK_TOKENS: "rankTokens",
  TRAINING_XP: "trainingXp",
};

export function mapTemplateRow(r: Record<string, unknown>): PlayerTemplateData {
  return r as unknown as PlayerTemplateData;
}

export function mapClubRow(r: { trophiesJson: unknown } & Record<string, unknown>): FootballClubData {
  return {
    ...(r as unknown as FootballClubData),
    trophies: Array.isArray(r.trophiesJson) ? (r.trophiesJson as string[]) : [],
  };
}

export function mapPresetRow(
  r: { slots: Array<{ slotIndex: number; slotLabel: string; roleGroup: string; ownedCardId: string }> } & Record<string, unknown>,
): SquadPresetData {
  return {
    ...(r as unknown as SquadPresetData),
    slots: r.slots.map((s): SquadSlotData => ({
      slotIndex: s.slotIndex,
      slotLabel: s.slotLabel,
      roleGroup: s.roleGroup as SquadSlotData["roleGroup"],
      ownedCardId: s.ownedCardId,
    })),
  };
}

export function mapTradeRow(
  r: { offers: Array<{ side: string; ownerId: string; ownedCardId: string }> } & Record<string, unknown>,
): FootballTradeData {
  return {
    ...(r as unknown as FootballTradeData),
    offers: r.offers.map((o) => ({
      side: o.side as "INITIATOR" | "TARGET",
      ownerId: o.ownerId,
      ownedCardId: o.ownedCardId,
    })),
  };
}

export function mapTournamentRow(
  r: { entries: TournamentEntryData[]; bracketJson: unknown; rewardsJson: unknown } & Record<string, unknown>,
): FootballTournamentData {
  return {
    ...(r as unknown as FootballTournamentData),
    bracketJson: (r.bracketJson ?? {}) as Record<string, unknown>,
    rewardsJson: (r.rewardsJson ?? {}) as Record<string, unknown>,
    entries: r.entries.map((e) => ({ ...e })),
  };
}

export function mapMatchRow(r: Record<string, unknown>): FootballMatchRecord {
  return r as unknown as FootballMatchRecord;
}

/**
 * Applies a resource bundle atomically inside an open Prisma transaction.
 * Rejects any debit that would drive a wallet resource negative.
 */
export async function applyWalletDeltaTx(
  tx: TxClient,
  userId: string,
  delta: ResourceBundle,
  reason: string,
  refId?: string | null,
): Promise<{ ok: true; wallet: FootballWalletData } | { ok: false; error: string }> {
  const wallet = await tx.footballWallet.upsert({
    where: { userId },
    update: {},
    create: { userId },
  });

  const data: Record<string, number> = {};
  const entries = (Object.entries(delta) as Array<[FootballResource, number | undefined]>).filter(([, v]) => Boolean(v));
  for (const [res, amt] of entries) {
    const col = RESOURCE_COL[res];
    const nextVal = wallet[col] + amt!;
    if (nextVal < 0) return { ok: false, error: `Insufficient ${res}` };
    data[col] = nextVal;
  }

  const updated = await tx.footballWallet.update({ where: { userId }, data });
  for (const [res, amt] of entries) {
    const col = RESOURCE_COL[res];
    await tx.footballTransaction.create({
      data: {
        userId,
        resource: res,
        amount: amt!,
        balanceAfter: updated[col],
        reason,
        refId: refId ?? null,
      },
    });
  }
  return { ok: true, wallet: updated };
}

export function cardCreateInput(ownerId: string, templateId: string, acquiredVia: string, tradeEligible = true) {
  return { ownerId, templateId, acquiredVia, tradeEligible };
}

export function mapCardRow(r: Record<string, unknown>): OwnedCardData {
  return r as unknown as OwnedCardData;
}
