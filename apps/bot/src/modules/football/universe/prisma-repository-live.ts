/**
 * Prisma repository operations for Matches, Matchmaking, Seasons, Market, Trades,
 * Events, Tournaments, and Admin Audit Logs.
 */

import type { Prisma, PrismaClient } from "@turtle/database";
import {
  applyWalletDeltaTx,
  mapMatchRow,
  mapTournamentRow,
  mapTradeRow,
} from "./prisma-mappers.js";
import type {
  FootballEventData,
  FootballMatchDecisionData,
  FootballMatchEventData,
  FootballMatchMode,
  FootballMatchRecord,
  FootballTournamentData,
  MarketListingData,
  MatchmakingEntryData,
  SeasonProgressData,
  TournamentEntryData,
} from "./types.js";

export function createLiveRepoOps(prisma: PrismaClient) {
  return {
    async createMatch(record: Omit<FootballMatchRecord, "id" | "createdAt" | "updatedAt">) {
      const r = await prisma.footballMatch.create({
        data: {
          guildId: record.guildId, channelId: record.channelId, messageId: record.messageId,
          mode: record.mode, status: record.status, seed: record.seed,
          homeUserId: record.homeUserId, awayUserId: record.awayUserId, awayCpuKey: record.awayCpuKey,
          tournamentMatchId: record.tournamentMatchId, stateJson: record.stateJson as Prisma.InputJsonValue,
          phase: record.phase, minute: record.minute, homeScore: record.homeScore, awayScore: record.awayScore,
          winnerUserId: record.winnerUserId, deadlineAt: record.deadlineAt,
          participants: { create: record.participants },
        },
        include: { participants: true, events: true, decisions: true },
      });
      return mapMatchRow(r as unknown as Record<string, unknown>);
    },

    async getMatch(matchId: string) {
      const r = await prisma.footballMatch.findUnique({
        where: { id: matchId },
        include: { participants: true, events: { orderBy: { seq: "asc" } }, decisions: true },
      });
      return r ? mapMatchRow(r as unknown as Record<string, unknown>) : null;
    },

    async listActiveMatches(guildId?: string) {
      const rows = await prisma.footballMatch.findMany({
        where: {
          status: { in: ["WAITING_OPPONENT", "ACTIVE", "EXTRA_TIME", "PENALTIES"] },
          ...(guildId ? { guildId } : {}),
        },
        include: { participants: true, events: { orderBy: { seq: "asc" } }, decisions: true },
      });
      return rows.map((r) => mapMatchRow(r as unknown as Record<string, unknown>));
    },

    async saveMatchState(
      matchId: string,
      patch: Partial<Pick<FootballMatchRecord, "status" | "stateJson" | "phase" | "minute" | "homeScore" | "awayScore" | "winnerUserId" | "deadlineAt" | "messageId">>,
      newEvents?: FootballMatchEventData[],
    ) {
      return prisma.$transaction(async (tx) => {
        if (newEvents && newEvents.length > 0) {
          await tx.footballMatchEvent.createMany({
            data: newEvents.map((e) => ({
              matchId, seq: e.seq, minute: e.minute, phase: e.phase,
              kind: e.kind, actorName: e.actorName, description: e.description,
              dataJson: e.dataJson as Prisma.InputJsonValue,
            })),
            skipDuplicates: true,
          });
        }
        const r = await tx.footballMatch.update({
          where: { id: matchId },
          data: patch as Prisma.FootballMatchUpdateInput,
          include: { participants: true, events: { orderBy: { seq: "asc" } }, decisions: true },
        });
        return mapMatchRow(r as unknown as Record<string, unknown>);
      });
    },

    async recordMatchDecision(matchId: string, decision: FootballMatchDecisionData) {
      try {
        await prisma.footballMatchDecision.create({
          data: {
            matchId, phase: decision.phase, side: decision.side, userId: decision.userId,
            action: decision.action, isDefault: decision.isDefault, isManagerDilemma: decision.isManagerDilemma,
          },
        });
        const list = await prisma.footballMatchDecision.findMany({ where: { matchId, phase: decision.phase } });
        return { ok: true, data: list as unknown as FootballMatchDecisionData[] };
      } catch {
        return { ok: false, error: "Decision already locked for this phase" };
      }
    },

    async listMatchesForUser(userId: string, limit = 10) {
      const rows = await prisma.footballMatch.findMany({
        where: { OR: [{ homeUserId: userId }, { awayUserId: userId }] },
        orderBy: { updatedAt: "desc" },
        take: limit,
        include: { participants: true, events: { orderBy: { seq: "asc" } }, decisions: true },
      });
      return rows.map((r) => mapMatchRow(r as unknown as Record<string, unknown>));
    },

    async countMatchesBetween(a: string, b: string, mode: FootballMatchMode, since: Date) {
      return prisma.footballMatch.count({
        where: {
          mode, status: "FINISHED", createdAt: { gte: since },
          OR: [{ homeUserId: a, awayUserId: b }, { homeUserId: b, awayUserId: a }],
        },
      });
    },

    async markParticipantRewardsClaimed(matchId: string, userId: string, ratingDelta: number) {
      const res = await prisma.footballMatchParticipant.updateMany({
        where: { matchId, userId, rewardsClaimed: false },
        data: { rewardsClaimed: true, ratingDelta },
      });
      return res.count > 0;
    },

    async enqueueMatchmaking(entry: Omit<MatchmakingEntryData, "joinedAt">) {
      const r = await prisma.footballMatchmakingEntry.upsert({
        where: { userId: entry.userId },
        update: { guildId: entry.guildId, mmr: entry.mmr, squadOvr: entry.squadOvr, mode: entry.mode, joinedAt: new Date() },
        create: entry,
      });
      return r as unknown as MatchmakingEntryData;
    },

    async dequeueMatchmaking(userId: string) {
      await prisma.footballMatchmakingEntry.deleteMany({ where: { userId } });
    },

    async listMatchmakingQueue(mode: FootballMatchMode) {
      const rows = await prisma.footballMatchmakingEntry.findMany({ where: { mode }, orderBy: { joinedAt: "asc" } });
      return rows as unknown as MatchmakingEntryData[];
    },

    async getSeasonProgress(userId: string, seasonKey: string) {
      const r = await prisma.footballSeasonProgress.findUnique({ where: { userId_seasonKey: { userId, seasonKey } } });
      return r ? (r as unknown as SeasonProgressData) : null;
    },

    async upsertSeasonProgress(progress: SeasonProgressData) {
      const r = await prisma.footballSeasonProgress.upsert({
        where: { userId_seasonKey: { userId: progress.userId, seasonKey: progress.seasonKey } },
        update: progress,
        create: progress,
      });
      return r as unknown as SeasonProgressData;
    },

    async listSeasonLeaderboard(seasonKey: string, limit = 20) {
      const rows = await prisma.footballSeasonProgress.findMany({
        where: { seasonKey }, orderBy: [{ stars: "desc" }, { mmr: "desc" }], take: limit,
      });
      return rows as unknown as SeasonProgressData[];
    },

    async createListingAtomic(sellerId: string, ownedCardId: string, priceCoins: number, feeRateBps: number, expiresAt: Date) {
      return prisma.$transaction(async (tx) => {
        const card = await tx.ownedCard.findUnique({ where: { id: ownedCardId } });
        if (!card || card.ownerId !== sellerId) return { ok: false, error: "You do not own this card" };
        if (!card.tradeEligible) return { ok: false, error: "This card cannot be listed" };
        const reserve = await tx.ownedCard.updateMany({ where: { id: ownedCardId, reservedReason: null }, data: { reservedReason: "LISTED" } });
        if (reserve.count === 0) return { ok: false, error: "Card is already reserved" };
        await tx.footballSquadSlot.deleteMany({ where: { ownedCardId } });
        const listing = await tx.footballMarketListing.create({
          data: { sellerId, ownedCardId, templateId: card.templateId, priceCoins, feeRateBps, status: "ACTIVE", expiresAt },
        });
        return { ok: true, data: listing as unknown as MarketListingData };
      });
    },

    async getListing(listingId: string) {
      const r = await prisma.footballMarketListing.findUnique({ where: { id: listingId } });
      return r ? (r as unknown as MarketListingData) : null;
    },

    async listMarketListings(filter?: { templateId?: string; status?: "ACTIVE" | "SOLD" | "CANCELLED" | "EXPIRED" }) {
      const rows = await prisma.footballMarketListing.findMany({
        where: { ...(filter?.templateId ? { templateId: filter.templateId } : {}), ...(filter?.status ? { status: filter.status } : {}) },
        orderBy: { createdAt: "desc" },
      });
      return rows as unknown as MarketListingData[];
    },

    async buyListingAtomic(listingId: string, buyerId: string, now = new Date()) {
      return prisma.$transaction(async (tx) => {
        const claimed = await tx.footballMarketListing.updateMany({
          where: { id: listingId, status: "ACTIVE", expiresAt: { gt: now }, sellerId: { not: buyerId } },
          data: { status: "SOLD", buyerId, soldAt: now },
        });
        if (claimed.count === 0) return { ok: false, error: "Listing is no longer available or expired" };
        const listing = await tx.footballMarketListing.findUniqueOrThrow({ where: { id: listingId } });
        const debit = await applyWalletDeltaTx(tx, buyerId, { COINS: -listing.priceCoins }, "MARKET_BUY", listing.id);
        if (!debit.ok) throw new Error(debit.error);
        const fee = Math.round((listing.priceCoins * listing.feeRateBps) / 10000);
        const netProceeds = listing.priceCoins - fee;
        await applyWalletDeltaTx(tx, listing.sellerId, { COINS: netProceeds }, "MARKET_SELL", listing.id);
        await tx.ownedCard.update({ where: { id: listing.ownedCardId }, data: { ownerId: buyerId, reservedReason: null, acquiredVia: "MARKET", isFavorite: false } });
        await tx.dexDiscovery.upsert({
          where: { userId_templateId: { userId: buyerId, templateId: listing.templateId } },
          update: {},
          create: { userId: buyerId, templateId: listing.templateId, source: "MARKET" },
        });
        return { ok: true, data: { listing: listing as unknown as MarketListingData, netProceeds, fee } };
      }).catch((err: unknown) => ({ ok: false, error: err instanceof Error ? err.message : "Purchase failed" }));
    },

    async cancelListingAtomic(listingId: string, actorId: string) {
      return prisma.$transaction(async (tx) => {
        const upd = await tx.footballMarketListing.updateMany({ where: { id: listingId, sellerId: actorId, status: "ACTIVE" }, data: { status: "CANCELLED" } });
        if (upd.count === 0) return { ok: false, error: "Listing not active or not yours" };
        const listing = await tx.footballMarketListing.findUniqueOrThrow({ where: { id: listingId } });
        await tx.ownedCard.updateMany({ where: { id: listing.ownedCardId, reservedReason: "LISTED" }, data: { reservedReason: null } });
        return { ok: true, data: listing as unknown as MarketListingData };
      });
    },

    async expireListings(now = new Date()) {
      return prisma.$transaction(async (tx) => {
        const stale = await tx.footballMarketListing.findMany({ where: { status: "ACTIVE", expiresAt: { lte: now } } });
        for (const l of stale) {
          await tx.footballMarketListing.update({ where: { id: l.id }, data: { status: "EXPIRED" } });
          await tx.ownedCard.updateMany({ where: { id: l.ownedCardId, reservedReason: "LISTED" }, data: { reservedReason: null } });
        }
        return stale.length;
      });
    },

    async createTradeAtomic(guildId: string, initiatorId: string, targetId: string, expiresAt: Date) {
      if (initiatorId === targetId) return { ok: false, error: "Cannot trade with yourself" };
      const t = await prisma.footballTrade.create({ data: { guildId, initiatorId, targetId, expiresAt }, include: { offers: true } });
      return { ok: true, data: mapTradeRow(t as unknown as { offers: Array<{ side: string; ownerId: string; ownedCardId: string }> } & Record<string, unknown>) };
    },

    async getTrade(tradeId: string) {
      const t = await prisma.footballTrade.findUnique({ where: { id: tradeId }, include: { offers: true } });
      return t ? mapTradeRow(t as unknown as { offers: Array<{ side: string; ownerId: string; ownedCardId: string }> } & Record<string, unknown>) : null;
    },

    async listTradesForUser(userId: string) {
      const rows = await prisma.footballTrade.findMany({ where: { OR: [{ initiatorId: userId }, { targetId: userId }] }, include: { offers: true }, orderBy: { updatedAt: "desc" } });
      return rows.map((t) => mapTradeRow(t as unknown as { offers: Array<{ side: string; ownerId: string; ownedCardId: string }> } & Record<string, unknown>));
    },

    async modifyTradeAtomic(tradeId: string, actorId: string, patch: { addCardId?: string; removeCardId?: string; coins?: number; rankTokens?: number }) {
      return prisma.$transaction(async (tx) => {
        const t = await tx.footballTrade.findUnique({ where: { id: tradeId } });
        if (!t || t.status !== "PENDING") return { ok: false, error: "Trade is not open" };
        if (actorId !== t.initiatorId && actorId !== t.targetId) return { ok: false, error: "Not a participant" };
        const side = actorId === t.initiatorId ? "INITIATOR" : "TARGET";
        if (patch.addCardId) {
          const c = await tx.ownedCard.findUnique({ where: { id: patch.addCardId } });
          if (!c || c.ownerId !== actorId || !c.tradeEligible) return { ok: false, error: "Card not eligible to trade" };
          const res = await tx.ownedCard.updateMany({ where: { id: c.id, reservedReason: null }, data: { reservedReason: "TRADE" } });
          if (res.count === 0) return { ok: false, error: "Card is already reserved" };
          await tx.footballSquadSlot.deleteMany({ where: { ownedCardId: c.id } });
          await tx.footballTradeOffer.create({ data: { tradeId, side, ownerId: actorId, ownedCardId: c.id } });
        }
        if (patch.removeCardId) {
          const del = await tx.footballTradeOffer.deleteMany({ where: { tradeId, ownerId: actorId, ownedCardId: patch.removeCardId } });
          if (del.count === 0) return { ok: false, error: "Card is not in your offer" };
          await tx.ownedCard.updateMany({ where: { id: patch.removeCardId, reservedReason: "TRADE" }, data: { reservedReason: null } });
        }
        const upd = await tx.footballTrade.update({
          where: { id: tradeId },
          data: {
            ...(patch.coins !== undefined ? (side === "INITIATOR" ? { initiatorCoins: Math.max(0, patch.coins) } : { targetCoins: Math.max(0, patch.coins) }) : {}),
            ...(patch.rankTokens !== undefined ? (side === "INITIATOR" ? { initiatorTokens: Math.max(0, patch.rankTokens) } : { targetTokens: Math.max(0, patch.rankTokens) }) : {}),
            initiatorConfirmed: false, targetConfirmed: false, version: { increment: 1 },
          },
          include: { offers: true },
        });
        return { ok: true, data: mapTradeRow(upd as unknown as { offers: Array<{ side: string; ownerId: string; ownedCardId: string }> } & Record<string, unknown>) };
      });
    },

    async confirmTradeAtomic(tradeId: string, actorId: string, now = new Date()) {
      return prisma.$transaction(async (tx) => {
        const t = await tx.footballTrade.findUnique({ where: { id: tradeId }, include: { offers: true } });
        if (!t || t.status !== "PENDING") return { ok: false, error: "Trade not open" };
        if (t.expiresAt <= now) return { ok: false, error: "Trade expired" };
        const isInit = actorId === t.initiatorId;
        const isTarg = actorId === t.targetId;
        if (!isInit && !isTarg) return { ok: false, error: "Not a participant" };
        const upd = await tx.footballTrade.update({
          where: { id: tradeId },
          data: isInit ? { initiatorConfirmed: true } : { targetConfirmed: true },
          include: { offers: true },
        });
        if (!upd.initiatorConfirmed || !upd.targetConfirmed) {
          return { ok: true, data: { trade: mapTradeRow(upd as unknown as { offers: Array<{ side: string; ownerId: string; ownedCardId: string }> } & Record<string, unknown>), executed: false } };
        }
        if (upd.initiatorCoins || upd.initiatorTokens) {
          const d1 = await applyWalletDeltaTx(tx, upd.initiatorId, { COINS: -upd.initiatorCoins, RANK_TOKENS: -upd.initiatorTokens }, "TRADE_OUT", tradeId);
          if (!d1.ok) throw new Error(d1.error);
          await applyWalletDeltaTx(tx, upd.targetId, { COINS: upd.initiatorCoins, RANK_TOKENS: upd.initiatorTokens }, "TRADE_IN", tradeId);
        }
        if (upd.targetCoins || upd.targetTokens) {
          const d2 = await applyWalletDeltaTx(tx, upd.targetId, { COINS: -upd.targetCoins, RANK_TOKENS: -upd.targetTokens }, "TRADE_OUT", tradeId);
          if (!d2.ok) throw new Error(d2.error);
          await applyWalletDeltaTx(tx, upd.initiatorId, { COINS: upd.targetCoins, RANK_TOKENS: upd.targetTokens }, "TRADE_IN", tradeId);
        }
        for (const o of upd.offers) {
          const c = await tx.ownedCard.findUnique({ where: { id: o.ownedCardId } });
          if (!c || c.ownerId !== o.ownerId) throw new Error("Card ownership changed");
          const nextOwner = o.side === "INITIATOR" ? upd.targetId : upd.initiatorId;
          await tx.ownedCard.update({ where: { id: c.id }, data: { ownerId: nextOwner, reservedReason: null, acquiredVia: "TRADE", isFavorite: false } });
          await tx.dexDiscovery.upsert({
            where: { userId_templateId: { userId: nextOwner, templateId: c.templateId } },
            update: {},
            create: { userId: nextOwner, templateId: c.templateId, source: "TRADE" },
          });
        }
        const done = await tx.footballTrade.update({ where: { id: tradeId }, data: { status: "COMPLETED" }, include: { offers: true } });
        return { ok: true, data: { trade: mapTradeRow(done as unknown as { offers: Array<{ side: string; ownerId: string; ownedCardId: string }> } & Record<string, unknown>), executed: true } };
      }).catch((err: unknown) => ({ ok: false, error: err instanceof Error ? err.message : "Trade execution failed" }));
    },

    async cancelTradeAtomic(tradeId: string, actorId: string) {
      return prisma.$transaction(async (tx) => {
        const t = await tx.footballTrade.findUnique({ where: { id: tradeId }, include: { offers: true } });
        if (!t || t.status !== "PENDING") return { ok: false, error: "Trade not open" };
        if (actorId !== t.initiatorId && actorId !== t.targetId) return { ok: false, error: "Not a participant" };
        for (const o of t.offers) {
          await tx.ownedCard.updateMany({ where: { id: o.ownedCardId, reservedReason: "TRADE" }, data: { reservedReason: null } });
        }
        const upd = await tx.footballTrade.update({ where: { id: tradeId }, data: { status: "CANCELLED" }, include: { offers: true } });
        return { ok: true, data: mapTradeRow(upd as unknown as { offers: Array<{ side: string; ownerId: string; ownedCardId: string }> } & Record<string, unknown>) };
      });
    },

    async expireTrades(now = new Date()) {
      return prisma.$transaction(async (tx) => {
        const stale = await tx.footballTrade.findMany({ where: { status: "PENDING", expiresAt: { lte: now } }, include: { offers: true } });
        for (const t of stale) {
          for (const o of t.offers) await tx.ownedCard.updateMany({ where: { id: o.ownedCardId, reservedReason: "TRADE" }, data: { reservedReason: null } });
          await tx.footballTrade.update({ where: { id: t.id }, data: { status: "EXPIRED" } });
        }
        return stale.length;
      });
    },

    async listEvents() {
      const rows = await prisma.footballEvent.findMany();
      return rows.map((r) => ({ ...r, configJson: (r.configJson ?? {}) as Record<string, unknown> })) as FootballEventData[];
    },

    async upsertEvent(event: Omit<FootballEventData, "updatedAt">) {
      const r = await prisma.footballEvent.upsert({
        where: { key: event.key },
        update: { name: event.name, kind: event.kind, description: event.description, configJson: event.configJson as Prisma.InputJsonValue, enabled: event.enabled, startsAt: event.startsAt, endsAt: event.endsAt },
        create: { key: event.key, name: event.name, kind: event.kind, description: event.description, configJson: event.configJson as Prisma.InputJsonValue, enabled: event.enabled, startsAt: event.startsAt, endsAt: event.endsAt },
      });
      return { ...r, configJson: (r.configJson ?? {}) as Record<string, unknown> } as FootballEventData;
    },

    async createTournament(t: Omit<FootballTournamentData, "id" | "createdAt" | "updatedAt">) {
      const r = await prisma.footballTournament.create({
        data: {
          guildId: t.guildId, name: t.name, format: t.format, status: t.status, mode: t.mode,
          maxParticipants: t.maxParticipants, maxOvr: t.maxOvr, requiredFormation: t.requiredFormation,
          requiredNation: t.requiredNation, createdBy: t.createdBy,
          bracketJson: t.bracketJson as Prisma.InputJsonValue, rewardsJson: t.rewardsJson as Prisma.InputJsonValue,
          startsAt: t.startsAt, matchDeadlineSec: t.matchDeadlineSec,
        },
        include: { entries: true },
      });
      return mapTournamentRow(r as unknown as { entries: TournamentEntryData[]; bracketJson: unknown; rewardsJson: unknown } & Record<string, unknown>);
    },

    async getTournament(id: string) {
      const r = await prisma.footballTournament.findUnique({ where: { id }, include: { entries: true } });
      return r ? mapTournamentRow(r as unknown as { entries: TournamentEntryData[]; bracketJson: unknown; rewardsJson: unknown } & Record<string, unknown>) : null;
    },

    async listTournaments(guildId: string) {
      const rows = await prisma.footballTournament.findMany({ where: { guildId }, include: { entries: true }, orderBy: { createdAt: "desc" } });
      return rows.map((r) => mapTournamentRow(r as unknown as { entries: TournamentEntryData[]; bracketJson: unknown; rewardsJson: unknown } & Record<string, unknown>));
    },

    async updateTournament(id: string, patch: Partial<FootballTournamentData>) {
      return prisma.$transaction(async (tx) => {
        if (patch.entries) {
          await tx.footballTournamentEntry.deleteMany({ where: { tournamentId: id } });
          if (patch.entries.length > 0) {
            await tx.footballTournamentEntry.createMany({ data: patch.entries.map((e) => ({ tournamentId: id, ...e })) });
          }
        }
        const { entries: _, ...rest } = patch;
        const r = await tx.footballTournament.update({
          where: { id },
          data: rest as Prisma.FootballTournamentUpdateInput,
          include: { entries: true },
        });
        return mapTournamentRow(r as unknown as { entries: TournamentEntryData[]; bracketJson: unknown; rewardsJson: unknown } & Record<string, unknown>);
      });
    },

    async appendAdminAudit(guildId: string, actorId: string, action: string, details: Record<string, unknown>) {
      await prisma.footballAdminAudit.create({ data: { guildId, actorId, action, detailsJson: details as Prisma.InputJsonValue } });
    },

    async listAdminAudit(guildId: string, limit = 25) {
      const rows = await prisma.footballAdminAudit.findMany({ where: { guildId }, orderBy: { createdAt: "desc" }, take: limit });
      return rows.map((r) => ({ ...r, detailsJson: (r.detailsJson ?? {}) as Record<string, unknown> }));
    },
  };
}
