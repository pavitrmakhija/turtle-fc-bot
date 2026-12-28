/**
 * Transactional in-memory FootballRepository implementation.
 * Enforces identical uniqueness, atomic ownership, reservation, and deduplication
 * guarantees as PrismaFootballRepository for fast unit, race, and simulation tests.
 */

import crypto from "node:crypto";
import { ECONOMY_CONFIG } from "./balance.js";
import type { FootballRepository, TxResult } from "./repository.js";
import { statusMatchesActive } from "./repository.js";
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

const uid = () => crypto.randomUUID().replace(/-/g, "").slice(0, 16);

const WALLET_KEY: Record<FootballResource, keyof Pick<FootballWalletData, "coins" | "gems" | "stars" | "rankTokens" | "trainingXp">> = {
  COINS: "coins",
  GEMS: "gems",
  STARS: "stars",
  RANK_TOKENS: "rankTokens",
  TRAINING_XP: "trainingXp",
};

export class MemoryFootballRepository implements FootballRepository {
  private templates = new Map<string, PlayerTemplateData>();
  private clubs = new Map<string, FootballClubData>();
  private wallets = new Map<string, FootballWalletData>();
  private transactions: FootballTransactionData[] = [];
  private claims = new Map<string, FootballRewardClaimData>();
  private cards = new Map<string, OwnedCardData>();
  private discoveries = new Map<string, DexDiscoveryData>();
  private achievements = new Map<string, AchievementData>();
  private squadPresets = new Map<string, SquadPresetData>();
  private tacticPresets = new Map<string, TacticPresetData>();
  private spawnConfigs = new Map<string, SpawnConfigData>();
  private spawns = new Map<string, ActiveSpawnData>();
  private matches = new Map<string, FootballMatchRecord>();
  private queue = new Map<string, MatchmakingEntryData>();
  private seasons = new Map<string, SeasonProgressData>();
  private listings = new Map<string, MarketListingData>();
  private trades = new Map<string, FootballTradeData>();
  private events = new Map<string, FootballEventData>();
  private tournaments = new Map<string, FootballTournamentData>();
  private audits: AdminAuditData[] = [];

  async ensureTemplatesSeeded(list: readonly PlayerTemplateData[]): Promise<void> {
    for (const t of list) this.templates.set(t.id, t);
  }
  async getTemplate(id: string) { return this.templates.get(id) ?? null; }
  async listTemplates() { return Array.from(this.templates.values()); }

  async getClub(userId: string) {
    const c = this.clubs.get(userId);
    return c ? { ...c, trophies: [...c.trophies], featuredBadges: [...c.featuredBadges] } : null;
  }

  private ensureWallet(userId: string): FootballWalletData {
    let w = this.wallets.get(userId);
    if (!w) {
      w = { userId, coins: 0, gems: 0, stars: 0, rankTokens: 0, trainingXp: 0, updatedAt: new Date() };
      this.wallets.set(userId, w);
    }
    return w;
  }

  private applyDeltaSync(userId: string, delta: ResourceBundle, reason: string, refId?: string | null): TxResult<FootballWalletData> {
    const w = this.ensureWallet(userId);
    for (const [res, amt] of Object.entries(delta) as Array<[FootballResource, number | undefined]>) {
      if (!amt) continue;
      if (w[WALLET_KEY[res]] + amt < 0) return { ok: false, error: `Insufficient ${res}` };
    }
    const now = new Date();
    for (const [res, amt] of Object.entries(delta) as Array<[FootballResource, number | undefined]>) {
      if (!amt) continue;
      const key = WALLET_KEY[res];
      w[key] += amt;
      this.transactions.push({ id: uid(), userId, resource: res, amount: amt, balanceAfter: w[key], reason, refId: refId ?? null, createdAt: now });
    }
    w.updatedAt = now;
    return { ok: true, data: { ...w } };
  }

  private recordDiscoverySync(userId: string, templateId: string, source: string) {
    const k = `${userId}:${templateId}`;
    if (!this.discoveries.has(k)) {
      this.discoveries.set(k, { id: uid(), userId, templateId, source, firstDiscoveredAt: new Date() });
    }
  }

  private createCardSync(ownerId: string, templateId: string, acquiredVia: string, tradeEligible = true): OwnedCardData {
    const card: OwnedCardData = {
      id: uid(), ownerId, templateId, rank: 0, trainingLevel: 0,
      trainedPac: 0, trainedSho: 0, trainedPas: 0, trainedDri: 0, trainedDef: 0, trainedPhy: 0, trainedGk: 0,
      breakthroughPity: 0, tradeEligible, reservedReason: null, acquiredVia, isFavorite: false, acquiredAt: new Date(),
    };
    this.cards.set(card.id, card);
    this.recordDiscoverySync(ownerId, templateId, acquiredVia);
    return card;
  }

  async createClubAtomic(
    club: FootballClubData,
    starterWallet: ResourceBundle,
    starterTemplates: Array<{ templateId: string; acquiredVia: string }>,
    preset: Omit<SquadPresetData, "id" | "updatedAt">,
  ) {
    if (this.clubs.has(club.userId)) return { ok: false, error: "Club already exists" };
    this.clubs.set(club.userId, { ...club });
    const wRes = this.applyDeltaSync(club.userId, starterWallet, "STARTER_GRANT");
    if (!wRes.ok) return { ok: false, error: wRes.error };
    const cards = starterTemplates.map((st) => this.createCardSync(club.userId, st.templateId, st.acquiredVia));
    const slots = preset.slots.map((s, idx) => ({ ...s, ownedCardId: cards[idx]?.id ?? s.ownedCardId }));
    this.squadPresets.set(`${club.userId}:${preset.slotNumber}`, { ...preset, id: uid(), slots, updatedAt: new Date() });
    return { ok: true, data: { club: { ...club }, wallet: wRes.data!, cards: cards.map((c) => ({ ...c })) } };
  }

  async updateClub(userId: string, patch: Partial<FootballClubData>) {
    const cur = this.clubs.get(userId);
    if (!cur) throw new Error(`Club not found: ${userId}`);
    const next = { ...cur, ...patch, updatedAt: new Date() };
    this.clubs.set(userId, next);
    return { ...next };
  }

  async listClubs(orderBy: "mmr" | "seasonStars" | "tournamentWins" | "level", limit = 20) {
    return Array.from(this.clubs.values()).sort((a, b) => b[orderBy] - a[orderBy]).slice(0, limit).map((c) => ({ ...c }));
  }

  async getWallet(userId: string) { return { ...this.ensureWallet(userId) }; }
  async applyWalletDelta(userId: string, delta: ResourceBundle, reason: string, refId?: string | null) {
    return this.applyDeltaSync(userId, delta, reason, refId);
  }
  async listTransactions(userId: string, limit = 25) {
    return this.transactions.filter((t) => t.userId === userId).slice(-limit).reverse();
  }

  async claimRewardOnce(userId: string, claimKey: string, periodKey: string, rewards: ResourceBundle, reason: string) {
    const k = `${userId}:${claimKey}:${periodKey}`;
    if (this.claims.has(k)) return { ok: false, error: "Reward already claimed" };
    const claim: FootballRewardClaimData = { id: uid(), userId, claimKey, periodKey, rewardsJson: rewards, claimedAt: new Date() };
    this.claims.set(k, claim);
    const wRes = this.applyDeltaSync(userId, rewards, reason, claim.id);
    if (!wRes.ok) { this.claims.delete(k); return { ok: false, error: wRes.error }; }
    return { ok: true, data: { claim, wallet: wRes.data! } };
  }
  async hasRewardClaim(userId: string, claimKey: string, periodKey: string) {
    return this.claims.has(`${userId}:${claimKey}:${periodKey}`);
  }

  async listOwnedCards(userId: string) {
    return Array.from(this.cards.values()).filter((c) => c.ownerId === userId).map((c) => ({ ...c }));
  }
  async getOwnedCard(cardId: string) {
    const c = this.cards.get(cardId);
    return c ? { ...c } : null;
  }
  async grantCard(ownerId: string, templateId: string, acquiredVia: string, tradeEligible = true) {
    return { ...this.createCardSync(ownerId, templateId, acquiredVia, tradeEligible) };
  }
  async grantCardsAtomic(ownerId: string, items: Array<{ templateId: string; acquiredVia: string }>) {
    return items.map((i) => ({ ...this.createCardSync(ownerId, i.templateId, i.acquiredVia) }));
  }
  async updateOwnedCard(cardId: string, patch: Partial<OwnedCardData>) {
    const cur = this.cards.get(cardId);
    if (!cur) throw new Error(`Card not found: ${cardId}`);
    const next = { ...cur, ...patch };
    this.cards.set(cardId, next);
    return { ...next };
  }
  async deleteOwnedCard(cardId: string) {
    this.cards.delete(cardId);
    for (const p of this.squadPresets.values()) p.slots = p.slots.filter((s) => s.ownedCardId !== cardId);
  }
  async transferCardOwner(cardId: string, expectedOwnerId: string, newOwnerId: string, source: string) {
    const c = this.cards.get(cardId);
    if (!c || c.ownerId !== expectedOwnerId) return { ok: false, error: "Card ownership mismatch" };
    if (c.reservedReason) return { ok: false, error: `Card reserved (${c.reservedReason})` };
    c.ownerId = newOwnerId;
    c.acquiredVia = source;
    c.isFavorite = false;
    this.removeCardFromAllSquads(cardId);
    this.recordDiscoverySync(newOwnerId, c.templateId, source);
    return { ok: true, data: { ...c } };
  }
  private removeCardFromAllSquads(cardId: string) {
    for (const p of this.squadPresets.values()) {
      p.slots = p.slots.filter((s) => s.ownedCardId !== cardId);
      if (p.captainCardId === cardId) p.captainCardId = null;
      if (p.penaltyCardId === cardId) p.penaltyCardId = null;
      if (p.freeKickCardId === cardId) p.freeKickCardId = null;
      if (p.cornerCardId === cardId) p.cornerCardId = null;
    }
  }

  async listDiscoveries(userId: string) {
    return Array.from(this.discoveries.values()).filter((d) => d.userId === userId);
  }
  async recordDiscovery(userId: string, templateId: string, source: string) {
    this.recordDiscoverySync(userId, templateId, source);
  }
  async listAchievements(userId: string) {
    return Array.from(this.achievements.values()).filter((a) => a.userId === userId);
  }
  async unlockAchievement(userId: string, key: string) {
    const k = `${userId}:${key}`;
    if (this.achievements.has(k)) return false;
    this.achievements.set(k, { userId, key, unlockedAt: new Date() });
    return true;
  }

  async listSquadPresets(userId: string) {
    return Array.from(this.squadPresets.values()).filter((p) => p.userId === userId).sort((a, b) => a.slotNumber - b.slotNumber).map((p) => ({ ...p, slots: p.slots.map((s) => ({ ...s })) }));
  }
  async saveSquadPreset(preset: Omit<SquadPresetData, "id" | "updatedAt">) {
    const k = `${preset.userId}:${preset.slotNumber}`;
    const existing = this.squadPresets.get(k);
    if (preset.isActive) {
      for (const p of this.squadPresets.values()) if (p.userId === preset.userId) p.isActive = false;
    }
    const next: SquadPresetData = { ...preset, id: existing?.id ?? uid(), slots: preset.slots.map((s) => ({ ...s })), updatedAt: new Date() };
    this.squadPresets.set(k, next);
    return { ...next, slots: next.slots.map((s) => ({ ...s })) };
  }
  async listTacticPresets(userId: string) {
    return Array.from(this.tacticPresets.values()).filter((t) => t.userId === userId);
  }
  async saveTacticPreset(preset: Omit<TacticPresetData, "id" | "updatedAt">) {
    const k = `${preset.userId}:${preset.name}`;
    const next: TacticPresetData = { ...preset, id: this.tacticPresets.get(k)?.id ?? uid(), updatedAt: new Date() };
    this.tacticPresets.set(k, next);
    return { ...next };
  }

  async getSpawnConfig(guildId: string) {
    let cfg = this.spawnConfigs.get(guildId);
    if (!cfg) {
      cfg = {
        guildId, enabled: true, channelIds: [],
        messagesPerSpawn: ECONOMY_CONFIG.spawnDefaultMessages,
        cooldownSec: ECONOMY_CONFIG.spawnDefaultCooldownSec,
        spawnTtlSec: ECONOMY_CONFIG.spawnDefaultTtlSec,
        autoSpawnChannelId: null, autoSpawnIntervalMin: 15, autoSpawnEnabled: false, lastAutoSpawnAt: null,
        activeEventKey: null, pausedFeatures: [], updatedBy: null, updatedAt: new Date(),
      };
      this.spawnConfigs.set(guildId, cfg);
    }
    return { ...cfg, channelIds: [...cfg.channelIds], pausedFeatures: [...cfg.pausedFeatures] };
  }
  async upsertSpawnConfig(guildId: string, patch: Partial<SpawnConfigData>) {
    const cur = await this.getSpawnConfig(guildId);
    const next = { ...cur, ...patch, guildId, updatedAt: new Date() };
    this.spawnConfigs.set(guildId, next);
    return { ...next };
  }
  async listAutoSpawnConfigs() {
    return Array.from(this.spawnConfigs.values())
      .filter((c) => c.autoSpawnEnabled && Boolean(c.autoSpawnChannelId))
      .map((c) => ({ ...c, channelIds: [...c.channelIds], pausedFeatures: [...c.pausedFeatures] }));
  }
  async createActiveSpawn(spawn: Omit<ActiveSpawnData, "id" | "createdAt" | "claimedBy" | "claimedAt">) {
    const rec: ActiveSpawnData = { ...spawn, id: uid(), claimedBy: null, claimedAt: null, createdAt: new Date() };
    this.spawns.set(rec.id, rec);
    return { ...rec };
  }
  async getActiveSpawn(channelId: string) {
    const now = Date.now();
    const found = Array.from(this.spawns.values())
      .filter((s) => s.channelId === channelId && !s.claimedBy && s.expiresAt.getTime() > now)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0];
    return found ? { ...found } : null;
  }
  async claimSpawnAtomic(spawnId: string, userId: string, coinsReward: number) {
    const s = this.spawns.get(spawnId);
    if (!s) return { ok: false, error: "Spawn not found" };
    if (s.claimedBy) return { ok: false, error: "Already claimed" };
    if (s.expiresAt.getTime() <= Date.now()) return { ok: false, error: "Spawn expired" };
    s.claimedBy = userId;
    s.claimedAt = new Date();
    const card = this.createCardSync(userId, s.templateId, "SPAWN");
    this.applyDeltaSync(userId, { COINS: coinsReward }, "SPAWN_CLAIM", spawnId);
    return { ok: true, data: { spawn: { ...s }, card: { ...card } } };
  }

  async createMatch(record: Omit<FootballMatchRecord, "id" | "createdAt" | "updatedAt">) {
    const now = new Date();
    const m: FootballMatchRecord = {
      ...record, id: uid(), participants: [...record.participants],
      events: [...record.events], decisions: [...record.decisions],
      createdAt: now, updatedAt: now,
    };
    this.matches.set(m.id, m);
    return structuredClone(m);
  }
  async getMatch(matchId: string) {
    const m = this.matches.get(matchId);
    return m ? structuredClone(m) : null;
  }
  async listActiveMatches(guildId?: string) {
    return Array.from(this.matches.values())
      .filter((m) => statusMatchesActive(m.status) && (!guildId || m.guildId === guildId))
      .map((m) => structuredClone(m));
  }
  async saveMatchState(matchId: string, patch: Partial<FootballMatchRecord>, newEvents?: FootballMatchEventData[]) {
    const m = this.matches.get(matchId);
    if (!m) throw new Error(`Match not found: ${matchId}`);
    Object.assign(m, patch, { updatedAt: new Date() });
    if (newEvents) for (const ev of newEvents) if (!m.events.some((x) => x.seq === ev.seq)) m.events.push(ev);
    return structuredClone(m);
  }
  async recordMatchDecision(matchId: string, decision: FootballMatchDecisionData) {
    const m = this.matches.get(matchId);
    if (!m) return { ok: false, error: "Match not found" };
    if (m.decisions.some((d) => d.phase === decision.phase && d.side === decision.side)) {
      return { ok: false, error: "Decision already locked for this phase" };
    }
    m.decisions.push({ ...decision });
    m.updatedAt = new Date();
    return { ok: true, data: m.decisions.filter((d) => d.phase === decision.phase).map((d) => ({ ...d })) };
  }
  async listMatchesForUser(userId: string, limit = 10) {
    return Array.from(this.matches.values())
      .filter((m) => m.homeUserId === userId || m.awayUserId === userId)
      .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime())
      .slice(0, limit).map((m) => structuredClone(m));
  }
  async countMatchesBetween(a: string, b: string, mode: FootballMatchMode, since: Date) {
    return Array.from(this.matches.values()).filter((m) =>
      m.mode === mode && m.status === "FINISHED" && m.createdAt >= since &&
      ((m.homeUserId === a && m.awayUserId === b) || (m.homeUserId === b && m.awayUserId === a)),
    ).length;
  }
  async markParticipantRewardsClaimed(matchId: string, userId: string, ratingDelta: number) {
    const m = this.matches.get(matchId);
    const p = m?.participants.find((x) => x.userId === userId);
    if (!p || p.rewardsClaimed) return false;
    p.rewardsClaimed = true;
    p.ratingDelta = ratingDelta;
    return true;
  }

  async enqueueMatchmaking(entry: Omit<MatchmakingEntryData, "joinedAt">) {
    const e: MatchmakingEntryData = { ...entry, joinedAt: new Date() };
    this.queue.set(entry.userId, e);
    return { ...e };
  }
  async dequeueMatchmaking(userId: string) { this.queue.delete(userId); }
  async listMatchmakingQueue(mode: FootballMatchMode) {
    return Array.from(this.queue.values()).filter((q) => q.mode === mode).sort((a, b) => a.joinedAt.getTime() - b.joinedAt.getTime());
  }
  async getSeasonProgress(userId: string, seasonKey: string) {
    const s = this.seasons.get(`${userId}:${seasonKey}`);
    return s ? { ...s } : null;
  }
  async upsertSeasonProgress(progress: SeasonProgressData) {
    this.seasons.set(`${progress.userId}:${progress.seasonKey}`, { ...progress });
    return { ...progress };
  }
  async listSeasonLeaderboard(seasonKey: string, limit = 20) {
    return Array.from(this.seasons.values()).filter((s) => s.seasonKey === seasonKey).sort((a, b) => b.stars - a.stars || b.mmr - a.mmr).slice(0, limit);
  }

  async createListingAtomic(sellerId: string, ownedCardId: string, priceCoins: number, feeRateBps: number, expiresAt: Date) {
    const card = this.cards.get(ownedCardId);
    if (!card || card.ownerId !== sellerId) return { ok: false, error: "You do not own this card" };
    if (!card.tradeEligible) return { ok: false, error: "This card cannot be listed" };
    if (card.reservedReason) return { ok: false, error: `Card is already reserved (${card.reservedReason})` };
    card.reservedReason = "LISTED";
    this.removeCardFromAllSquads(ownedCardId);
    const listing: MarketListingData = {
      id: uid(), sellerId, ownedCardId, templateId: card.templateId, priceCoins, feeRateBps,
      status: "ACTIVE", buyerId: null, expiresAt, soldAt: null, createdAt: new Date(),
    };
    this.listings.set(listing.id, listing);
    return { ok: true, data: { ...listing } };
  }
  async getListing(listingId: string) {
    const l = this.listings.get(listingId);
    return l ? { ...l } : null;
  }
  async listMarketListings(filter?: { templateId?: string; status?: "ACTIVE" | "SOLD" | "CANCELLED" | "EXPIRED" }) {
    return Array.from(this.listings.values())
      .filter((l) => (!filter?.templateId || l.templateId === filter.templateId) && (!filter?.status || l.status === filter.status))
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime()).map((l) => ({ ...l }));
  }
  async buyListingAtomic(listingId: string, buyerId: string, now = new Date()) {
    const l = this.listings.get(listingId);
    if (!l || l.status !== "ACTIVE") return { ok: false, error: "Listing is no longer available" };
    if (l.expiresAt <= now) { this.releaseListing(l, "EXPIRED"); return { ok: false, error: "Listing has expired" }; }
    if (l.sellerId === buyerId) return { ok: false, error: "You cannot buy your own listing" };
    const card = this.cards.get(l.ownedCardId);
    if (!card || card.ownerId !== l.sellerId) return { ok: false, error: "Seller no longer owns this card" };
    const debit = this.applyDeltaSync(buyerId, { COINS: -l.priceCoins }, "MARKET_BUY", l.id);
    if (!debit.ok) return { ok: false, error: debit.error };
    const fee = Math.round((l.priceCoins * l.feeRateBps) / 10000);
    const netProceeds = l.priceCoins - fee;
    this.applyDeltaSync(l.sellerId, { COINS: netProceeds }, "MARKET_SELL", l.id);
    card.ownerId = buyerId;
    card.reservedReason = null;
    card.acquiredVia = "MARKET";
    card.isFavorite = false;
    this.recordDiscoverySync(buyerId, card.templateId, "MARKET");
    l.status = "SOLD";
    l.buyerId = buyerId;
    l.soldAt = now;
    return { ok: true, data: { listing: { ...l }, netProceeds, fee } };
  }
  private releaseListing(l: MarketListingData, status: "CANCELLED" | "EXPIRED") {
    l.status = status;
    const card = this.cards.get(l.ownedCardId);
    if (card && card.reservedReason === "LISTED") card.reservedReason = null;
  }
  async cancelListingAtomic(listingId: string, actorId: string) {
    const l = this.listings.get(listingId);
    if (!l || l.status !== "ACTIVE") return { ok: false, error: "Listing not active" };
    if (l.sellerId !== actorId) return { ok: false, error: "Only the seller can cancel this listing" };
    this.releaseListing(l, "CANCELLED");
    return { ok: true, data: { ...l } };
  }
  async expireListings(now = new Date()) {
    let n = 0;
    for (const l of this.listings.values()) if (l.status === "ACTIVE" && l.expiresAt <= now) { this.releaseListing(l, "EXPIRED"); n++; }
    return n;
  }

  async createTradeAtomic(guildId: string, initiatorId: string, targetId: string, expiresAt: Date) {
    if (initiatorId === targetId) return { ok: false, error: "Cannot trade with yourself" };
    const now = new Date();
    const t: FootballTradeData = {
      id: uid(), guildId, initiatorId, targetId, status: "PENDING",
      initiatorCoins: 0, targetCoins: 0, initiatorTokens: 0, targetTokens: 0,
      initiatorConfirmed: false, targetConfirmed: false, version: 1, offers: [],
      expiresAt, createdAt: now, updatedAt: now,
    };
    this.trades.set(t.id, t);
    return { ok: true, data: structuredClone(t) };
  }
  async getTrade(tradeId: string) {
    const t = this.trades.get(tradeId);
    return t ? structuredClone(t) : null;
  }
  async listTradesForUser(userId: string) {
    return Array.from(this.trades.values()).filter((t) => t.initiatorId === userId || t.targetId === userId).map((t) => structuredClone(t));
  }
  async modifyTradeAtomic(tradeId: string, actorId: string, patch: { addCardId?: string; removeCardId?: string; coins?: number; rankTokens?: number }) {
    const t = this.trades.get(tradeId);
    if (!t || t.status !== "PENDING") return { ok: false, error: "Trade is not open" };
    if (actorId !== t.initiatorId && actorId !== t.targetId) return { ok: false, error: "Not a participant" };
    const side: "INITIATOR" | "TARGET" = actorId === t.initiatorId ? "INITIATOR" : "TARGET";
    if (patch.addCardId) {
      const card = this.cards.get(patch.addCardId);
      if (!card || card.ownerId !== actorId) return { ok: false, error: "Card not owned by you" };
      if (!card.tradeEligible) return { ok: false, error: "Card is not tradeable" };
      if (card.reservedReason) return { ok: false, error: `Card is reserved (${card.reservedReason})` };
      card.reservedReason = "TRADE";
      this.removeCardFromAllSquads(card.id);
      t.offers.push({ side, ownerId: actorId, ownedCardId: card.id });
    }
    if (patch.removeCardId) {
      const idx = t.offers.findIndex((o) => o.ownedCardId === patch.removeCardId && o.ownerId === actorId);
      if (idx === -1) return { ok: false, error: "Card is not in your offer" };
      t.offers.splice(idx, 1);
      const card = this.cards.get(patch.removeCardId);
      if (card && card.reservedReason === "TRADE") card.reservedReason = null;
    }
    if (patch.coins !== undefined) {
      if (patch.coins < 0) return { ok: false, error: "Coins must be non-negative" };
      if (side === "INITIATOR") t.initiatorCoins = patch.coins; else t.targetCoins = patch.coins;
    }
    if (patch.rankTokens !== undefined) {
      if (patch.rankTokens < 0) return { ok: false, error: "Rank tokens must be non-negative" };
      if (side === "INITIATOR") t.initiatorTokens = patch.rankTokens; else t.targetTokens = patch.rankTokens;
    }
    // Any modification strictly resets BOTH confirmations.
    t.initiatorConfirmed = false;
    t.targetConfirmed = false;
    t.version += 1;
    t.updatedAt = new Date();
    return { ok: true, data: structuredClone(t) };
  }
  async confirmTradeAtomic(tradeId: string, actorId: string, now = new Date()) {
    const t = this.trades.get(tradeId);
    if (!t || t.status !== "PENDING") return { ok: false, error: "Trade is not open" };
    if (t.expiresAt <= now) { this.releaseTrade(t, "EXPIRED"); return { ok: false, error: "Trade expired" }; }
    if (actorId === t.initiatorId) t.initiatorConfirmed = true;
    else if (actorId === t.targetId) t.targetConfirmed = true;
    else return { ok: false, error: "Not a participant" };
    if (!t.initiatorConfirmed || !t.targetConfirmed) return { ok: true, data: { trade: structuredClone(t), executed: false } };

    // Revalidate balances & card ownership atomically before moving anything.
    const wInit = this.ensureWallet(t.initiatorId);
    const wTarg = this.ensureWallet(t.targetId);
    if (wInit.coins < t.initiatorCoins || wInit.rankTokens < t.initiatorTokens) return { ok: false, error: "Initiator lacks promised resources" };
    if (wTarg.coins < t.targetCoins || wTarg.rankTokens < t.targetTokens) return { ok: false, error: "Target lacks promised resources" };
    for (const o of t.offers) {
      const c = this.cards.get(o.ownedCardId);
      if (!c || c.ownerId !== o.ownerId) return { ok: false, error: "Offered card ownership changed" };
    }
    if (t.initiatorCoins || t.initiatorTokens) {
      this.applyDeltaSync(t.initiatorId, { COINS: -t.initiatorCoins, RANK_TOKENS: -t.initiatorTokens }, "TRADE_OUT", t.id);
      this.applyDeltaSync(t.targetId, { COINS: t.initiatorCoins, RANK_TOKENS: t.initiatorTokens }, "TRADE_IN", t.id);
    }
    if (t.targetCoins || t.targetTokens) {
      this.applyDeltaSync(t.targetId, { COINS: -t.targetCoins, RANK_TOKENS: -t.targetTokens }, "TRADE_OUT", t.id);
      this.applyDeltaSync(t.initiatorId, { COINS: t.targetCoins, RANK_TOKENS: t.targetTokens }, "TRADE_IN", t.id);
    }
    for (const o of t.offers) {
      const c = this.cards.get(o.ownedCardId)!;
      c.ownerId = o.side === "INITIATOR" ? t.targetId : t.initiatorId;
      c.reservedReason = null;
      c.acquiredVia = "TRADE";
      c.isFavorite = false;
      this.recordDiscoverySync(c.ownerId, c.templateId, "TRADE");
    }
    t.status = "COMPLETED";
    t.updatedAt = now;
    return { ok: true, data: { trade: structuredClone(t), executed: true } };
  }
  private releaseTrade(t: FootballTradeData, status: "CANCELLED" | "EXPIRED") {
    t.status = status;
    for (const o of t.offers) {
      const c = this.cards.get(o.ownedCardId);
      if (c && c.reservedReason === "TRADE") c.reservedReason = null;
    }
  }
  async cancelTradeAtomic(tradeId: string, actorId: string) {
    const t = this.trades.get(tradeId);
    if (!t || t.status !== "PENDING") return { ok: false, error: "Trade not open" };
    if (actorId !== t.initiatorId && actorId !== t.targetId) return { ok: false, error: "Not a participant" };
    this.releaseTrade(t, "CANCELLED");
    return { ok: true, data: structuredClone(t) };
  }
  async expireTrades(now = new Date()) {
    let n = 0;
    for (const t of this.trades.values()) if (t.status === "PENDING" && t.expiresAt <= now) { this.releaseTrade(t, "EXPIRED"); n++; }
    return n;
  }

  async listEvents() { return Array.from(this.events.values()); }
  async upsertEvent(event: Omit<FootballEventData, "updatedAt">) {
    const next = { ...event, updatedAt: new Date() };
    this.events.set(event.key, next);
    return { ...next };
  }
  async createTournament(t: Omit<FootballTournamentData, "id" | "createdAt" | "updatedAt">) {
    const now = new Date();
    const rec: FootballTournamentData = { ...t, id: uid(), entries: t.entries.map((e) => ({ ...e })), createdAt: now, updatedAt: now };
    this.tournaments.set(rec.id, rec);
    return structuredClone(rec);
  }
  async getTournament(id: string) {
    const t = this.tournaments.get(id);
    return t ? structuredClone(t) : null;
  }
  async listTournaments(guildId: string) {
    return Array.from(this.tournaments.values()).filter((t) => t.guildId === guildId).map((t) => structuredClone(t));
  }
  async updateTournament(id: string, patch: Partial<FootballTournamentData>) {
    const cur = this.tournaments.get(id);
    if (!cur) throw new Error(`Tournament not found: ${id}`);
    const next = { ...cur, ...patch, updatedAt: new Date() };
    this.tournaments.set(id, next);
    return structuredClone(next);
  }
  async appendAdminAudit(guildId: string, actorId: string, action: string, details: Record<string, unknown>) {
    this.audits.push({ id: uid(), guildId, actorId, action, detailsJson: details, createdAt: new Date() });
  }
  async listAdminAudit(guildId: string, limit = 25) {
    return this.audits.filter((a) => a.guildId === guildId).slice(-limit).reverse();
  }
  async countResourceTotals(userId: string) {
    const w = this.ensureWallet(userId);
    return { COINS: w.coins, GEMS: w.gems, STARS: w.stars, RANK_TOKENS: w.rankTokens, TRAINING_XP: w.trainingXp };
  }
}
