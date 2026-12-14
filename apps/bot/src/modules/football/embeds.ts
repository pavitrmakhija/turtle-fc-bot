import { AttachmentBuilder, EmbedBuilder } from "discord.js";
import { renderFormationPitchPng } from "@turtle/card-renderer";
import type { Manager, Player } from "@turtle/database";
import { maskPlayerNameHint } from "../../core/tenor-gifs.js";
import { FORMATIONS, type OwnedCardWithPlayer } from "./catalog.js";

/** Builds a clean, uncluttered embed displaying a footballer's FC Mobile stats, PlayStyle & Trait. */
export function buildPlayerCardEmbed(player: Player, subtitle?: string): EmbedBuilder {
  const alts = player.altPositions.length > 0 ? ` (Alt: ${player.altPositions.join(", ")})` : "";
  const embed = new EmbedBuilder()
    .setTitle(`${player.name}  •  ${player.overall} ${player.exactPos}`)
    .setColor(0x22c55e)
    .addFields(
      { name: "Club & Nation", value: `${player.club} • ${player.nation}`, inline: true },
      { name: "Positions", value: `${player.exactPos}${alts}`, inline: true },
      { name: "PlayStyle & Trait", value: `${player.playStyle} • ${player.trait}`, inline: false },
      {
        name: "Attributes",
        value: `\`PAC ${player.pac}\`  \`SHO ${player.sho}\`  \`PAS ${player.pas}\`  \`DRI ${player.dri}\`  \`DEF ${player.def}\`  \`PHY ${player.phy}\``,
        inline: false,
      },
    );

  if (subtitle) {
    embed.setDescription(subtitle);
  }
  if (player.cardImageUrl) {
    embed.setImage(player.cardImageUrl);
  }
  return embed;
}

/** Builds a clean pack opening embed with HD walkout GIF and zero rarity clutter. */
export function buildPackEmbed(
  title: string,
  username: string,
  players: Player[],
  gifUrl?: string,
): EmbedBuilder {
  const best = [...players].sort((a, b) => b.overall - a.overall)[0];
  const lines = players.map(
    (p, i) => `\`${i + 1}.\` **${p.name}** — \`${p.overall} ${p.exactPos}\` • ${p.club} • *${p.playStyle}*`,
  );

  const embed = new EmbedBuilder()
    .setTitle(title)
    .setColor(0x38bdf8)
    .setDescription(
      `Opened by **${username}**` +
        (best ? ` • Walkout: **${best.name} (${best.overall} ${best.exactPos})**` : "") +
        `\n\n${lines.join("\n")}`,
    )
    .setFooter({ text: "Use /draft to build your XI or /trade to swap players" });

  if (best?.cardImageUrl) {
    embed.setImage(best.cardImageUrl);
    if (gifUrl) embed.setThumbnail(gifUrl);
  } else if (gifUrl) {
    embed.setImage(gifUrl);
  }
  return embed;
}

/** Builds a clean mystery chat spawn embed with HD player GIF and initials hint. */
export function buildSpawnEmbed(player: Player, gifUrl?: string): EmbedBuilder {
  const hint = maskPlayerNameHint(player.name);
  const embed = new EmbedBuilder()
    .setTitle("⚽ Wild Footballer Spawned")
    .setColor(0x22c55e)
    .setDescription("Click **Catch Player!** below and enter their name to claim.")
    .addFields(
      { name: "Hint", value: `\`${hint}\``, inline: true },
      { name: "Position / OVR", value: `\`${player.exactPos}\` • \`${player.overall}\``, inline: true },
      { name: "Club / Nation", value: `${player.club} • ${player.nation}`, inline: true },
      { name: "PlayStyle & Trait", value: `${player.playStyle} • ${player.trait}`, inline: false },
    )
    .setFooter({ text: "First correct guess claims the card" });

  if (gifUrl) {
    embed.setImage(gifUrl);
  }
  return embed;
}

/** Renders the FC Mobile vertical formation pitch image + clean embed for /draft and /team. */
export function buildDraftSquadView(
  teamName: string,
  formation: string,
  mentality: string,
  slots: Array<{ slotIndex: number; userPlayer: OwnedCardWithPlayer }>,
  manager?: Manager | null,
): { embed: EmbedBuilder; attachment: AttachmentBuilder } {
  const def = FORMATIONS[formation] ?? FORMATIONS["4-2-3-1"]!;
  const slotMap = new Map(slots.map((s) => [s.slotIndex, s.userPlayer]));

  let ovrSum = 0;
  let fitSum = 0;
  let filled = 0;
  const clubs = new Map<string, number>();

  const pitchSlots = def.map((slot) => {
    const card = slotMap.get(slot.index);
    if (!card) {
      return {
        slotIndex: slot.index,
        label: slot.label,
        role: slot.role,
        xPct: slot.xPct,
        yPct: slot.yPct,
      };
    }
    filled++;
    const effOvr = card.player.overall + card.upgradeLevel;
    ovrSum += effOvr;
    fitSum += card.player.position === slot.role ? 92 : 76;
    clubs.set(card.player.club, (clubs.get(card.player.club) ?? 0) + 1);
    return {
      slotIndex: slot.index,
      label: slot.label,
      role: slot.role,
      xPct: slot.xPct,
      yPct: slot.yPct,
      player: {
        shortName: card.player.shortName,
        overall: effOvr,
        exactPos: card.player.exactPos,
        position: card.player.position,
      },
    };
  });

  let clubLinkBonus = 0;
  for (const count of clubs.values()) {
    if (count >= 2) clubLinkBonus += (count - 1) * 2;
  }
  const mgrBoost = manager ? manager.chemistryBoost : 0;
  const teamOverall = filled > 0 ? Math.round(ovrSum / filled) : 0;
  const familiarityPct =
    filled > 0 ? Math.min(100, Math.round(fitSum / 11 + Math.min(8, clubLinkBonus) + mgrBoost)) : 0;

  const png = renderFormationPitchPng({
    teamName,
    formation,
    mentality,
    tacticLabel: manager?.tacticName ?? mentality,
    teamOverall,
    familiarityPct,
    slots: pitchSlots,
  });

  const attachment = new AttachmentBuilder(png, { name: "formation.png" });
  const mgrLine = manager
    ? `\n**Manager:** ${manager.name} — *${manager.tacticName}* (+${manager.chemistryBoost}% Chem)`
    : `\n**Manager:** *None equipped — use \`/manager equip\`*`;

  const embed = new EmbedBuilder()
    .setTitle(`${teamName}  •  ${formation}`)
    .setColor(filled === 11 ? 0x22c55e : 0x38bdf8)
    .setDescription(
      `**OVR:** \`${teamOverall}\`  •  **Familiarity:** \`${familiarityPct}%\`  •  **Style:** \`${mentality}\`  •  **XI:** \`${filled}/11\`` +
        mgrLine,
    )
    .setImage("attachment://formation.png")
    .setFooter({
      text:
        filled < 11
          ? "Only position-eligible players (primary or alternate positions) fit each slot"
          : "Ready for /duel and /tactics play",
    });

  return { embed, attachment };
}

export interface MatchSimulationResult {
  homeScore: number;
  awayScore: number;
  winner: "HOME" | "AWAY" | "DRAW";
  homeXG: number;
  awayXG: number;
  homePossession: number;
  awayPossession: number;
  homeRatings: { overall: number; attack: number; midfield: number; defense: number; goalkeeping: number; chemistry: number };
  awayRatings: { overall: number; attack: number; midfield: number; defense: number; goalkeeping: number; chemistry: number };
  motm: { team: string; playerName: string; rating: number; goals: number; assists: number };
  events: Array<{ minute: number; team: string; type: string; playerName: string; description: string }>;
}

/** Builds a clean 1v1 Duel result embed from Go match-engine output. */
export function buildDuelResultEmbed(
  homeName: string,
  awayName: string,
  sim: MatchSimulationResult,
): EmbedBuilder {
  const headline =
    sim.winner === "HOME"
      ? `🏆 **${homeName}** win`
      : sim.winner === "AWAY"
        ? `🏆 **${awayName}** win`
        : "🤝 **Draw**";

  const eventLines =
    sim.events.length > 0
      ? sim.events.slice(0, 10).map((e) => e.description).join("\n")
      : "*Tight tactical contest with few clear chances.*";

  return new EmbedBuilder()
    .setTitle(`${homeName}  ${sim.homeScore} — ${sim.awayScore}  ${awayName}`)
    .setColor(sim.winner === "DRAW" ? 0x94a3b8 : 0x22c55e)
    .setDescription(`${headline}\n\n${eventLines}`)
    .addFields(
      {
        name: "Stats",
        value: `Possession \`${sim.homePossession}% - ${sim.awayPossession}%\`  •  xG \`${sim.homeXG.toFixed(2)} - ${sim.awayXG.toFixed(2)}\`  •  Team OVR \`${sim.homeRatings.overall} vs ${sim.awayRatings.overall}\``,
        inline: false,
      },
      {
        name: "Man of the Match",
        value: `**${sim.motm.playerName}** (\`${sim.motm.rating}/10\` • ${sim.motm.goals}G ${sim.motm.assists}A)`,
        inline: false,
      },
    );
}
