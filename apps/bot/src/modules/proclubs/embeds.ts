import { EmbedBuilder } from "discord.js";
import type { ProClub } from "@turtle/database";
import {
  divisionLabel,
  type MemberWithUser,
  type ProClubSimResult,
} from "./simulator.js";

function progressBar(leftPct: number): string {
  const filled = Math.round(leftPct / 10);
  return `${"🟩".repeat(filled)}${"🟦".repeat(10 - filled)}`;
}

/** Builds a clean monospace League Table embed for Pro Clubs. */
export function buildLeagueTableEmbed(
  guildName: string,
  clubs: ProClub[],
  topScorers: Array<MemberWithUser & { club: ProClub }>,
): EmbedBuilder {
  const header = "RK  CLUB              P   W  D  L   GD  PTS  DIV";
  const rows = clubs.map((c, idx) => {
    const rk = String(idx + 1).padStart(2, " ");
    const label = `[${c.tag}] ${c.name}`.slice(0, 16).padEnd(16, " ");
    const p = String(c.played).padStart(2, " ");
    const w = String(c.wins).padStart(2, " ");
    const d = String(c.draws).padStart(2, " ");
    const l = String(c.losses).padStart(2, " ");
    const gdNum = c.goalsFor - c.goalsAgainst;
    const gd = (gdNum >= 0 ? `+${gdNum}` : `${gdNum}`).padStart(4, " ");
    const pts = String(c.points).padStart(3, " ");
    const div = c.division <= 0 ? "ELITE" : `D${c.division}`;
    return `${rk}  ${label} ${p}  ${w} ${d} ${l} ${gd}  ${pts}  ${div}`;
  });

  const tableBlock =
    clubs.length > 0
      ? `\`\`\`\n${header}\n${"-".repeat(header.length)}\n${rows.join("\n")}\n\`\`\``
      : "*No Pro Clubs created in this server yet. Run `/proclub create` to found the first club!*";

  const scorerLines =
    topScorers.length > 0
      ? topScorers
          .slice(0, 5)
          .map(
            (s, i) =>
              `**${i + 1}.** **${s.user.username}** \`[${s.club.tag}]\` — **${s.goals}G** / ${s.assists}A (${s.proOverall} ${s.proPos})`,
          )
          .join("\n")
      : "*Play `/proclub match` to start the Golden Boot race!*";

  return new EmbedBuilder()
    .setTitle(`🏆 ${guildName} — Pro Clubs League Table`)
    .setColor(0xf1c40f)
    .setDescription(tableBlock)
    .addFields({ name: "👟 Golden Boot Leaders", value: scorerLines, inline: false })
    .setFooter({ text: "15 Points promotes to the next Division • Win = 3 pts, Draw = 1 pt" });
}

/** Builds a detailed Pro Club profile & Virtual Pro squad embed. */
export function buildProClubInfoEmbed(
  club: ProClub & { members: MemberWithUser[] },
): EmbedBuilder {
  const gd = club.goalsFor - club.goalsAgainst;
  const formText = club.form ? club.form.split("").join(" ") : "No matches yet";
  const roster = club.members
    .sort((a, b) => b.proOverall - a.proOverall)
    .map((m) => {
      const crown = m.role === "CAPTAIN" ? "👑 " : "";
      return `${crown}**${m.user.username}** — \`${m.proOverall} ${m.proPos}\` • ${m.proPlayStyle} (${m.goals}G ${m.assists}A)`;
    })
    .join("\n");

  return new EmbedBuilder()
    .setTitle(`${club.crest} ${club.name} [${club.tag}]`)
    .setColor(0x38bdf8)
    .setDescription(
      `**${divisionLabel(club.division)}**  •  ELO \`${club.rating}\`  •  Form \`${formText}\``,
    )
    .addFields(
      {
        name: "Season Record",
        value: `**${club.points} PTS** (${club.wins}W-${club.draws}D-${club.losses}L) • Goals \`${club.goalsFor}:${club.goalsAgainst}\` (GD ${gd >= 0 ? `+${gd}` : gd})`,
        inline: false,
      },
      {
        name: `Squad (${club.members.length}/11)`,
        value: roster || "*Empty club*",
        inline: false,
      },
    )
    .setFooter({ text: "/proclub pro to customize • /proclub match to play" });
}

/** Builds a sleek Pro Clubs match report embed with real highlight GIF. */
export function buildProClubMatchEmbed(
  homeName: string,
  awayName: string,
  sim: ProClubSimResult,
  gifUrl: string,
  divisionNote?: string | null,
): EmbedBuilder {
  const outcome =
    sim.homeScore > sim.awayScore
      ? `🏆 **${homeName}** take all 3 points!`
      : sim.awayScore > sim.homeScore
        ? `🏆 **${awayName}** win the match!`
        : "🤝 **Honours even — 1 point each!**";

  const feed =
    sim.events.length > 0
      ? sim.events.slice(0, 10).join("\n")
      : "*A tight defensive battle with zero goals.*";

  const embed = new EmbedBuilder()
    .setTitle(`🏟️ ${homeName}  ${sim.homeScore} — ${sim.awayScore}  ${awayName}`)
    .setColor(sim.homeScore > sim.awayScore ? 0x22c55e : sim.awayScore > sim.homeScore ? 0xe74c3c : 0x94a3b8)
    .setDescription(
      `${outcome}${divisionNote ? `\n${divisionNote}` : ""}\n\n**Match Highlights**\n${feed}`,
    )
    .addFields(
      {
        name: "📈 Match Telemetry",
        value:
          `**Possession:** ${sim.homePossession}% ${progressBar(sim.homePossession)} ${sim.awayPossession}%\n` +
          `**Shots:** \`${sim.homeShots}\` vs \`${sim.awayShots}\` • **xG:** \`${sim.homeXG.toFixed(2)}\` vs \`${sim.awayXG.toFixed(2)}\``,
        inline: false,
      },
      {
        name: "⭐ Man of the Match",
        value: `**${sim.motmName}** (\`${sim.motmRating}/10\`)`,
        inline: false,
      },
    )
    .setImage(gifUrl);

  return embed;
}
