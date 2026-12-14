export type Position = "GK" | "DEF" | "MID" | "FWD";

export interface DashboardPlayer {
  id: number;
  slug: string;
  name: string;
  shortName: string;
  aliases: string[];
  rarity: string;
  playStyle: string;
  trait: string;
  position: Position;
  exactPos: string;
  altPositions: string[];
  club: string;
  nation: string;
  overall: number;
  pac: number;
  sho: number;
  pas: number;
  dri: number;
  def: number;
  phy: number;
}

export interface DashboardManager {
  id: number;
  slug: string;
  name: string;
  shortName: string;
  club: string;
  nation: string;
  rarity: string;
  preferredFormation: string;
  mentality: string;
  tacticName: string;
  chemistryBoost: number;
  overall: number;
}

export interface DashboardUser {
  id: string;
  username: string;
  coins: number;
  wins: number;
  losses: number;
  draws: number;
  tacticsRating: number;
  dailyClaimedAt: string | null;
  weeklyClaimedAt: string | null;
}

export interface DashboardClub {
  id: string;
  name: string;
  tag: string;
  division: number;
  points: number;
  wins: number;
  draws: number;
  losses: number;
  goalsFor: number;
  goalsAgainst: number;
  _count: { members: number };
}

export interface OverviewResponse {
  counts: {
    playerCount: number;
    managerCount: number;
    userCount: number;
    duelCount: number;
    clubCount: number;
  };
  users: DashboardUser[];
  clubs: DashboardClub[];
}

export const EXACT_POSITIONS = ["GK", "LB", "LWB", "CB", "RB", "RWB", "CDM", "CM", "CAM", "LM", "RM", "LW", "RW", "CF", "ST"] as const;

export const PLAYSTYLES = [
  "Finesse Expert",
  "Long Shot Taker",
  "Set Piece Specialist",
  "Bullet Pass",
  "Tiki-Taka",
  "Press Proven",
  "Whipped Crosser",
  "Speed Dribbler",
  "Quick Step",
  "Anticipate",
  "Interceptor",
  "Jockey",
  "Bruiser",
  "Engine",
  "Power Header",
  "Clinical Finisher",
  "Chip Master",
  "Outside Foot",
  "Reflex Keeper",
  "Balanced",
] as const;

export const TRAITS = [
  "Finesse Shot",
  "Power Header",
  "Outside Foot Shot",
  "Long Passer",
  "Dive Into Tackles",
  "Speed Dribbler",
  "Playmaker",
  "Flair",
  "Sweeper Keeper",
  "One-on-One Keeper",
] as const;
