/**
 * Prisma repository operations for Catalog, Club, Wallet, Cards, Dex, Squads, and Spawns.
 */

import crypto from "node:crypto";
import type { Prisma, PrismaClient } from "@turtle/database";
import { ECONOMY_CONFIG } from "./balance.js";
import {
  applyWalletDeltaTx,
  cardCreateInput,
  mapCardRow,
  mapClubRow,
  mapPresetRow,
  mapTemplateRow,
} from "./prisma-mappers.js";
import type { TxResult } from "./repository.js";
import type {
  ActiveSpawnData,
  FootballClubData,
  FootballResource,
  OwnedCardData,
  PlayerTemplateData,
  ResourceBundle,
  SpawnConfigData,
  SquadPresetData,
  TacticPresetData,
} from "./types.js";

let templatesCache: PlayerTemplateData[] | null = null;

function toTemplateData(t: PlayerTemplateData) {
  return {
    id: t.id,
    playerId: t.playerId,
    basePlayerId: t.basePlayerId,
    slug: t.slug,
    name: t.name,
    aliases: t.aliases,
    nationality: t.nationality,
    club: t.club,
    league: t.league,
    primaryPos: t.primaryPos,
    secondaryPositions: t.secondaryPositions,
    baseOvr: t.baseOvr,
    rarity: t.rarity,
    cardVersion: t.cardVersion,
    category: t.category,
    season: t.season,
    pac: t.pac,
    sho: t.sho,
    pas: t.pas,
    dri: t.dri,
    def: t.def,
    phy: t.phy,
    gkReflexes: t.gkReflexes,
    gkPositioning: t.gkPositioning,
    gkHandling: t.gkHandling,
    gkDiving: t.gkDiving,
    gkDistribution: t.gkDistribution,
    weakFoot: t.weakFoot,
    skillRating: t.skillRating,
    preferredFoot: t.preferredFoot,
    workRateAtt: t.workRateAtt,
    workRateDef: t.workRateDef,
    playstyles: t.playstyles,
    obtainHint: t.obtainHint,
    tradeEligible: t.tradeEligible,
    isBeginnerPool: t.isBeginnerPool,
    cardImageUrl: t.cardImageUrl,
  };
}

export function createClubRepoOps(prisma: PrismaClient) {
  return {
    async ensureTemplatesSeeded(templates: readonly PlayerTemplateData[]) {
      const targetIds = templates.map((t) => t.id);
      const existing = await prisma.playerTemplate.findMany({
        where: { id: { in: targetIds } },
        select: { id: true, category: true, playerId: true, pac: true, gkReflexes: true, primaryPos: true, club: true, league: true, nationality: true },
      });
      const existingMap = new Map(existing.map((r) => [r.id, r]));
      const toCreate = templates.filter((t) => !existingMap.has(t.id));
      const toUpdate = templates.filter((t) => {
        const cur = existingMap.get(t.id);
        if (!cur) return false;
        const staleNull = t.primaryPos === "GK" ? cur.pac !== null : cur.gkReflexes !== null;
        return (
          cur.category !== t.category ||
          cur.playerId !== t.playerId ||
          cur.club !== t.club ||
          cur.league !== t.league ||
          cur.nationality !== t.nationality ||
          staleNull
        );
      });
      if (toCreate.length === 0 && toUpdate.length === 0) return;

      templatesCache = null;
      if (toCreate.length > 0) {
        await prisma.playerTemplate.createMany({
          data: toCreate.map(toTemplateData),
          skipDuplicates: true,
        });
      }
      for (const t of toUpdate) {
        const payload = toTemplateData(t);
        await prisma.playerTemplate.update({ where: { id: t.id }, data: payload });
      }
    },

    async getTemplate(id: string) {
      if (templatesCache) {
        const cached = templatesCache.find((t) => t.id === id);
        if (cached) return cached;
      }
      const r = await prisma.playerTemplate.findUnique({ where: { id } });
      return r ? mapTemplateRow(r as unknown as Record<string, unknown>) : null;
    },

    async listTemplates() {
      if (templatesCache) return templatesCache;
      const seasonRows = await prisma.playerTemplate.findMany({ where: { season: "2026" } });
      const rows = seasonRows.length > 0 ? seasonRows : await prisma.playerTemplate.findMany();
      const mapped = rows.map((r) => mapTemplateRow(r as unknown as Record<string, unknown>));
      if (mapped.length > 0) templatesCache = mapped;
      return mapped;
    },

    async getClub(userId: string) {
      const r = await prisma.footballClub.findUnique({ where: { userId } });
      return r ? mapClubRow(r as unknown as { trophiesJson: unknown } & Record<string, unknown>) : null;
    },

    async createClubAtomic(
      club: FootballClubData,
      starterWallet: ResourceBundle,
      starterTemplates: Array<{ templateId: string; acquiredVia: string }>,
      preset: Omit<SquadPresetData, "id" | "updatedAt">,
    ): Promise<TxResult<{ club: FootballClubData; wallet: Awaited<ReturnType<typeof prisma.footballWallet.upsert>>; cards: OwnedCardData[] }>> {
      try {
        const result = await prisma.$transaction(async (tx) => {
          const created = await tx.footballClub.create({
            data: {
              userId: club.userId, name: club.name, badge: club.badge, abbreviation: club.abbreviation,
              division: club.division, highestDivision: club.highestDivision, mmr: club.mmr,
              trophiesJson: club.trophies as unknown as Prisma.InputJsonValue,
              featuredBadges: club.featuredBadges,
            },
          });
          const wRes = await applyWalletDeltaTx(tx, club.userId, starterWallet, "STARTER_GRANT");
          if (!wRes.ok) throw new Error(wRes.error);
          const cardInputs = starterTemplates.map((st) => ({
            id: `fc_${crypto.randomUUID().replaceAll("-", "")}`,
            ...cardCreateInput(club.userId, st.templateId, st.acquiredVia),
          }));
          await tx.ownedCard.createMany({ data: cardInputs });
          await tx.dexDiscovery.createMany({
            data: starterTemplates.map((st) => ({
              userId: club.userId,
              templateId: st.templateId,
              source: st.acquiredVia,
            })),
            skipDuplicates: true,
          });
          const cardRows = await tx.ownedCard.findMany({ where: { id: { in: cardInputs.map((c) => c.id) } } });
          const byId = new Map(cardRows.map((c) => [c.id, mapCardRow(c as unknown as Record<string, unknown>)]));
          const cards: OwnedCardData[] = cardInputs.map((c) => byId.get(c.id)!).filter(Boolean);
          await tx.footballSquadPreset.create({
            data: {
              userId: club.userId, slotNumber: preset.slotNumber, name: preset.name, formation: preset.formation,
              mentality: preset.mentality, buildUp: preset.buildUp, defensiveApproach: preset.defensiveApproach,
              width: preset.width, defensiveLine: preset.defensiveLine, isActive: preset.isActive,
              slots: {
                create: preset.slots.map((s, idx) => ({
                  slotIndex: s.slotIndex, slotLabel: s.slotLabel, roleGroup: s.roleGroup,
                  ownedCardId: cardInputs[idx]?.id ?? s.ownedCardId,
                })),
              },
            },
          });
          return { club: mapClubRow(created as unknown as { trophiesJson: unknown } & Record<string, unknown>), wallet: wRes.wallet, cards };
        });
        return { ok: true, data: result };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : "Could not create club." };
      }
    },

    async updateClub(userId: string, patch: Partial<FootballClubData>) {
      const { trophies, ...rest } = patch;
      const r = await prisma.footballClub.update({
        where: { userId },
        data: {
          ...(rest as Prisma.FootballClubUpdateInput),
          ...(trophies !== undefined ? { trophiesJson: trophies as unknown as Prisma.InputJsonValue } : {}),
        },
      });
      return mapClubRow(r as unknown as { trophiesJson: unknown } & Record<string, unknown>);
    },

    async listClubs(orderBy: "mmr" | "seasonStars" | "tournamentWins" | "level", limit = 20) {
      const rows = await prisma.footballClub.findMany({ orderBy: { [orderBy]: "desc" }, take: limit });
      return rows.map((r) => mapClubRow(r as unknown as { trophiesJson: unknown } & Record<string, unknown>));
    },

    async getWallet(userId: string) {
      return prisma.footballWallet.upsert({ where: { userId }, update: {}, create: { userId } });
    },

    async applyWalletDelta(userId: string, delta: ResourceBundle, reason: string, refId?: string | null) {
      return prisma.$transaction(async (tx) => {
        const res = await applyWalletDeltaTx(tx, userId, delta, reason, refId);
        return res.ok ? { ok: true, data: res.wallet } : { ok: false, error: res.error };
      });
    },

    async listTransactions(userId: string, limit = 25) {
      return prisma.footballTransaction.findMany({ where: { userId }, orderBy: { createdAt: "desc" }, take: limit });
    },

    async claimRewardOnce(userId: string, claimKey: string, periodKey: string, rewards: ResourceBundle, reason: string) {
      try {
        const data = await prisma.$transaction(async (tx) => {
          const claim = await tx.footballRewardClaim.create({
            data: { userId, claimKey, periodKey, rewardsJson: rewards as unknown as Prisma.InputJsonValue },
          });
          const wRes = await applyWalletDeltaTx(tx, userId, rewards, reason, claim.id);
          if (!wRes.ok) throw new Error(wRes.error);
          return { claim: { ...claim, rewardsJson: rewards }, wallet: wRes.wallet };
        });
        return { ok: true, data };
      } catch {
        return { ok: false, error: "Reward already claimed" };
      }
    },

    async hasRewardClaim(userId: string, claimKey: string, periodKey: string) {
      const row = await prisma.footballRewardClaim.findUnique({ where: { userId_claimKey_periodKey: { userId, claimKey, periodKey } } });
      return row !== null;
    },

    async listOwnedCards(userId: string) {
      const rows = await prisma.ownedCard.findMany({ where: { ownerId: userId } });
      return rows.map((r) => mapCardRow(r as unknown as Record<string, unknown>));
    },

    async getOwnedCard(cardId: string) {
      const r = await prisma.ownedCard.findUnique({ where: { id: cardId } });
      return r ? mapCardRow(r as unknown as Record<string, unknown>) : null;
    },

    async grantCard(ownerId: string, templateId: string, acquiredVia: string, tradeEligible = true) {
      return prisma.$transaction(async (tx) => {
        const c = await tx.ownedCard.create({ data: cardCreateInput(ownerId, templateId, acquiredVia, tradeEligible) });
        await tx.dexDiscovery.upsert({
          where: { userId_templateId: { userId: ownerId, templateId } },
          update: {},
          create: { userId: ownerId, templateId, source: acquiredVia },
        });
        return mapCardRow(c as unknown as Record<string, unknown>);
      });
    },

    async grantCardsAtomic(ownerId: string, items: Array<{ templateId: string; acquiredVia: string }>) {
      return prisma.$transaction(async (tx) => {
        const out: OwnedCardData[] = [];
        for (const item of items) {
          const c = await tx.ownedCard.create({ data: cardCreateInput(ownerId, item.templateId, item.acquiredVia) });
          await tx.dexDiscovery.upsert({
            where: { userId_templateId: { userId: ownerId, templateId: item.templateId } },
            update: {},
            create: { userId: ownerId, templateId: item.templateId, source: item.acquiredVia },
          });
          out.push(mapCardRow(c as unknown as Record<string, unknown>));
        }
        return out;
      });
    },

    async updateOwnedCard(cardId: string, patch: Partial<OwnedCardData>) {
      const r = await prisma.ownedCard.update({ where: { id: cardId }, data: patch as Prisma.OwnedCardUpdateInput });
      return mapCardRow(r as unknown as Record<string, unknown>);
    },

    async deleteOwnedCard(cardId: string) {
      await prisma.ownedCard.delete({ where: { id: cardId } });
    },

    async transferCardOwner(cardId: string, expectedOwnerId: string, newOwnerId: string, source: string) {
      return prisma.$transaction(async (tx) => {
        const c = await tx.ownedCard.findUnique({ where: { id: cardId } });
        if (!c || c.ownerId !== expectedOwnerId) return { ok: false, error: "Card ownership mismatch" };
        if (c.reservedReason) return { ok: false, error: `Card reserved (${c.reservedReason})` };
        await tx.footballSquadSlot.deleteMany({ where: { ownedCardId: cardId } });
        const upd = await tx.ownedCard.update({
          where: { id: cardId },
          data: { ownerId: newOwnerId, acquiredVia: source, isFavorite: false },
        });
        await tx.dexDiscovery.upsert({
          where: { userId_templateId: { userId: newOwnerId, templateId: c.templateId } },
          update: {},
          create: { userId: newOwnerId, templateId: c.templateId, source },
        });
        return { ok: true, data: mapCardRow(upd as unknown as Record<string, unknown>) };
      });
    },

    async listDiscoveries(userId: string) { return prisma.dexDiscovery.findMany({ where: { userId } }); },

    async recordDiscovery(userId: string, templateId: string, source: string) {
      await prisma.dexDiscovery.upsert({
        where: { userId_templateId: { userId, templateId } },
        update: {},
        create: { userId, templateId, source },
      });
    },

    async listAchievements(userId: string) { return prisma.footballAchievement.findMany({ where: { userId } }); },

    async unlockAchievement(userId: string, key: string) {
      try {
        await prisma.footballAchievement.create({ data: { userId, key } });
        return true;
      } catch {
        return false;
      }
    },

    async listSquadPresets(userId: string) {
      const rows = await prisma.footballSquadPreset.findMany({ where: { userId }, include: { slots: true }, orderBy: { slotNumber: "asc" } });
      return rows.map((r) => mapPresetRow(r as unknown as { slots: Array<{ slotIndex: number; slotLabel: string; roleGroup: string; ownedCardId: string }> } & Record<string, unknown>));
    },

    async saveSquadPreset(preset: Omit<SquadPresetData, "id" | "updatedAt">) {
      return prisma.$transaction(async (tx) => {
        if (preset.isActive) {
          await tx.footballSquadPreset.updateMany({ where: { userId: preset.userId }, data: { isActive: false } });
        }
        const upserted = await tx.footballSquadPreset.upsert({
          where: { userId_slotNumber: { userId: preset.userId, slotNumber: preset.slotNumber } },
          update: {
            name: preset.name, formation: preset.formation, captainCardId: preset.captainCardId,
            penaltyCardId: preset.penaltyCardId, freeKickCardId: preset.freeKickCardId, cornerCardId: preset.cornerCardId,
            mentality: preset.mentality, buildUp: preset.buildUp, defensiveApproach: preset.defensiveApproach,
            width: preset.width, defensiveLine: preset.defensiveLine, isActive: preset.isActive,
          },
          create: {
            userId: preset.userId, slotNumber: preset.slotNumber, name: preset.name, formation: preset.formation,
            captainCardId: preset.captainCardId, penaltyCardId: preset.penaltyCardId, freeKickCardId: preset.freeKickCardId,
            cornerCardId: preset.cornerCardId, mentality: preset.mentality, buildUp: preset.buildUp,
            defensiveApproach: preset.defensiveApproach, width: preset.width, defensiveLine: preset.defensiveLine,
            isActive: preset.isActive,
          },
        });
        await tx.footballSquadSlot.deleteMany({ where: { presetId: upserted.id } });
        if (preset.slots.length > 0) {
          await tx.footballSquadSlot.createMany({
            data: preset.slots.map((s) => ({
              presetId: upserted.id, slotIndex: s.slotIndex, slotLabel: s.slotLabel,
              roleGroup: s.roleGroup, ownedCardId: s.ownedCardId,
            })),
          });
        }
        const full = await tx.footballSquadPreset.findUniqueOrThrow({ where: { id: upserted.id }, include: { slots: true } });
        return mapPresetRow(full as unknown as { slots: Array<{ slotIndex: number; slotLabel: string; roleGroup: string; ownedCardId: string }> } & Record<string, unknown>);
      });
    },

    async listTacticPresets(userId: string) {
      const rows = await prisma.footballTacticPreset.findMany({ where: { userId } });
      return rows as unknown as TacticPresetData[];
    },

    async saveTacticPreset(preset: Omit<TacticPresetData, "id" | "updatedAt">) {
      const r = await prisma.footballTacticPreset.upsert({
        where: { userId_name: { userId: preset.userId, name: preset.name } },
        update: { mentality: preset.mentality, buildUp: preset.buildUp, defensiveApproach: preset.defensiveApproach, width: preset.width, defensiveLine: preset.defensiveLine },
        create: preset,
      });
      return r as unknown as TacticPresetData;
    },

    async getSpawnConfig(guildId: string): Promise<SpawnConfigData> {
      const r = await prisma.footballSpawnConfig.upsert({
        where: { guildId },
        update: {},
        create: {
          guildId, messagesPerSpawn: ECONOMY_CONFIG.spawnDefaultMessages,
          cooldownSec: ECONOMY_CONFIG.spawnDefaultCooldownSec, spawnTtlSec: ECONOMY_CONFIG.spawnDefaultTtlSec,
        },
      });
      return r as unknown as SpawnConfigData;
    },

    async upsertSpawnConfig(guildId: string, patch: Partial<SpawnConfigData>) {
      const r = await prisma.footballSpawnConfig.upsert({
        where: { guildId },
        update: patch as Prisma.FootballSpawnConfigUpdateInput,
        create: { ...(patch as Prisma.FootballSpawnConfigCreateInput), guildId },
      });
      return r as unknown as SpawnConfigData;
    },

    async listAutoSpawnConfigs(): Promise<SpawnConfigData[]> {
      const rows = await prisma.footballSpawnConfig.findMany({
        where: { autoSpawnEnabled: true, autoSpawnChannelId: { not: null } },
      });
      return rows as unknown as SpawnConfigData[];
    },

    async createActiveSpawn(spawn: Omit<ActiveSpawnData, "id" | "createdAt" | "claimedBy" | "claimedAt">) {
      const r = await prisma.footballActiveSpawn.create({ data: spawn });
      return r as unknown as ActiveSpawnData;
    },

    async getActiveSpawn(channelId: string) {
      const r = await prisma.footballActiveSpawn.findFirst({
        where: { channelId, claimedBy: null, expiresAt: { gt: new Date() } },
        orderBy: { createdAt: "desc" },
      });
      return r ? (r as unknown as ActiveSpawnData) : null;
    },

    async claimSpawnAtomic(spawnId: string, userId: string, coinsReward: number) {
      return prisma.$transaction(async (tx) => {
        const claimed = await tx.footballActiveSpawn.updateMany({
          where: { id: spawnId, claimedBy: null, expiresAt: { gt: new Date() } },
          data: { claimedBy: userId, claimedAt: new Date() },
        });
        if (claimed.count === 0) return { ok: false, error: "Already claimed or expired" };
        const spawn = await tx.footballActiveSpawn.findUniqueOrThrow({ where: { id: spawnId } });
        const card = await tx.ownedCard.create({ data: cardCreateInput(userId, spawn.templateId, "SPAWN") });
        await tx.dexDiscovery.upsert({
          where: { userId_templateId: { userId, templateId: spawn.templateId } },
          update: {},
          create: { userId, templateId: spawn.templateId, source: "SPAWN" },
        });
        await applyWalletDeltaTx(tx, userId, { COINS: coinsReward }, "SPAWN_CLAIM", spawnId);
        return { ok: true, data: { spawn: spawn as unknown as ActiveSpawnData, card: mapCardRow(card as unknown as Record<string, unknown>) } };
      });
    },

    async countResourceTotals(userId: string): Promise<Record<FootballResource, number>> {
      const w = await prisma.footballWallet.upsert({ where: { userId }, update: {}, create: { userId } });
      return { COINS: w.coins, GEMS: w.gems, STARS: w.stars, RANK_TOKENS: w.rankTokens, TRAINING_XP: w.trainingXp };
    },
  };
}
