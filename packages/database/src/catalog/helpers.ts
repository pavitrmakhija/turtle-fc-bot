import type { Position, Rarity } from "@prisma/client";

export interface SeedPlayer {
  id: number;
  slug: string;
  name: string;
  shortName: string;
  aliases: string[];
  rarity: Rarity;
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
  cardImageUrl?: string | null;
}

export interface SeedManager {
  id: number;
  slug: string;
  name: string;
  shortName: string;
  club: string;
  nation: string;
  rarity: Rarity;
  preferredFormation: string;
  mentality: string;
  tacticName: string;
  chemistryBoost: number;
  overall: number;
}

type PlayerTuple = [
  id: number,
  name: string,
  shortName: string,
  aliases: string[],
  rarity: Rarity,
  rawStyle: string,
  position: Position,
  exactPos: string,
  altPositions: string[],
  club: string,
  nation: string,
  overall: number,
  pac: number,
  sho: number,
  pas: number,
  dri: number,
  def: number,
  phy: number,
];

function toSlug(name: string, id: number): string {
  const base = name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return `${base}-${id}`;
}

const FC_MOBILE_PLAYSTYLE_MAP: Record<string, string> = {
  "Finesse Shot+": "Finesse Expert",
  "Power Shot+": "Long Shot Taker",
  "Dead Ball+": "Set Piece Specialist",
  "Incisive Pass+": "Bullet Pass",
  "Tiki-Taka+": "Tiki-Taka",
  "Press Proven+": "Press Proven",
  "Whipped Pass+": "Whipped Crosser",
  "Technical+": "Speed Dribbler",
  "Quick Step+": "Quick Step",
  "Anticipate+": "Anticipate",
  "Intercept+": "Interceptor",
  "Jockey+": "Jockey",
  "Bruiser+": "Bruiser",
  "Relentless+": "Engine",
  "Aerial+": "Power Header",
  "Low Driven+": "Clinical Finisher",
  "Chip Shot+": "Chip Master",
  "Trivela+": "Outside Foot",
  "Footwork+": "Reflex Keeper",
  "Balanced": "Balanced",
};

function deriveFcMobileTrait(
  playStyle: string,
  pos: Position,
  pac: number,
  dri: number,
  pas: number,
  phy: number,
): string {
  if (pos === "GK") return pac >= 62 ? "Sweeper Keeper" : "One-on-One Keeper";
  if (playStyle === "Finesse Expert") return "Finesse Shot";
  if (playStyle === "Power Header") return "Power Header";
  if (playStyle === "Outside Foot") return "Outside Foot Shot";
  if (playStyle === "Bullet Pass" || pas >= 88) return "Long Passer";
  if (playStyle === "Anticipate" || playStyle === "Bruiser" || playStyle === "Interceptor") {
    return phy >= 84 ? "Power Header" : "Dive Into Tackles";
  }
  if (pac >= 88 || dri >= 88) return "Speed Dribbler";
  if (pos === "MID") return "Playmaker";
  return "Flair";
}

export function buildPlayers(rows: PlayerTuple[]): SeedPlayer[] {
  return rows.map((r) => {
    const playStyle = FC_MOBILE_PLAYSTYLE_MAP[r[5]] ?? r[5];
    const trait = deriveFcMobileTrait(playStyle, r[6], r[12], r[15], r[14], r[17]);
    return {
      id: r[0],
      slug: toSlug(r[1], r[0]),
      name: r[1],
      shortName: r[2],
      aliases: r[3],
      rarity: r[4],
      playStyle,
      trait,
      position: r[6],
      exactPos: r[7],
      altPositions: r[8],
      club: r[9],
      nation: r[10],
      overall: r[11],
      pac: r[12],
      sho: r[13],
      pas: r[14],
      dri: r[15],
      def: r[16],
      phy: r[17],
    };
  });
}
