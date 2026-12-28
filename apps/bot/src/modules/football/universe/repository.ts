/**
 * Persistence boundary for Football Club Universe.
 * Implemented by both PrismaFootballRepository (PostgreSQL production) and
 * MemoryFootballRepository (deterministic tests, concurrency checks, simulations).
 */

import type {
  AchievementData,
  ActiveSpawnData,
  AdminAuditData,
  DexDiscoveryData,
  FootballClubData,
  FootballEventData,
  FootballMatchDecisionData,
  FootballMatchEventData,
  FootballMatchMode,
  FootballMatchRecord,
  FootballMatchStatus,
  FootballResource,
  FootballRewardClaimData,
  FootballTournamentData,
  FootballTradeData,
  FootballTransactionData,
  FootballWalletData,
  MarketListingData,
  MatchmakingEntryData,
  OwnedCardData,
  PlayerTemplateData,
  ResourceBundle,
  SeasonProgressData,
  SpawnConfigData,
  SquadPresetData,
  TacticPresetData,
} from "./types.js";

export interface TxResult<T> {
  ok: boolean;
  error?: string | undefined;
  data?: T | undefined;
}

export interface FootballRepository {
  // Catalog
  ensureTemplatesSeeded(templates: readonly PlayerTemplateData[]): Promise<void>;
  getTemplate(id: string): Promise<PlayerTemplateData | null>;
  listTemplates(): Promise<PlayerTemplateData[]>;

  // Club & Wallet
  getClub(userId: string): Promise<FootballClubData | null>;
  createClubAtomic(
    club: FootballClubData,
    starterWallet: ResourceBundle,
    starterTemplates: Array<{ templateId: string; acquiredVia: string }>,
    preset: Omit<SquadPresetData, "id" | "updatedAt">,
  ): Promise<TxResult<{ club: FootballClubData; wallet: FootballWalletData; cards: OwnedCardData[] }>>;
  updateClub(userId: string, patch: Partial<FootballClubData>): Promise<FootballClubData>;
  listClubs(orderBy: "mmr" | "seasonStars" | "tournamentWins" | "level", limit?: number): Promise<FootballClubData[]>;
  getWallet(userId: string): Promise<FootballWalletData>;
  applyWalletDelta(
    userId: string,
    delta: ResourceBundle,
    reason: string,
    refId?: string | null,
  ): Promise<TxResult<FootballWalletData>>;
  listTransactions(userId: string, limit?: number): Promise<FootballTransactionData[]>;
  claimRewardOnce(
    userId: string,
    claimKey: string,
    periodKey: string,
    rewards: ResourceBundle,
    reason: string,
  ): Promise<TxResult<{ claim: FootballRewardClaimData; wallet: FootballWalletData }>>;
  hasRewardClaim(userId: string, claimKey: string, periodKey: string): Promise<boolean>;

  // Cards & Dex
  listOwnedCards(userId: string): Promise<OwnedCardData[]>;
  getOwnedCard(cardId: string): Promise<OwnedCardData | null>;
  grantCard(ownerId: string, templateId: string, acquiredVia: string, tradeEligible?: boolean): Promise<OwnedCardData>;
  grantCardsAtomic(ownerId: string, items: Array<{ templateId: string; acquiredVia: string }>): Promise<OwnedCardData[]>;
  updateOwnedCard(cardId: string, patch: Partial<OwnedCardData>): Promise<OwnedCardData>;
  deleteOwnedCard(cardId: string): Promise<void>;
  transferCardOwner(cardId: string, expectedOwnerId: string, newOwnerId: string, source: string): Promise<TxResult<OwnedCardData>>;
  listDiscoveries(userId: string): Promise<DexDiscoveryData[]>;
  recordDiscovery(userId: string, templateId: string, source: string): Promise<void>;

  // Achievements
  listAchievements(userId: string): Promise<AchievementData[]>;
  unlockAchievement(userId: string, key: string): Promise<boolean>;

  // Squads & Tactics
  listSquadPresets(userId: string): Promise<SquadPresetData[]>;
  saveSquadPreset(preset: Omit<SquadPresetData, "id" | "updatedAt">): Promise<SquadPresetData>;
  listTacticPresets(userId: string): Promise<TacticPresetData[]>;
  saveTacticPreset(preset: Omit<TacticPresetData, "id" | "updatedAt">): Promise<TacticPresetData>;

  // Spawns
  getSpawnConfig(guildId: string): Promise<SpawnConfigData>;
  upsertSpawnConfig(guildId: string, patch: Partial<SpawnConfigData>): Promise<SpawnConfigData>;
  listAutoSpawnConfigs(): Promise<SpawnConfigData[]>;
  createActiveSpawn(spawn: Omit<ActiveSpawnData, "id" | "createdAt" | "claimedBy" | "claimedAt">): Promise<ActiveSpawnData>;
  getActiveSpawn(channelId: string): Promise<ActiveSpawnData | null>;
  claimSpawnAtomic(
    spawnId: string,
    userId: string,
    coinsReward: number,
  ): Promise<TxResult<{ spawn: ActiveSpawnData; card: OwnedCardData }>>;

  // Matches
  createMatch(record: Omit<FootballMatchRecord, "id" | "createdAt" | "updatedAt">): Promise<FootballMatchRecord>;
  getMatch(matchId: string): Promise<FootballMatchRecord | null>;
  listActiveMatches(guildId?: string): Promise<FootballMatchRecord[]>;
  saveMatchState(
    matchId: string,
    patch: Partial<Pick<FootballMatchRecord, "status" | "stateJson" | "phase" | "minute" | "homeScore" | "awayScore" | "winnerUserId" | "deadlineAt" | "messageId">>,
    newEvents?: FootballMatchEventData[],
  ): Promise<FootballMatchRecord>;
  recordMatchDecision(matchId: string, decision: FootballMatchDecisionData): Promise<TxResult<FootballMatchDecisionData[]>>;
  listMatchesForUser(userId: string, limit?: number): Promise<FootballMatchRecord[]>;
  countMatchesBetween(userIdA: string, userIdB: string, mode: FootballMatchMode, since: Date): Promise<number>;
  markParticipantRewardsClaimed(matchId: string, userId: string, ratingDelta: number): Promise<boolean>;

  // Matchmaking & Seasons
  enqueueMatchmaking(entry: Omit<MatchmakingEntryData, "joinedAt">): Promise<MatchmakingEntryData>;
  dequeueMatchmaking(userId: string): Promise<void>;
  listMatchmakingQueue(mode: FootballMatchMode): Promise<MatchmakingEntryData[]>;
  getSeasonProgress(userId: string, seasonKey: string): Promise<SeasonProgressData | null>;
  upsertSeasonProgress(progress: SeasonProgressData): Promise<SeasonProgressData>;
  listSeasonLeaderboard(seasonKey: string, limit?: number): Promise<SeasonProgressData[]>;

  // Market
  createListingAtomic(sellerId: string, ownedCardId: string, priceCoins: number, feeRateBps: number, expiresAt: Date): Promise<TxResult<MarketListingData>>;
  getListing(listingId: string): Promise<MarketListingData | null>;
  listMarketListings(filter?: { templateId?: string | undefined; status?: "ACTIVE" | "SOLD" | "CANCELLED" | "EXPIRED" | undefined }): Promise<MarketListingData[]>;
  buyListingAtomic(listingId: string, buyerId: string, now?: Date): Promise<TxResult<{ listing: MarketListingData; netProceeds: number; fee: number }>>;
  cancelListingAtomic(listingId: string, actorId: string): Promise<TxResult<MarketListingData>>;
  expireListings(now?: Date): Promise<number>;

  // Direct Trades
  createTradeAtomic(
    guildId: string,
    initiatorId: string,
    targetId: string,
    expiresAt: Date,
  ): Promise<TxResult<FootballTradeData>>;
  getTrade(tradeId: string): Promise<FootballTradeData | null>;
  listTradesForUser(userId: string): Promise<FootballTradeData[]>;
  modifyTradeAtomic(
    tradeId: string,
    actorId: string,
    patch: {
      addCardId?: string | undefined;
      removeCardId?: string | undefined;
      coins?: number | undefined;
      rankTokens?: number | undefined;
    },
  ): Promise<TxResult<FootballTradeData>>;
  confirmTradeAtomic(tradeId: string, actorId: string, now?: Date): Promise<TxResult<{ trade: FootballTradeData; executed: boolean }>>;
  cancelTradeAtomic(tradeId: string, actorId: string): Promise<TxResult<FootballTradeData>>;
  expireTrades(now?: Date): Promise<number>;

  // Events, Tournaments & Admin Audit
  listEvents(): Promise<FootballEventData[]>;
  upsertEvent(event: Omit<FootballEventData, "updatedAt">): Promise<FootballEventData>;
  createTournament(t: Omit<FootballTournamentData, "id" | "createdAt" | "updatedAt">): Promise<FootballTournamentData>;
  getTournament(id: string): Promise<FootballTournamentData | null>;
  listTournaments(guildId: string): Promise<FootballTournamentData[]>;
  updateTournament(id: string, patch: Partial<FootballTournamentData>): Promise<FootballTournamentData>;
  appendAdminAudit(guildId: string, actorId: string, action: string, details: Record<string, unknown>): Promise<void>;
  listAdminAudit(guildId: string, limit?: number): Promise<AdminAuditData[]>;
  countResourceTotals(userId: string): Promise<Record<FootballResource, number>>;
}

export function statusMatchesActive(status: FootballMatchStatus): boolean {
  return status === "WAITING_OPPONENT" || status === "ACTIVE" || status === "EXTRA_TIME" || status === "PENALTIES";
}
