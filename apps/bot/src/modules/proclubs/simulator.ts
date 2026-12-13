import type { Position, ProClub, ProClubMember, User } from "@turtle/database";

export type MemberWithUser = ProClubMember & { user: User };

export interface ProClubLineupMember {
  userId: string | null;
  name: string;
  pos: Position;
  overall: number;
  playStyle: string;
  goals: number;
  assists: number;
  saves: number;
  rating: number;
}

export interface ProClubSimResult {
  homeScore: number;
  awayScore: number;
  homeXG: number;
  awayXG: number;
  homePossession: number;
  awayPossession: number;
  homeShots: number;
  awayShots: number;
  events: string[];
  motmName: string;
  motmRating: number;
  homePerformances: ProClubLineupMember[];
  awayPerformances: ProClubLineupMember[];
  highlightType: "finesse" | "power" | "chip" | "driven" | "save";
}

const DIVISION_RIVALS: Array<{ name: string; ovr: number }> = [
  { name: "Elite Legends FC", ovr: 89 },
  { name: "Div 1 Titans", ovr: 87 },
  { name: "Royal Strikers", ovr: 86 },
  { name: "Metro Athletic", ovr: 85 },
  { name: "Harbor United", ovr: 84 },
  { name: "Apex Wanderers", ovr: 83 },
  { name: "Ironclad City", ovr: 82 },
  { name: "Vanguard Rovers", ovr: 81 },
  { name: "Crescent FC", ovr: 80 },
  { name: "Founders XI", ovr: 79 },
  { name: "Academy Select", ovr: 78 },
];

export function divisionLabel(div: number): string {
  return div <= 0 ? "👑 Elite Division" : `Division ${div}`;
}

export function getDivisionRival(division: number): { name: string; ovr: number } {
  const idx = Math.max(0, Math.min(DIVISION_RIVALS.length - 1, division));
  return DIVISION_RIVALS[idx]!;
}

function buildFullEleven(members: MemberWithUser[], aiOvr: number, clubTag: string): ProClubLineupMember[] {
  const lineup: ProClubLineupMember[] = members.slice(0, 11).map((m) => ({
    userId: m.userId,
    name: m.user.username,
    pos: m.proPos,
    overall: m.proOverall,
    playStyle: m.proPlayStyle,
    goals: 0,
    assists: 0,
    saves: 0,
    rating: 6.3,
  }));

  const fillOrder: Position[] = ["GK", "DEF", "DEF", "DEF", "DEF", "MID", "MID", "MID", "FWD", "FWD", "FWD"];
  let botNum = 1;
  while (lineup.length < 11) {
    const needed = fillOrder[lineup.length] ?? "MID";
    lineup.push({
      userId: null,
      name: `${clubTag} AI #${botNum++}`,
      pos: needed,
      overall: aiOvr,
      playStyle: needed === "GK" ? "Footwork+" : "Tiki-Taka+",
      goals: 0,
      assists: 0,
      saves: 0,
      rating: 6.1,
    });
  }
  return lineup;
}

function avgOvrFor(lineup: ProClubLineupMember[], pos: Position): number {
  const matches = lineup.filter((p) => p.pos === pos);
  if (matches.length === 0) {
    return lineup.reduce((s, p) => s + p.overall, 0) / lineup.length;
  }
  return matches.reduce((s, p) => s + p.overall, 0) / matches.length;
}

function pickWeighted(
  lineup: ProClubLineupMember[],
  weightFn: (p: ProClubLineupMember) => number,
  rng: () => number,
): ProClubLineupMember {
  const weights = lineup.map((p) => Math.max(0.1, weightFn(p)));
  const total = weights.reduce((a, b) => a + b, 0);
  let r = rng() * total;
  for (let i = 0; i < lineup.length; i++) {
    r -= weights[i]!;
    if (r <= 0) return lineup[i]!;
  }
  return lineup[lineup.length - 1]!;
}

/** Simulates a realistic 90-minute Pro Clubs match with Virtual Pros and AI clubmates. */
export function simulateProClubMatch(
  homeClub: ProClub & { members: MemberWithUser[] },
  away: { club: (ProClub & { members: MemberWithUser[] }) | null; aiName: string; aiOvr: number },
  rng = Math.random,
): ProClubSimResult {
  const homeBaseAi = Math.max(76, 88 - homeClub.division);
  const homeLineup = buildFullEleven(homeClub.members, homeBaseAi, homeClub.tag);
  const awayLineup = away.club
    ? buildFullEleven(away.club.members, Math.max(76, 88 - away.club.division), away.club.tag)
    : buildFullEleven([], away.aiOvr, "RIV");

  const homeMid = avgOvrFor(homeLineup, "MID");
  const awayMid = avgOvrFor(awayLineup, "MID");
  const homePoss = Math.round(Math.max(35, Math.min(65, 50 + (homeMid - awayMid) * 1.6 + (rng() * 8 - 4))));
  const awayPoss = 100 - homePoss;

  let homeScore = 0;
  let awayScore = 0;
  let homeXG = 0;
  let awayXG = 0;
  let homeShots = 0;
  let awayShots = 0;
  let highlightType: ProClubSimResult["highlightType"] = "save";
  const events: string[] = [];

  for (let phase = 0; phase < 12; phase++) {
    const minute = Math.min(90, phase * 7 + 2 + Math.floor(rng() * 6));
    if (rng() > 0.68) continue;

    const isHomeAtk = rng() * 100 < homePoss;
    const atkLineup = isHomeAtk ? homeLineup : awayLineup;
    const defLineup = isHomeAtk ? awayLineup : homeLineup;

    const atkPower = avgOvrFor(atkLineup, "FWD");
    const defPower = avgOvrFor(defLineup, "DEF");
    const gkPower = avgOvrFor(defLineup, "GK");

    const shotXG = Math.max(0.06, Math.min(0.55, 0.17 + (atkPower - (defPower * 0.6 + gkPower * 0.4)) * 0.015 + rng() * 0.16));
    if (isHomeAtk) {
      homeShots += 1;
      homeXG += shotXG;
    } else {
      awayShots += 1;
      awayXG += shotXG;
    }

    const scorer = pickWeighted(
      atkLineup,
      (p) => (p.pos === "FWD" ? 5 : p.pos === "MID" ? 2.5 : p.pos === "DEF" ? 0.5 : 0.05) * (p.userId ? 1.5 : 1),
      rng,
    );
    const assister = pickWeighted(
      atkLineup,
      (p) => (p.name === scorer.name ? 0.01 : p.pos === "MID" ? 4 : p.pos === "FWD" ? 2 : 0.6),
      rng,
    );
    const gk = defLineup.find((p) => p.pos === "GK") ?? defLineup[0]!;

    const roll = rng();
    if (roll < shotXG) {
      if (isHomeAtk) homeScore += 1;
      else awayScore += 1;

      scorer.goals += 1;
      scorer.rating += 1.3;
      let assistText = "";
      if (assister.name !== scorer.name && rng() < 0.78) {
        assister.assists += 1;
        assister.rating += 0.7;
        assistText = ` (assist: ${assister.name})`;
      }

      if (scorer.playStyle.includes("Finesse")) highlightType = "finesse";
      else if (scorer.playStyle.includes("Power")) highlightType = "power";
      else if (scorer.playStyle.includes("Chip")) highlightType = "chip";
      else highlightType = "driven";

      const tag = isHomeAtk ? homeClub.tag : away.club?.tag ?? "RIV";
      events.push(`⚽ **${minute}'** \`[${tag}]\` **${scorer.name}** scores with *${scorer.playStyle}*!${assistText}`);
    } else if (roll < shotXG + 0.10) {
      events.push(`🟨 **${minute}'** Tactical foul stops a dangerous break.`);
    } else {
      gk.saves += 1;
      gk.rating += 0.4;
      events.push(`🧤 **${minute}'** **${gk.name}** denies **${scorer.name}** with a reflex save!`);
    }
  }

  const allPlayers = [...homeLineup, ...awayLineup].sort((a, b) => b.rating - a.rating);
  const motm = allPlayers[0]!;

  return {
    homeScore,
    awayScore,
    homeXG: Number(homeXG.toFixed(2)),
    awayXG: Number(awayXG.toFixed(2)),
    homePossession: homePoss,
    awayPossession: awayPoss,
    homeShots,
    awayShots,
    events,
    motmName: motm.name,
    motmRating: Number(Math.min(10, motm.rating).toFixed(1)),
    homePerformances: homeLineup,
    awayPerformances: awayLineup,
    highlightType,
  };
}

/** Updates Pro Club division after a match: 16+ pts promotes, <4 pts after 5 games relegates. */
export function computeNextDivision(currentDiv: number, points: number, played: number): {
  nextDiv: number;
  resetPoints: boolean;
  banner: string | null;
} {
  if (points >= 15 && currentDiv > 0) {
    const nextDiv = currentDiv - 1;
    return {
      nextDiv,
      resetPoints: true,
      banner: `🚀 **PROMOTED!** Advanced to **${divisionLabel(nextDiv)}**!`,
    };
  }
  if (played >= 6 && points <= 3 && currentDiv < 10) {
    const nextDiv = currentDiv + 1;
    return {
      nextDiv,
      resetPoints: true,
      banner: `⬇️ Relegated to **${divisionLabel(nextDiv)}**.`,
    };
  }
  return { nextDiv: currentDiv, resetPoints: false, banner: null };
}
