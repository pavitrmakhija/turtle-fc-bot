/**
 * Core domain types for Football Club Universe (/football).
 * Pure TypeScript definitions shared by engine, repositories, tests, and Discord handlers.
 */

export type FootballRarity =
  | "COMMON"
  | "RARE"
  | "ELITE"
  | "CHAMPION"
  | "WORLD_CLASS"
  | "LEGENDARY";

export type SeasonCardCategory =
  | "SILVER"
  | "GOLD"
  | "ICON"
  | "TOTY"
  | "HONORABLE_MENTION"
  | "UTOTY"
  | "STANDARD";

export type FootballCardVersion =
  | "BASE"
  | "RISING_STAR"
  | "CLUB_HERO"
  | "INTERNATIONAL"
  | "TOTW"
  | "SEASON_CHAMPION"
  | "PLAYMAKER"
  | "SPEEDSTER"
  | "DEFENSIVE_WALL"
  | "GOLDEN_BOOT"
  | "ICON"
  | "LEGENDARY"
  | "EVENT_EXCLUSIVE";

export type FootballResource =
  | "COINS"
  | "GEMS"
  | "STARS"
  | "RANK_TOKENS"
  | "TRAINING_XP";

export type FootballDivision =
  | "ROOKIE"
  | "ACADEMY"
  | "SEMI_PRO"
  | "PROFESSIONAL"
  | "ELITE"
  | "MASTER"
  | "CHAMPION"
  | "LEGEND";

export type FootballMatchMode =
  | "CPU"
  | "FRIENDLY"
  | "RANKED"
  | "CHALLENGE"
  | "TOURNAMENT"
  | "CIRCUIT"
  | "EVENT";

export type FootballMatchStatus =
  | "WAITING_OPPONENT"
  | "ACTIVE"
  | "EXTRA_TIME"
  | "PENALTIES"
  | "FINISHED"
  | "ABANDONED"
  | "EXPIRED";

export type FootballListingStatus = "ACTIVE" | "SOLD" | "CANCELLED" | "EXPIRED";
export type FootballTradeStatus = "PENDING" | "COMPLETED" | "CANCELLED" | "EXPIRED";
export type FootballTournamentFormat = "SINGLE_ELIM" | "DOUBLE_ELIM" | "ROUND_ROBIN" | "GROUP_KNOCKOUT";
export type FootballTournamentStatus = "OPEN" | "IN_PROGRESS" | "COMPLETED" | "CANCELLED";

export type TeamMentality = "DEFENSIVE" | "BALANCED" | "ATTACKING";
export type BuildUpStyle = "SHORT_PASSING" | "DIRECT_PASSING" | "COUNTERATTACK" | "POSSESSION";
export type DefensiveApproach = "LOW_BLOCK" | "MID_BLOCK" | "HIGH_PRESS";
export type AttackingWidth = "NARROW" | "BALANCED" | "WIDE";
export type DefensiveLine = "DEEP" | "BALANCED" | "HIGH";

export type RoleGroup = "GK" | "DEF" | "MID" | "FWD";
export type SpawnKind = "STANDARD" | "RARE" | "MYSTERY" | "EVENT" | "LEGEND" | "CLUB" | "COMMUNITY";
export type TrainingFocus = "PACE" | "SHOOTING" | "PASSING" | "DRIBBLING" | "DEFENDING" | "PHYSICAL" | "GOALKEEPING";

export interface TacticsConfig {
  mentality: TeamMentality;
  buildUp: BuildUpStyle;
  defensiveApproach: DefensiveApproach;
  width: AttackingWidth;
  defensiveLine: DefensiveLine;
}

export interface PlayerTemplateData {
  id: string;
  playerId: string | null;
  basePlayerId: number | null;
  slug: string;
  name: string;
  aliases: string[];
  nationality: string;
  club: string;
  league: string;
  primaryPos: string;
  secondaryPositions: string[];
  baseOvr: number;
  rarity: FootballRarity;
  cardVersion: FootballCardVersion;
  category: SeasonCardCategory;
  season: string;
  pac: number | null;
  sho: number | null;
  pas: number | null;
  dri: number | null;
  def: number | null;
  phy: number | null;
  gkReflexes: number | null;
  gkPositioning: number | null;
  gkHandling: number | null;
  gkDiving: number | null;
  gkDistribution: number | null;
  weakFoot: number;
  skillRating: number;
  preferredFoot: "Right" | "Left" | "Both";
  workRateAtt: "Low" | "Medium" | "High";
  workRateDef: "Low" | "Medium" | "High";
  playstyles: string[];
  obtainHint: string;
  tradeEligible: boolean;
  isBeginnerPool: boolean;
  cardImageUrl: string | null;
}

export interface OwnedCardData {
  id: string;
  ownerId: string;
  templateId: string;
  rank: number;
  trainingLevel: number;
  trainedPac: number;
  trainedSho: number;
  trainedPas: number;
  trainedDri: number;
  trainedDef: number;
  trainedPhy: number;
  trainedGk: number;
  breakthroughPity: number;
  tradeEligible: boolean;
  reservedReason: string | null;
  acquiredVia: string;
  isFavorite: boolean;
  acquiredAt: Date;
}

export interface OwnedCardView extends OwnedCardData {
  template: PlayerTemplateData;
  effectiveOvr: number;
  effectiveStats: EffectiveStats;
}

export interface EffectiveStats {
  pac: number | null;
  sho: number | null;
  pas: number | null;
  dri: number | null;
  def: number | null;
  phy: number | null;
  gkReflexes: number | null;
  gkPositioning: number | null;
  gkHandling: number | null;
  gkDiving: number | null;
  gkDistribution: number | null;
}

export interface FootballWalletData {
  userId: string;
  coins: number;
  gems: number;
  stars: number;
  rankTokens: number;
  trainingXp: number;
  updatedAt: Date;
}

export interface FootballTransactionData {
  id: string;
  userId: string;
  resource: FootballResource;
  amount: number;
  balanceAfter: number;
  reason: string;
  refId: string | null;
  createdAt: Date;
}

export interface FootballRewardClaimData {
  id: string;
  userId: string;
  claimKey: string;
  periodKey: string;
  rewardsJson: Partial<Record<FootballResource, number>>;
  claimedAt: Date;
}

export interface FootballClubData {
  userId: string;
  name: string;
  badge: string;
  abbreviation: string;
  level: number;
  xp: number;
  division: FootballDivision;
  highestDivision: FootballDivision;
  mmr: number;
  seasonStars: number;
  matchesPlayed: number;
  wins: number;
  draws: number;
  losses: number;
  goalsFor: number;
  goalsAgainst: number;
  cleanSheets: number;
  currentStreak: number;
  bestStreak: number;
  tournamentWins: number;
  playersTrained: number;
  successfulTrades: number;
  circuitWins: number;
  circuitGoals: number;
  circuitAttempts: number;
  activePresetSlot: number;
  trophies: string[];
  featuredBadges: string[];
  createdAt: Date;
  updatedAt: Date;
}

export interface DexDiscoveryData {
  id: string;
  userId: string;
  templateId: string;
  source: string;
  firstDiscoveredAt: Date;
}

export interface SquadSlotData {
  slotIndex: number;
  slotLabel: string;
  roleGroup: RoleGroup;
  ownedCardId: string;
}

export interface SquadPresetData extends TacticsConfig {
  id: string;
  userId: string;
  slotNumber: number;
  name: string;
  formation: string;
  captainCardId: string | null;
  penaltyCardId: string | null;
  freeKickCardId: string | null;
  cornerCardId: string | null;
  isActive: boolean;
  slots: SquadSlotData[];
  updatedAt: Date;
}

export interface TacticPresetData extends TacticsConfig {
  id: string;
  userId: string;
  name: string;
  updatedAt: Date;
}

export interface SpawnConfigData {
  guildId: string;
  enabled: boolean;
  channelIds: string[];
  messagesPerSpawn: number;
  cooldownSec: number;
  spawnTtlSec: number;
  autoSpawnChannelId: string | null;
  autoSpawnIntervalMin: number;
  autoSpawnEnabled: boolean;
  lastAutoSpawnAt: Date | null;
  activeEventKey: string | null;
  pausedFeatures: string[];
  updatedBy: string | null;
  updatedAt: Date;
}

export interface ActiveSpawnData {
  id: string;
  guildId: string;
  channelId: string;
  messageId: string | null;
  templateId: string;
  spawnKind: SpawnKind;
  hintLevel: number;
  expiresAt: Date;
  claimedBy: string | null;
  claimedAt: Date | null;
  createdAt: Date;
}

export interface MarketListingData {
  id: string;
  sellerId: string;
  ownedCardId: string;
  templateId: string;
  priceCoins: number;
  feeRateBps: number;
  status: FootballListingStatus;
  buyerId: string | null;
  expiresAt: Date;
  soldAt: Date | null;
  createdAt: Date;
}

export interface TradeOfferData {
  side: "INITIATOR" | "TARGET";
  ownerId: string;
  ownedCardId: string;
}

export interface FootballTradeData {
  id: string;
  guildId: string;
  initiatorId: string;
  targetId: string;
  status: FootballTradeStatus;
  initiatorCoins: number;
  targetCoins: number;
  initiatorTokens: number;
  targetTokens: number;
  initiatorConfirmed: boolean;
  targetConfirmed: boolean;
  version: number;
  offers: TradeOfferData[];
  expiresAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

export interface FootballMatchEventData {
  seq: number;
  minute: number;
  phase: number;
  kind: string;
  actorName: string;
  description: string;
  dataJson: Record<string, unknown>;
}

export interface FootballMatchDecisionData {
  phase: number;
  side: "HOME" | "AWAY";
  userId: string | null;
  action: string;
  isDefault: boolean;
  isManagerDilemma: boolean;
  submittedAt: Date;
}

export interface FootballMatchParticipantData {
  userId: string;
  side: "HOME" | "AWAY";
  isCpu: boolean;
  teamName: string;
  squadOvr: number;
  chemistry: number;
  ratingDelta: number;
  rewardsClaimed: boolean;
}

export interface FootballMatchRecord {
  id: string;
  guildId: string;
  channelId: string | null;
  messageId: string | null;
  mode: FootballMatchMode;
  status: FootballMatchStatus;
  seed: number;
  homeUserId: string;
  awayUserId: string | null;
  awayCpuKey: string | null;
  tournamentMatchId: string | null;
  stateJson: unknown;
  phase: number;
  minute: number;
  homeScore: number;
  awayScore: number;
  winnerUserId: string | null;
  deadlineAt: Date | null;
  participants: FootballMatchParticipantData[];
  events: FootballMatchEventData[];
  decisions: FootballMatchDecisionData[];
  createdAt: Date;
  updatedAt: Date;
}

export interface MatchmakingEntryData {
  userId: string;
  guildId: string;
  mmr: number;
  squadOvr: number;
  mode: FootballMatchMode;
  joinedAt: Date;
}

export interface SeasonProgressData {
  userId: string;
  seasonKey: string;
  stars: number;
  mmr: number;
  division: FootballDivision;
  peakDivision: FootballDivision;
  matchesPlayed: number;
  claimedTier: number;
}

export interface FootballEventData {
  key: string;
  name: string;
  kind: string;
  description: string;
  configJson: Record<string, unknown>;
  enabled: boolean;
  startsAt: Date | null;
  endsAt: Date | null;
  updatedAt: Date;
}

export interface TournamentEntryData {
  userId: string;
  seed: number;
  status: "ACTIVE" | "ELIMINATED" | "WITHDRAWN" | "WINNER";
  points: number;
  wins: number;
  draws: number;
  losses: number;
  goalsFor: number;
  goalsAgainst: number;
}

export interface FootballTournamentData {
  id: string;
  guildId: string;
  name: string;
  format: FootballTournamentFormat;
  status: FootballTournamentStatus;
  mode: FootballMatchMode;
  maxParticipants: number;
  maxOvr: number | null;
  requiredFormation: string | null;
  requiredNation: string | null;
  createdBy: string;
  bracketJson: Record<string, unknown>;
  rewardsJson: Record<string, unknown>;
  startsAt: Date | null;
  matchDeadlineSec: number;
  entries: TournamentEntryData[];
  createdAt: Date;
  updatedAt: Date;
}

export interface AchievementData {
  userId: string;
  key: string;
  unlockedAt: Date;
}

export interface AdminAuditData {
  id: string;
  guildId: string;
  actorId: string;
  action: string;
  detailsJson: Record<string, unknown>;
  createdAt: Date;
}

export interface ResourceBundle {
  COINS?: number;
  GEMS?: number;
  STARS?: number;
  RANK_TOKENS?: number;
  TRAINING_XP?: number;
}
