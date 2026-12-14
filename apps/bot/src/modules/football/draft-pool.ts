import type { Player } from "@turtle/database";
import { isPlayerEligibleForSlot } from "./catalog.js";

type PosGroup = "GK" | "DEF" | "MID" | "FWD";

function makeDepthPlayer(
  id: number,
  name: string,
  shortName: string,
  exactPos: string,
  altPositions: string[],
  position: PosGroup,
  club: string,
  nation: string,
  overall: number,
  playStyle: string,
): Player {
  const isGk = position === "GK";
  return {
    id,
    slug: name.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
    name,
    shortName,
    aliases: [shortName.toLowerCase()],
    club,
    nation,
    position,
    exactPos,
    altPositions,
    rarity: overall >= 75 ? "SILVER" : "BRONZE",
    overall,
    pac: isGk ? 45 : Math.max(52, overall - 2),
    sho: position === "FWD" ? overall : Math.max(45, overall - 14),
    pas: Math.max(55, overall - 4),
    dri: isGk ? 42 : Math.max(54, overall - 3),
    def: position === "DEF" || isGk ? overall : Math.max(40, overall - 22),
    phy: Math.max(58, overall - 2),
    playStyle,
    trait: "Team Player",
    cardImageUrl: null,
  };
}

/** Additional real-world 66-79 OVR squad players used exclusively in Stadium Draft lobbies. */
export const DRAFT_DEPTH_PLAYERS: Player[] = [
  // GK (66-78)
  makeDepthPlayer(-1, "Matt Turner", "Turner", "GK", [], "GK", "Crystal Palace", "USA", 74, "Reflex Save"),
  makeDepthPlayer(-2, "Caoimhin Kelleher", "Kelleher", "GK", [], "GK", "Liverpool", "Ireland", 78, "1v1 Specialist"),
  makeDepthPlayer(-3, "Altay Bayindir", "Bayindir", "GK", [], "GK", "Man United", "Turkey", 76, "Long Thrower"),
  makeDepthPlayer(-4, "Karl Hein", "Hein", "GK", [], "GK", "Valladolid", "Estonia", 71, "Shot Stopper"),
  makeDepthPlayer(-5, "Daniel Bentley", "Bentley", "GK", [], "GK", "Wolves", "England", 69, "Puncher"),
  // LB (67-78)
  makeDepthPlayer(-6, "Luke Thomas", "L. Thomas", "LB", ["LWB"], "DEF", "Leicester", "England", 71, "Early Crosser"),
  makeDepthPlayer(-7, "Tyrick Mitchell", "Mitchell", "LB", ["LWB"], "DEF", "Crystal Palace", "England", 77, "Bruiser"),
  makeDepthPlayer(-8, "Owen Beck", "Beck", "LB", [], "DEF", "Blackburn", "Wales", 68, "Rapid"),
  makeDepthPlayer(-9, "Kostas Tsimikas", "Tsimikas", "LB", ["LWB"], "DEF", "Liverpool", "Greece", 78, "Whipped Crosser"),
  makeDepthPlayer(-10, "Sergi Cardona", "Cardona", "LB", [], "DEF", "Villarreal", "Spain", 76, "Quick Step"),
  // CB (67-79)
  makeDepthPlayer(-11, "Nat Phillips", "N. Phillips", "CB", [], "DEF", "Derby County", "England", 72, "Power Header"),
  makeDepthPlayer(-12, "Taylor Harwood-Bellis", "Harwood-Bellis", "CB", [], "DEF", "Southampton", "England", 75, "Anticipate"),
  makeDepthPlayer(-13, "Teden Mengi", "Mengi", "CB", ["RB"], "DEF", "Luton Town", "England", 70, "Bruiser"),
  makeDepthPlayer(-14, "Eric Dier", "Dier", "CB", ["CDM"], "DEF", "Bayern Munich", "England", 79, "Block"),
  makeDepthPlayer(-15, "Willy Kambwala", "Kambwala", "CB", [], "DEF", "Villarreal", "France", 69, "Slide Tackle"),
  makeDepthPlayer(-16, "Jarrad Branthwaite", "Branthwaite", "CB", [], "DEF", "Everton", "England", 79, "Intercept"),
  makeDepthPlayer(-17, "Ben Godfrey", "Godfrey", "CB", ["RB"], "DEF", "Atalanta", "England", 75, "Jockey"),
  // RB (68-78)
  makeDepthPlayer(-18, "Ainsley Maitland-Niles", "Maitland-Niles", "RB", ["CM", "RWB"], "DEF", "Lyon", "England", 75, "Versatile"),
  makeDepthPlayer(-19, "Tariq Lamptey", "Lamptey", "RB", ["RWB"], "DEF", "Brighton", "Ghana", 76, "Quick Step"),
  makeDepthPlayer(-20, "Conor Bradley", "Bradley", "RB", ["RWB"], "DEF", "Liverpool", "N. Ireland", 77, "Relentless"),
  makeDepthPlayer(-21, "Max Aarons", "Aarons", "RB", ["LB"], "DEF", "Bournemouth", "England", 74, "Rapid"),
  makeDepthPlayer(-22, "Bali Mumba", "Mumba", "RB", ["RM"], "DEF", "Plymouth", "England", 68, "Flair"),
  // CDM / CM / CAM (67-79)
  makeDepthPlayer(-23, "Hamza Choudhury", "Choudhury", "CDM", ["CM"], "MID", "Leicester", "Bangladesh", 74, "Slide Tackle"),
  makeDepthPlayer(-24, "Sean Longstaff", "Longstaff", "CM", ["CDM"], "MID", "Newcastle", "England", 77, "Relentless"),
  makeDepthPlayer(-25, "Tom Cairney", "Cairney", "CM", ["CAM"], "MID", "Fulham", "Scotland", 74, "Incisive Pass"),
  makeDepthPlayer(-26, "Fabio Carvalho", "Carvalho", "CAM", ["LW", "CM"], "MID", "Brentford", "Portugal", 75, "Technical"),
  makeDepthPlayer(-27, "Hannibal Mejbri", "Hannibal", "CM", ["CAM"], "MID", "Burnley", "Tunisia", 72, "Press Proven"),
  makeDepthPlayer(-28, "Lewis Miley", "Miley", "CM", ["CDM"], "MID", "Newcastle", "England", 71, "Long Ball Pass"),
  makeDepthPlayer(-29, "Oliver Skipp", "Skipp", "CDM", ["CM"], "MID", "Leicester", "England", 76, "Intercept"),
  makeDepthPlayer(-30, "Kiernan Dewsbury-Hall", "Dewsbury-Hall", "CM", ["CAM"], "MID", "Chelsea", "England", 78, "Box Crasher"),
  makeDepthPlayer(-31, "Daniel Podence", "Podence", "CAM", ["LW", "RW"], "MID", "Al-Shabab", "Portugal", 76, "Trickster"),
  makeDepthPlayer(-32, "Alfie Devine", "Devine", "CAM", ["CM"], "MID", "Westerlo", "England", 68, "Flair"),
  // LW / RW / ST (67-79)
  makeDepthPlayer(-33, "Anthony Elanga", "Elanga", "LW", ["RW", "RM"], "FWD", "Nottm Forest", "Sweden", 77, "Rapid"),
  makeDepthPlayer(-34, "Jacob Murphy", "J. Murphy", "RW", ["RM"], "FWD", "Newcastle", "England", 76, "Whipped Crosser"),
  makeDepthPlayer(-35, "Neal Maupay", "Maupay", "ST", ["CF"], "FWD", "Marseille", "France", 74, "Poacher"),
  makeDepthPlayer(-36, "Danny Ings", "Ings", "ST", [], "FWD", "West Ham", "England", 75, "Clinical Finisher"),
  makeDepthPlayer(-37, "Che Adams", "Adams", "ST", [], "FWD", "Torino", "Scotland", 76, "Power Shot"),
  makeDepthPlayer(-38, "Callum Hudson-Odoi", "Hudson-Odoi", "LW", ["RW"], "FWD", "Nottm Forest", "England", 77, "Finesse Shot"),
  makeDepthPlayer(-39, "Reiss Nelson", "Nelson", "RW", ["LW"], "FWD", "Fulham", "England", 75, "Quick Step"),
  makeDepthPlayer(-40, "Dane Scarlett", "Scarlett", "ST", [], "FWD", "Oxford Utd", "England", 67, "Acrobatic"),
  makeDepthPlayer(-41, "Tom Bradshaw", "Bradshaw", "ST", [], "FWD", "Oxford Utd", "Wales", 69, "Power Header"),
  makeDepthPlayer(-42, "Samuel Edozie", "Edozie", "LW", ["LM"], "FWD", "Anderlecht", "England", 72, "Trickster"),
];

/**
 * Picks 3 position-eligible candidates for a single team WITHOUT equalizing ratings
 * against the opponent. Each slot independently rolls Elite (86+), Starter (78-85),
 * or Underdog (66-77) so one team may see [92, 75, 76] while the other sees [69, 80, 84].
 */
export function pickAsymmetricDraftCandidates(
  allDbPlayers: Player[],
  slotLabel: string,
  usedIds: Set<number>,
  rng: () => number = Math.random,
): Player[] {
  const combined = [...allDbPlayers, ...DRAFT_DEPTH_PLAYERS];
  const eligible = combined.filter((p) => !usedIds.has(p.id) && isPlayerEligibleForSlot(p, slotLabel));
  const pool = eligible.length >= 3 ? eligible : combined.filter((p) => !usedIds.has(p.id));

  const elite = pool.filter((p) => p.overall >= 86);
  const starter = pool.filter((p) => p.overall >= 78 && p.overall <= 85);
  const underdog = pool.filter((p) => p.overall <= 77);

  const picked: Player[] = [];
  const pickedIds = new Set<number>();

  const takeFrom = (list: Player[]): Player | undefined => {
    const avail = list.filter((p) => !pickedIds.has(p.id));
    if (avail.length === 0) return undefined;
    return avail[Math.floor(rng() * avail.length)];
  };

  for (let i = 0; i < 3; i++) {
    const roll = rng();
    const order =
      roll < 0.24
        ? [elite, starter, underdog]
        : roll < 0.58
          ? [starter, underdog, elite]
          : [underdog, starter, elite];

    let chosen: Player | undefined;
    for (const bucket of order) {
      chosen = takeFrom(bucket);
      if (chosen) break;
    }
    if (!chosen) chosen = takeFrom(pool);
    if (chosen) {
      picked.push(chosen);
      pickedIds.add(chosen.id);
    }
  }

  return picked;
}
