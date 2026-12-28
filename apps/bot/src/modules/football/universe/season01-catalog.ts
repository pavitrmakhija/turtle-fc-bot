/**
 * Season 01 (2026) CSV Parser, Strict Validator, OVR Calibration Checker,
 * and PlayerTemplateData builder.
 */

import { SEED_PLAYERS, type SeedPlayer } from "@turtle/database";
import { SEASON_01_CSV } from "./season01-csv.js";
import { SEASON_01_CLUB_LEAGUES, SEASON_01_PLAYER_META } from "./season01-meta.js";
import type {
  FootballCardVersion,
  FootballRarity,
  PlayerTemplateData,
  SeasonCardCategory,
} from "./types.js";

export const EXPECTED_SEASON_01_TOTAL = 223;
export const EXPECTED_DISTINCT_FOOTBALLERS = 203;
export const EXPECTED_CATEGORY_COUNTS: Record<Exclude<SeasonCardCategory, "STANDARD">, number> = {
  SILVER: 100,
  GOLD: 50,
  ICON: 20,
  TOTY: 33,
  HONORABLE_MENTION: 9,
  UTOTY: 11,
};

export const CATEGORY_OVR_RANGES: Record<Exclude<SeasonCardCategory, "STANDARD">, readonly [number, number]> = {
  SILVER: [62, 69],
  GOLD: [74, 79],
  ICON: [81, 84],
  TOTY: [87, 89],
  HONORABLE_MENTION: [89, 90],
  UTOTY: [91, 95],
};

const VALID_POSITIONS = new Set(["GK", "LB", "CB", "RB", "CDM", "CM", "CAM", "LW", "RW", "CF", "ST"]);

const CLUB_LEAGUE_MAP: Record<string, string> = {
  "Real Madrid": "La Liga",
  "Barcelona": "La Liga",
  "Atlético Madrid": "La Liga",
  "Athletic Club": "La Liga",
  "Real Sociedad": "La Liga",
  "Villarreal": "La Liga",
  "Manchester City": "Premier League",
  "Arsenal": "Premier League",
  "Liverpool": "Premier League",
  "Chelsea": "Premier League",
  "Manchester United": "Premier League",
  "Tottenham Hotspur": "Premier League",
  "Newcastle United": "Premier League",
  "Aston Villa": "Premier League",
  "Crystal Palace": "Premier League",
  "West Ham United": "Premier League",
  "Brentford": "Premier League",
  "Bournemouth": "Premier League",
  "Wolverhampton": "Premier League",
  "Bayern Munich": "Bundesliga",
  "Bayer Leverkusen": "Bundesliga",
  "Borussia Dortmund": "Bundesliga",
  "Eintracht Frankfurt": "Bundesliga",
  "VfB Stuttgart": "Bundesliga",
  "RB Leipzig": "Bundesliga",
  "PSG": "Ligue 1",
  "Paris Saint-Germain": "Ligue 1",
  "Inter Milan": "Serie A",
  "AC Milan": "Serie A",
  "Juventus": "Serie A",
  "Napoli": "Serie A",
  "AS Roma": "Serie A",
  "Atalanta": "Serie A",
  "Bologna": "Serie A",
  "Lazio": "Serie A",
  "Fiorentina": "Serie A",
  "Icons": "Icons & Legends",
};

function foldText(s: string): string {
  return s
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .replace(/ø/g, "o")
    .replace(/Ø/g, "O")
    .replace(/ł/g, "l")
    .replace(/Ł/g, "L")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function buildSeedLookup(): { active: Map<string, SeedPlayer>; icons: Map<string, SeedPlayer> } {
  const active = new Map<string, SeedPlayer>();
  const icons = new Map<string, SeedPlayer>();
  for (const p of SEED_PLAYERS) {
    const key = foldText(p.name);
    if (p.club === "Icons" || p.club === "Heroes") {
      if (!icons.has(key)) icons.set(key, p);
    } else if (!active.has(key)) {
      active.set(key, p);
    }
  }
  return { active, icons };
}

function parseIntOrNull(raw: string | undefined, field: string, cardId: string): number | null {
  const trimmed = (raw ?? "").trim();
  if (!trimmed) return null;
  const n = Number(trimmed);
  if (!Number.isInteger(n) || n < 1 || n > 99) {
    throw new Error(`Invalid integer "${raw}" for ${field} on ${cardId}`);
  }
  return n;
}

function mapCategoryMeta(category: Exclude<SeasonCardCategory, "STANDARD">, ovr: number): {
  rarity: FootballRarity;
  cardVersion: FootballCardVersion;
  isBeginnerPool: boolean;
  obtainHint: string;
} {
  switch (category) {
    case "SILVER":
      return {
        rarity: "COMMON",
        cardVersion: "BASE",
        isBeginnerPool: true,
        obtainHint: "Found in spawns (70%), starter squads, and Silver packs",
      };
    case "GOLD":
      return {
        rarity: "RARE",
        cardVersion: "BASE",
        isBeginnerPool: false,
        obtainHint: "Found in spawns (25%) and Gold/Elite packs",
      };
    case "ICON":
      return {
        rarity: "ELITE",
        cardVersion: "ICON",
        isBeginnerPool: false,
        obtainHint: "Historical Icon — rare spawns (5%) and Icon/Event packs",
      };
    case "TOTY":
      return {
        rarity: ovr >= 88 ? "CHAMPION" : "ELITE",
        cardVersion: "SEASON_CHAMPION",
        isBeginnerPool: false,
        obtainHint: "TOTY 2026 — Elite/Event packs & tournaments",
      };
    case "HONORABLE_MENTION":
      return {
        rarity: "CHAMPION",
        cardVersion: "EVENT_EXCLUSIVE",
        isBeginnerPool: false,
        obtainHint: "TOTY Honorable Mention — Event packs & milestones",
      };
    case "UTOTY":
      return {
        rarity: ovr >= 94 ? "WORLD_CLASS" : "CHAMPION",
        cardVersion: "LEGENDARY",
        isBeginnerPool: false,
        obtainHint: "UTOTY 2026 — Top packs & seasonal rewards",
      };
  }
}

function derivePlaystyles(pos: string, stats: { pac: number | null; sho: number | null; pas: number | null; dri: number | null; def: number | null; gkReflexes: number | null }): string[] {
  if (pos === "GK") return [(stats.gkReflexes ?? 0) >= 82 ? "Shot Stopper" : "Quick Distributor"];
  const styles: string[] = [];
  if (pos === "CB") styles.push((stats.pas ?? 0) >= 74 ? "Ball-Playing Defender" : "Stopper");
  else if (pos === "LB" || pos === "RB") styles.push((stats.pac ?? 0) >= 84 ? "Overlapping Fullback" : "Defensive Fullback");
  else if (pos === "ST" || pos === "CF") styles.push((stats.sho ?? 0) >= 86 ? "Clinical Finisher" : "Poacher");
  else if (pos === "LW" || pos === "RW") styles.push((stats.pac ?? 0) >= 88 ? "Explosive Winger" : "Inverted Winger");
  else styles.push((stats.def ?? 0) >= 76 ? "Ball Winner" : (stats.pas ?? 0) >= 82 ? "Deep Playmaker" : "Box-to-Box");
  return styles;
}

export interface Season01ValidationSummary {
  totalCards: number;
  distinctFootballers: number;
  categoryCounts: Record<string, number>;
}

/** Parses and validates all 223 Season 01 CSV rows into PlayerTemplateData without modifying stats or OVR. */
export function buildSeason01Catalog(): { templates: PlayerTemplateData[]; summary: Season01ValidationSummary } {
  const lines = SEASON_01_CSV.trim().split(/\r?\n/);
  const header = lines[0]?.split(",");
  if (!header || header.length !== 18 || header[0] !== "card_id") {
    throw new Error("Invalid Season 01 CSV header");
  }

  const seedLookup = buildSeedLookup();
  const seenCardIds = new Set<string>();
  const distinctPlayers = new Set<string>();
  const categoryCounts: Record<string, number> = { SILVER: 0, GOLD: 0, ICON: 0, TOTY: 0, HONORABLE_MENTION: 0, UTOTY: 0 };
  const templates: PlayerTemplateData[] = [];

  for (let i = 1; i < lines.length; i++) {
    const cols = lines[i]!.split(",");
    if (cols.length !== 18) throw new Error(`Row ${i + 1} expected 18 columns, got ${cols.length}`);
    const [cardId, playerId, playerName, rawCat, pos, rawOvr, season, pacR, shoR, pasR, driR, defR, phyR, divR, hanR, kicR, refR, posR] = cols as string[];

    if (!cardId || seenCardIds.has(cardId)) throw new Error(`Duplicate or empty card_id: "${cardId}"`);
    seenCardIds.add(cardId);
    if (!playerId) throw new Error(`Missing player_id on ${cardId}`);
    distinctPlayers.add(playerId);

    const cat = rawCat as Exclude<SeasonCardCategory, "STANDARD">;
    if (!(cat in EXPECTED_CATEGORY_COUNTS)) throw new Error(`Invalid category "${rawCat}" on ${cardId}`);
    categoryCounts[cat] = (categoryCounts[cat] ?? 0) + 1;

    if (!VALID_POSITIONS.has(pos!)) throw new Error(`Invalid position "${pos}" on ${cardId}`);
    const ovr = Number(rawOvr);
    const [minOvr, maxOvr] = CATEGORY_OVR_RANGES[cat];
    if (!Number.isInteger(ovr) || ovr < minOvr || ovr > maxOvr) {
      throw new Error(`OVR ${rawOvr} out of range [${minOvr}, ${maxOvr}] for ${cat} on ${cardId}`);
    }

    const isGk = pos === "GK";
    const pac = parseIntOrNull(pacR, "PAC", cardId);
    const sho = parseIntOrNull(shoR, "SHO", cardId);
    const pas = parseIntOrNull(pasR, "PAS", cardId);
    const dri = parseIntOrNull(driR, "DRI", cardId);
    const def = parseIntOrNull(defR, "DEF", cardId);
    const phy = parseIntOrNull(phyR, "PHY", cardId);
    const gkDiving = parseIntOrNull(divR, "DIV", cardId);
    const gkHandling = parseIntOrNull(hanR, "HAN", cardId);
    const gkDistribution = parseIntOrNull(kicR, "KIC", cardId);
    const gkReflexes = parseIntOrNull(refR, "REF", cardId);
    const gkPositioning = parseIntOrNull(posR, "POS", cardId);

    if (isGk) {
      if (pac !== null || sho !== null || pas !== null || dri !== null || def !== null || phy !== null) {
        throw new Error(`GK card ${cardId} must have null outfield stats`);
      }
      if (gkDiving === null || gkHandling === null || gkDistribution === null || gkReflexes === null || gkPositioning === null) {
        throw new Error(`GK card ${cardId} missing GK stats`);
      }
    } else {
      if (pac === null || sho === null || pas === null || dri === null || def === null || phy === null) {
        throw new Error(`Outfield card ${cardId} missing outfield stats`);
      }
      if (gkDiving !== null || gkHandling !== null || gkDistribution !== null || gkReflexes !== null || gkPositioning !== null) {
        throw new Error(`Outfield card ${cardId} must have null GK stats`);
      }
    }

    const key = foldText(playerName!);
    const seed = cat === "ICON" ? (seedLookup.icons.get(key) ?? seedLookup.active.get(key)) : (seedLookup.active.get(key) ?? seedLookup.icons.get(key));
    const override = cat === "ICON" ? undefined : SEASON_01_PLAYER_META[playerId];
    const meta = mapCategoryMeta(cat, ovr);
    const club = cat === "ICON" ? "Icons" : (override?.[0] ?? (seed && seed.club !== "Icons" && seed.club !== "Heroes" ? seed.club : "Global XI"));
    const league =
      cat === "ICON"
        ? "Icons & Legends"
        : (SEASON_01_CLUB_LEAGUES[club] ?? CLUB_LEAGUE_MAP[club] ?? (cat === "TOTY" || cat === "UTOTY" || cat === "HONORABLE_MENTION" ? "TOTY 2026" : "World Football"));
    const nationality = override?.[1] ?? seed?.nation ?? "International";
    const foldedAlias = foldText(playerName!);
    const pidAlias = playerId.replaceAll("_", " ");
    const aliasSet = new Set<string>([foldedAlias, pidAlias, ...(seed?.aliases.map(foldText) ?? [])]);
    const parts = foldedAlias.split(" ");
    if (parts.length > 1 && parts[parts.length - 1]!.length >= 4) aliasSet.add(parts[parts.length - 1]!);

    templates.push({
      id: cardId,
      playerId,
      basePlayerId: seed?.id ?? null,
      slug: cardId,
      name: playerName!,
      aliases: Array.from(aliasSet).filter(Boolean),
      nationality,
      club,
      league,
      primaryPos: pos!,
      secondaryPositions: (seed?.altPositions ?? []).filter((p) => p !== pos).slice(0, 2),
      baseOvr: ovr,
      rarity: meta.rarity,
      cardVersion: meta.cardVersion,
      category: cat,
      season: season || "2026",
      pac, sho, pas, dri, def, phy,
      gkReflexes, gkPositioning, gkHandling, gkDiving, gkDistribution,
      weakFoot: isGk ? 2 : (sho ?? 0) >= 85 ? 4 : 3,
      skillRating: isGk ? 1 : (dri ?? 60) >= 90 ? 5 : (dri ?? 60) >= 80 ? 4 : 3,
      preferredFoot: pos === "LB" || pos === "LW" ? "Left" : "Right",
      workRateAtt: (pac ?? 0) >= 82 || (sho ?? 0) >= 80 ? "High" : "Medium",
      workRateDef: pos === "CB" || pos === "CDM" || (def ?? 0) >= 75 ? "High" : "Medium",
      playstyles: derivePlaystyles(pos!, { pac, sho, pas, dri, def, gkReflexes }),
      obtainHint: meta.obtainHint,
      tradeEligible: true,
      isBeginnerPool: meta.isBeginnerPool,
      cardImageUrl: null,
    });
  }

  if (templates.length !== EXPECTED_SEASON_01_TOTAL) {
    throw new Error(`Expected ${EXPECTED_SEASON_01_TOTAL} cards, got ${templates.length}`);
  }
  if (distinctPlayers.size !== EXPECTED_DISTINCT_FOOTBALLERS) {
    throw new Error(`Expected ${EXPECTED_DISTINCT_FOOTBALLERS} distinct players, got ${distinctPlayers.size}`);
  }
  for (const [cat, expected] of Object.entries(EXPECTED_CATEGORY_COUNTS)) {
    if (categoryCounts[cat] !== expected) {
      throw new Error(`Category ${cat} count mismatch: expected ${expected}, got ${categoryCounts[cat]}`);
    }
  }

  return {
    templates,
    summary: {
      totalCards: templates.length,
      distinctFootballers: distinctPlayers.size,
      categoryCounts,
    },
  };
}

let cachedSeason01: ReturnType<typeof buildSeason01Catalog> | null = null;
export function getSeason01Catalog(): PlayerTemplateData[] {
  if (!cachedSeason01) cachedSeason01 = buildSeason01Catalog();
  return cachedSeason01.templates;
}

export function validateSeason01Catalog(): Season01ValidationSummary {
  if (!cachedSeason01) cachedSeason01 = buildSeason01Catalog();
  return cachedSeason01.summary;
}

/**
 * Checks supplied base OVRs against simple position attribute averages.
 * Reported only for diagnostic visibility — never modifies supplied base OVRs or stats.
 */
export function checkSeason01OvrCalibration(): {
  hasEngineBaseOvrFormula: boolean;
  flaggedDiscrepancies: Array<{ cardId: string; position: string; suppliedOvr: number; weightedEstimate: number; delta: number }>;
} {
  const templates = getSeason01Catalog();
  const flaggedDiscrepancies: Array<{ cardId: string; position: string; suppliedOvr: number; weightedEstimate: number; delta: number }> = [];
  for (const t of templates) {
    let est = t.baseOvr;
    if (t.primaryPos === "GK") {
      est = Math.round(((t.gkDiving ?? 0) + (t.gkHandling ?? 0) + (t.gkDistribution ?? 0) + (t.gkReflexes ?? 0) + (t.gkPositioning ?? 0)) / 5);
    } else if (t.primaryPos === "CB") {
      est = Math.round((t.def ?? 0) * 0.45 + (t.phy ?? 0) * 0.25 + (t.pac ?? 0) * 0.15 + (t.pas ?? 0) * 0.1 + (t.dri ?? 0) * 0.05);
    } else if (t.primaryPos === "LB" || t.primaryPos === "RB") {
      est = Math.round((t.pac ?? 0) * 0.25 + (t.def ?? 0) * 0.25 + (t.pas ?? 0) * 0.2 + (t.dri ?? 0) * 0.15 + (t.phy ?? 0) * 0.15);
    } else if (t.primaryPos === "CDM") {
      est = Math.round((t.def ?? 0) * 0.3 + (t.pas ?? 0) * 0.25 + (t.phy ?? 0) * 0.2 + (t.dri ?? 0) * 0.15 + (t.pac ?? 0) * 0.1);
    } else if (t.primaryPos === "CM") {
      est = Math.round((t.pas ?? 0) * 0.3 + (t.dri ?? 0) * 0.25 + (t.def ?? 0) * 0.15 + (t.sho ?? 0) * 0.1 + (t.pac ?? 0) * 0.1 + (t.phy ?? 0) * 0.1);
    } else if (t.primaryPos === "CAM") {
      est = Math.round((t.dri ?? 0) * 0.3 + (t.pas ?? 0) * 0.3 + (t.sho ?? 0) * 0.2 + (t.pac ?? 0) * 0.15 + (t.phy ?? 0) * 0.05);
    } else if (t.primaryPos === "LW" || t.primaryPos === "RW") {
      est = Math.round((t.pac ?? 0) * 0.3 + (t.dri ?? 0) * 0.3 + (t.sho ?? 0) * 0.2 + (t.pas ?? 0) * 0.15 + (t.phy ?? 0) * 0.05);
    } else {
      est = Math.round((t.sho ?? 0) * 0.38 + (t.pac ?? 0) * 0.25 + (t.dri ?? 0) * 0.2 + (t.phy ?? 0) * 0.12 + (t.pas ?? 0) * 0.05);
    }
    const delta = est - t.baseOvr;
    if (Math.abs(delta) >= 5) {
      flaggedDiscrepancies.push({ cardId: t.id, position: t.primaryPos, suppliedOvr: t.baseOvr, weightedEstimate: est, delta });
    }
  }
  return { hasEngineBaseOvrFormula: false, flaggedDiscrepancies };
}
