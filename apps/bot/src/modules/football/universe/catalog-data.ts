/**
 * Builds the Football Club Universe PlayerTemplate catalog by reusing all 427
 * SEED_PLAYERS from @turtle/database plus curated beginner Commons/Rares and
 * alternate tactical card versions (Rising Star, Playmaker, TOTW, Event, etc.).
 */

import { SEED_PLAYERS, type SeedPlayer } from "@turtle/database";
import { clamp } from "./rng.js";
import type {
  FootballCardVersion,
  FootballRarity,
  PlayerTemplateData,
} from "./types.js";

const CLUB_LEAGUE_MAP: Record<string, string> = {
  "Real Madrid": "La Liga",
  "Barcelona": "La Liga",
  "Atlético Madrid": "La Liga",
  "Manchester City": "Premier League",
  "Arsenal": "Premier League",
  "Liverpool": "Premier League",
  "Chelsea": "Premier League",
  "Manchester United": "Premier League",
  "Tottenham Hotspur": "Premier League",
  "Newcastle United": "Premier League",
  "Bayern Munich": "Bundesliga",
  "Bayer Leverkusen": "Bundesliga",
  "Borussia Dortmund": "Bundesliga",
  "PSG": "Ligue 1",
  "Paris Saint-Germain": "Ligue 1",
  "Inter Milan": "Serie A",
  "AC Milan": "Serie A",
  "Juventus": "Serie A",
  "Napoli": "Serie A",
  "Icons": "Icons & Legends",
  "Heroes": "Heroes League",
};

const PLAYSTYLE_MAP: Record<string, string> = {
  "Finesse Expert": "Clinical Finisher",
  "Clinical Finisher": "Poacher",
  "Long Shot Taker": "Long Shot Specialist",
  "Chip Master": "False Nine",
  "Power Header": "Target Forward",
  "Speed Dribbler": "Inverted Winger",
  "Quick Step": "Explosive Winger",
  "Bullet Pass": "Deep Playmaker",
  "Engine": "Box-to-Box",
  "Interceptor": "Ball Winner",
  "Tiki-Taka": "Advanced Creator",
  "Press Proven": "Press Resistant",
  "Outside Foot": "Shadow Runner",
  "Anticipate": "Stopper",
  "Bruiser": "Ball-Playing Defender",
  "Jockey": "Defensive Fullback",
  "Whipped Crosser": "Overlapping Fullback",
  "Reflex Keeper": "Shot Stopper",
};

function mapOvrToRarity(ovr: number, legacyRarity: string): FootballRarity {
  if (legacyRarity === "ICON" && ovr >= 94) return "LEGENDARY";
  if (ovr >= 98) return "LEGENDARY";
  if (ovr >= 94) return "WORLD_CLASS";
  if (ovr >= 88) return "CHAMPION";
  if (ovr >= 80) return "ELITE";
  if (ovr >= 70) return "RARE";
  return "COMMON";
}

function mapCardVersion(player: SeedPlayer): FootballCardVersion {
  if (player.rarity === "ICON") return player.overall >= 95 ? "LEGENDARY" : "ICON";
  if (player.rarity === "HERO") return "CLUB_HERO";
  if (player.rarity === "SPECIAL") return "TOTW";
  return "BASE";
}

function deriveGkAttrs(player: SeedPlayer) {
  if (player.position === "GK" || player.exactPos === "GK") {
    const base = player.overall;
    return {
      gkReflexes: clamp(base + 2, 55, 99),
      gkPositioning: clamp(base, 55, 99),
      gkHandling: clamp(base - 1, 55, 99),
      gkDiving: clamp(base + 1, 55, 99),
      gkDistribution: clamp(player.pas || base - 10, 45, 95),
    };
  }
  return {
    gkReflexes: 18,
    gkPositioning: 18,
    gkHandling: 18,
    gkDiving: 18,
    gkDistribution: 22,
  };
}

function derivePlaystyles(player: SeedPlayer): string[] {
  const styles = new Set<string>();
  const mapped = PLAYSTYLE_MAP[player.playStyle];
  if (mapped) styles.add(mapped);
  if (player.exactPos === "GK") {
    styles.add(player.pac >= 62 ? "Sweeper Keeper" : "Shot Stopper");
  } else if (player.exactPos === "CB") {
    styles.add(player.pas >= 74 ? "Ball-Playing Defender" : "Stopper");
  } else if (player.exactPos === "LB" || player.exactPos === "RB") {
    styles.add(player.pac >= 84 ? "Overlapping Fullback" : "Defensive Fullback");
  } else if (player.exactPos === "ST" || player.exactPos === "CF") {
    styles.add(player.sho >= 86 ? "Clinical Finisher" : "Poacher");
  } else if (player.exactPos === "LW" || player.exactPos === "RW") {
    styles.add(player.pac >= 88 ? "Explosive Winger" : "Inverted Winger");
  } else if (player.exactPos === "CM" || player.exactPos === "CDM") {
    styles.add(player.def >= 78 ? "Ball Winner" : "Deep Playmaker");
  }
  return Array.from(styles).slice(0, 2);
}

// Curated balanced starter pool (Commons & Rares) so new clubs never receive identical XIs.
const BEGINNER_SPECS: ReadonlyArray<[string, string, string, string, string[], number, string, number, number, number, number, number, number]> = [
  ["gk_hart", "Tomás Silva", "Portugal", "Academy FC", ["GK"], 64, "Shot Stopper", 46, 20, 61, 44, 28, 63],
  ["gk_keller", "Lukas Keller", "Austria", "Danube United", ["GK"], 66, "Quick Distributor", 48, 22, 65, 48, 30, 65],
  ["gk_sato", "Kenji Sato", "Japan", "Kyoto City", ["GK"], 63, "Sweeper Keeper", 54, 20, 63, 46, 27, 61],
  ["gk_bennet", "Owen Bennett", "Wales", "Valley Town", ["GK"], 67, "Penalty Specialist", 45, 19, 60, 42, 26, 67],
  ["lb_moreau", "Théo Moreau", "France", "Lyon Reserves", ["LWB", "LM"], 65, "Defensive Fullback", 72, 42, 61, 63, 64, 65],
  ["lb_gomez", "Mateo Gómez", "Colombia", "Bogotá Athletic", ["LWB"], 64, "Overlapping Fullback", 76, 46, 60, 65, 60, 62],
  ["lb_berg", "Jonas Berg", "Norway", "Oslo North", ["CB"], 66, "Defensive Fullback", 68, 38, 59, 60, 67, 68],
  ["cb_okoro", "Chidi Okoro", "Nigeria", "Lagos Stars", ["CDM"], 66, "Stopper", 63, 35, 55, 52, 68, 72],
  ["cb_novak", "Marek Novák", "Czechia", "Prague Sporting", [], 65, "Ball-Playing Defender", 61, 36, 62, 56, 66, 69],
  ["cb_duarte", "Rui Duarte", "Portugal", "Braga B", [], 64, "Sweeper", 65, 34, 58, 55, 65, 66],
  ["cb_khalil", "Karim Khalil", "Egypt", "Cairo Rovers", [], 67, "Stopper", 64, 38, 57, 54, 68, 73],
  ["cb_rossi", "Lorenzo Rossi", "Italy", "Bologna Youth", [], 63, "Stopper", 59, 32, 56, 51, 64, 68],
  ["cb_hansen", "Mikkel Hansen", "Denmark", "Aarhus FC", [], 68, "Ball-Playing Defender", 63, 39, 64, 57, 69, 71],
  ["rb_kim", "Min-jae Park", "South Korea", "Seoul FC", ["RWB", "RM"], 65, "Overlapping Fullback", 77, 45, 61, 64, 62, 64],
  ["rb_torres", "Diego Torres", "Mexico", "Monterrey Youth", ["RWB"], 64, "Defensive Fullback", 73, 43, 60, 62, 63, 65],
  ["rb_diallo", "Ibrahima Diallo", "Senegal", "Dakar Athletic", ["CB"], 67, "Defensive Fullback", 75, 42, 59, 61, 67, 70],
  ["cdm_meyer", "Felix Meyer", "Germany", "Bremen II", ["CM"], 66, "Ball Winner", 62, 52, 67, 64, 68, 69],
  ["cdm_mensah", "Kojo Mensah", "Ghana", "Accra Sporting", ["CB"], 65, "Ball Winner", 66, 50, 63, 61, 67, 72],
  ["cdm_ferreira", "Nuno Ferreira", "Portugal", "Porto II", ["CM"], 67, "Deep Playmaker", 60, 56, 70, 66, 65, 64],
  ["cm_biel", "Pablo Biel", "Spain", "Sevilla Youth", ["CAM", "CDM"], 66, "Press Resistant", 65, 60, 69, 68, 60, 62],
  ["cm_cohen", "Noam Cohen", "Israel", "Haifa United", ["CAM"], 65, "Advanced Creator", 67, 62, 68, 67, 56, 60],
  ["cm_grant", "Callum Grant", "Scotland", "Glasgow East", ["CDM"], 67, "Box-to-Box", 69, 61, 66, 64, 64, 70],
  ["cm_lopez", "Andrés López", "Argentina", "Rosario Youth", ["CAM"], 68, "Deep Playmaker", 66, 63, 71, 70, 58, 61],
  ["cm_zouma", "Yann Toure", "Ivory Coast", "Abidjan FC", ["CDM"], 64, "Box-to-Box", 70, 58, 63, 62, 63, 69],
  ["cam_mendes", "Lucas Mendes", "Brazil", "Santos Youth", ["LW", "CM"], 67, "Shadow Runner", 74, 66, 68, 72, 42, 56],
  ["cam_lind", "Emil Lind", "Sweden", "Malmö Youth", ["CM"], 65, "Advanced Creator", 68, 64, 68, 67, 46, 58],
  ["lm_varga", "Ádám Varga", "Hungary", "Budapest FC", ["LW"], 65, "Inverted Winger", 76, 61, 63, 68, 40, 58],
  ["lw_costa", "Rafael Costa", "Brazil", "Recife City", ["LM", "ST"], 67, "Explosive Winger", 80, 65, 61, 70, 34, 59],
  ["lw_bamba", "Moussa Bamba", "Mali", "Bamako United", ["LM"], 66, "Explosive Winger", 81, 62, 60, 69, 36, 62],
  ["lw_mori", "Haru Mori", "Japan", "Osaka Stars", ["LM", "RW"], 64, "Inverted Winger", 77, 63, 62, 68, 35, 55],
  ["rw_silva", "Gabriel Silva", "Portugal", "Vitoria Youth", ["RM"], 66, "Explosive Winger", 79, 64, 62, 69, 36, 57],
  ["rw_nunez", "Nicolás Núñez", "Uruguay", "Montevideo FC", ["RM", "ST"], 65, "Inverted Winger", 76, 66, 61, 67, 38, 61],
  ["rw_olsson", "Viktor Olsson", "Sweden", "Göteborg City", ["RM"], 64, "Explosive Winger", 78, 60, 61, 66, 39, 59],
  ["st_kane_jr", "Ethan Ward", "England", "Leeds Academy", ["CF"], 67, "Clinical Finisher", 71, 70, 56, 64, 30, 68],
  ["st_bello", "Samir Bello", "Nigeria", "Abuja United", ["CF"], 66, "Poacher", 75, 68, 52, 63, 28, 67],
  ["st_ross", "Matías Ríos", "Chile", "Santiago FC", ["CF", "LW"], 65, "Target Forward", 67, 69, 55, 61, 31, 72],
  ["st_ivanov", "Petar Ivanov", "Bulgaria", "Sofia Rovers", ["CF"], 64, "Poacher", 70, 67, 54, 60, 29, 66],
  ["st_dupont", "Hugo Dupont", "France", "Lille Youth", ["CF"], 68, "False Nine", 74, 69, 63, 68, 32, 65],
];

const POS_FROM_ID: Record<string, string> = {
  gk: "GK",
  lb: "LB",
  cb: "CB",
  rb: "RB",
  cdm: "CDM",
  cm: "CM",
  cam: "CAM",
  lm: "LM",
  lw: "LW",
  rw: "RW",
  st: "ST",
};

function buildBeginnerTemplates(): PlayerTemplateData[] {
  return BEGINNER_SPECS.map((s) => {
    const [key, name, nationality, club, secondaryPositions, baseOvr, style, pac, sho, pas, dri, def, phy] = s;
    const prefix = key.split("_")[0]!;
    const primaryPos = POS_FROM_ID[prefix] ?? "CM";
    const isGk = primaryPos === "GK";
    return {
      id: `beg_${key}`,
      basePlayerId: null,
      slug: `beginner-${key}`,
      name,
      aliases: [name.toLowerCase(), name.split(" ").pop()!.toLowerCase()],
      nationality,
      club,
      league: "Academy League",
      primaryPos,
      secondaryPositions,
      baseOvr,
      rarity: baseOvr >= 70 ? "RARE" : "COMMON",
      cardVersion: "BASE",
      pac,
      sho,
      pas,
      dri,
      def,
      phy,
      gkReflexes: isGk ? baseOvr + 2 : 18,
      gkPositioning: isGk ? baseOvr : 18,
      gkHandling: isGk ? baseOvr - 1 : 18,
      gkDiving: isGk ? baseOvr + 1 : 18,
      gkDistribution: isGk ? pas : 22,
      weakFoot: 3,
      skillRating: isGk ? 1 : 3,
      preferredFoot: "Right",
      workRateAtt: primaryPos === "ST" || primaryPos === "LW" || primaryPos === "RW" ? "High" : "Medium",
      workRateDef: primaryPos === "CB" || primaryPos === "CDM" ? "High" : "Medium",
      playstyles: [style],
      obtainHint: "Starter Squad, Spawns, Academy Pack",
      tradeEligible: true,
      isBeginnerPool: true,
      cardImageUrl: null,
    };
  });
}

function convertSeedPlayer(player: SeedPlayer): PlayerTemplateData {
  const league = CLUB_LEAGUE_MAP[player.club] ?? "World League";
  const rarity = mapOvrToRarity(player.overall, player.rarity);
  const gk = deriveGkAttrs({ ...player, primaryPos: player.exactPos } as SeedPlayer & { primaryPos: string });
  const version = mapCardVersion(player);
  const weakFoot = player.overall >= 92 ? 4 : 3;
  const skillRating = player.exactPos === "GK" ? 1 : player.dri >= 90 ? 5 : player.dri >= 82 ? 4 : 3;
  return {
    id: `pl_${player.id}`,
    basePlayerId: player.id,
    slug: `fc-${player.slug}`,
    name: player.name,
    aliases: [...new Set([player.shortName.toLowerCase(), ...player.aliases.map((a) => a.toLowerCase())])],
    nationality: player.nation,
    club: player.club,
    league,
    primaryPos: player.exactPos,
    secondaryPositions: player.altPositions,
    baseOvr: clamp(player.overall, 55, 100),
    rarity,
    cardVersion: version,
    pac: player.pac,
    sho: player.sho,
    pas: player.pas,
    dri: player.dri,
    def: player.def,
    phy: player.phy,
    ...gk,
    weakFoot,
    skillRating,
    preferredFoot: player.id % 5 === 0 ? "Left" : "Right",
    workRateAtt: player.position === "FWD" ? "High" : player.position === "MID" ? "High" : "Medium",
    workRateDef: player.position === "DEF" || player.exactPos === "CDM" ? "High" : "Medium",
    playstyles: derivePlaystyles(player),
    obtainHint:
      rarity === "LEGENDARY"
        ? "Legend Spawns, Legendary Selection Pack, Events"
        : rarity === "WORLD_CLASS" || rarity === "CHAMPION"
          ? "Spawns, Elite/Event Packs, Market"
          : "Spawns, Packs, Market, Daily Claim",
    tradeEligible: true,
    isBeginnerPool: false,
    cardImageUrl: player.cardImageUrl ?? null,
  };
}

function buildVariantTemplates(base: PlayerTemplateData[]): PlayerTemplateData[] {
  const topAttackers = base.filter((p) => p.rarity === "CHAMPION" && (p.primaryPos === "ST" || p.primaryPos === "LW" || p.primaryPos === "RW")).slice(0, 12);
  const topMids = base.filter((p) => p.rarity === "CHAMPION" && (p.primaryPos === "CM" || p.primaryPos === "CAM")).slice(0, 8);
  const topDefs = base.filter((p) => p.rarity === "CHAMPION" && (p.primaryPos === "CB" || p.primaryPos === "LB" || p.primaryPos === "RB")).slice(0, 8);

  const variants: PlayerTemplateData[] = [];
  const pushVariant = (src: PlayerTemplateData, version: FootballCardVersion, suffix: string, ovrBoost: number, style: string, hint: string) => {
    const newOvr = clamp(src.baseOvr + ovrBoost, 55, 100);
    variants.push({
      ...src,
      id: `${src.id}_${suffix}`,
      slug: `${src.slug}-${suffix}`,
      cardVersion: version,
      baseOvr: newOvr,
      rarity: newOvr >= 98 ? "LEGENDARY" : newOvr >= 94 ? "WORLD_CLASS" : newOvr >= 88 ? "CHAMPION" : src.rarity,
      pac: clamp(src.pac + ovrBoost, 30, 99),
      sho: clamp(src.sho + ovrBoost, 25, 99),
      pas: clamp(src.pas + ovrBoost, 35, 99),
      dri: clamp(src.dri + ovrBoost, 35, 99),
      def: clamp(src.def + Math.max(0, ovrBoost - 1), 25, 99),
      phy: clamp(src.phy + Math.max(0, ovrBoost - 1), 35, 99),
      playstyles: [style, ...src.playstyles.filter((x) => x !== style)].slice(0, 2),
      obtainHint: hint,
    });
  };

  for (const p of topAttackers) {
    pushVariant(p, "GOLDEN_BOOT", "gb", 2, "Clinical Finisher", "Seasonal Events, Legendary Pack");
  }
  for (const p of topMids) {
    pushVariant(p, "PLAYMAKER", "pm", 2, "Deep Playmaker", "Event Packs, Ranked Milestones");
  }
  for (const p of topDefs) {
    pushVariant(p, "DEFENSIVE_WALL", "dw", 2, "Stopper", "Tactical Trials, Event Packs");
  }
  for (const p of base.filter((t) => t.rarity === "RARE").slice(0, 20)) {
    pushVariant(p, "RISING_STAR", "rs", 3, "Explosive Winger", "Rising XI Event, Academy Pack");
  }
  return variants;
}

let cachedCatalog: PlayerTemplateData[] | null = null;

/** Returns the full deterministic PlayerTemplate catalog (beginner + 427 base + tactical variants). */
export function getTemplateCatalog(): readonly PlayerTemplateData[] {
  if (cachedCatalog) return cachedCatalog;
  const beginner = buildBeginnerTemplates();
  const base = SEED_PLAYERS.map(convertSeedPlayer);
  const variants = buildVariantTemplates(base);
  cachedCatalog = [...beginner, ...base, ...variants];
  return cachedCatalog;
}

/** Looks up a single player template by ID. */
export function getTemplateById(id: string): PlayerTemplateData | undefined {
  return getTemplateCatalog().find((t) => t.id === id);
}

/** Maps a specific exact position (ST, CB, CAM, GK...) to its coarse RoleGroup. */
export function posToRoleGroup(exactPos: string): "GK" | "DEF" | "MID" | "FWD" {
  const p = exactPos.toUpperCase();
  if (p === "GK") return "GK";
  if (["CB", "LB", "RB", "LWB", "RWB"].includes(p)) return "DEF";
  if (["CDM", "CM", "CAM", "LM", "RM"].includes(p)) return "MID";
  return "FWD";
}

/** Computes a template's effective stats and OVR with rank & training bonuses applied. */
export function computeEffectiveCard(
  template: PlayerTemplateData,
  card: {
    rank: number;
    trainedPac: number;
    trainedSho: number;
    trainedPas: number;
    trainedDri: number;
    trainedDef: number;
    trainedPhy: number;
    trainedGk: number;
  },
) {
  const cap = 115;
  const rankBoost = card.rank; // +0..+5
  const effectiveStats = {
    pac: clamp(template.pac + card.trainedPac + rankBoost, 1, cap),
    sho: clamp(template.sho + card.trainedSho + rankBoost, 1, cap),
    pas: clamp(template.pas + card.trainedPas + rankBoost, 1, cap),
    dri: clamp(template.dri + card.trainedDri + rankBoost, 1, cap),
    def: clamp(template.def + card.trainedDef + rankBoost, 1, cap),
    phy: clamp(template.phy + card.trainedPhy + rankBoost, 1, cap),
    gkReflexes: clamp(template.gkReflexes + card.trainedGk + rankBoost, 1, cap),
    gkPositioning: clamp(template.gkPositioning + card.trainedGk + rankBoost, 1, cap),
    gkHandling: clamp(template.gkHandling + card.trainedGk + rankBoost, 1, cap),
    gkDiving: clamp(template.gkDiving + card.trainedGk + rankBoost, 1, cap),
    gkDistribution: clamp(template.gkDistribution + Math.round(card.trainedGk * 0.7) + rankBoost, 1, cap),
  };
  const trainTotal =
    card.trainedPac +
    card.trainedSho +
    card.trainedPas +
    card.trainedDri +
    card.trainedDef +
    card.trainedPhy +
    card.trainedGk;
  const trainOvrGain = Math.floor(trainTotal / 12); // gradual growth preventing OVR inflation
  const effectiveOvr = clamp(template.baseOvr + rankBoost + trainOvrGain, 55, 110);
  return { effectiveOvr, effectiveStats };
}
