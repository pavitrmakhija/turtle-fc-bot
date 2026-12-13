import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
} from "discord.js";
import type { User } from "@turtle/database";
import { VERIFIED_FOOTBALL_GIFS } from "../../core/tenor-gifs.js";
import {
  BUILDUP_OPTIONS,
  DEFENSE_OPTIONS,
  KEEPER_OPTIONS,
  SHOT_OPTIONS,
  type TacticsMatchState,
} from "./engine.js";

function possessionBar(homePct: number): string {
  const blocks = Math.round(homePct / 10);
  return `${"🟩".repeat(blocks)}${"🟦".repeat(10 - blocks)}`;
}

/** Builds a clean, broadcast-style Tactics embed with HD highlight GIFs. */
export function buildTacticsMatchView(state: TacticsMatchState) {
  const atkSide = state.possession === "HOME" ? state.home : state.away;
  const defSide = state.possession === "HOME" ? state.away : state.home;

  const totalTicks = Math.max(1, state.homePossTicks + state.awayPossTicks);
  const homePoss = Math.round((state.homePossTicks / totalTicks) * 100);
  const awayPoss = 100 - homePoss;

  const atkStar = state.phase === "BUILD_UP" ? atkSide.stars.mid : atkSide.stars.fwd;
  const defStar = state.phase === "BUILD_UP" ? defSide.stars.def : defSide.stars.gk;

  const recentLog = state.log.slice(-4).join("\n") || "*Kickoff! Pick your opening tactic below.*";

  const statusLine =
    state.phase === "FINISHED"
      ? state.home.score > state.away.score
        ? `Full Time — **${state.home.clubName}** win`
        : state.away.score > state.home.score
          ? `Full Time — **${state.away.clubName}** win`
          : "Full Time — Draw"
      : state.phase === "BUILD_UP"
        ? `**${atkSide.clubName}** in Midfield vs **${defSide.clubName}**`
        : `**${atkSide.stars.fwd.name}** in the Box vs **${defSide.stars.gk.name}**`;

  const homeLock = state.pendingPicks.HOME ? "✅" : "⏳";
  const awayLock = state.pendingPicks.AWAY ? "✅" : "⏳";
  const gifUrl = VERIFIED_FOOTBALL_GIFS[state.lastGifKey] ?? VERIFIED_FOOTBALL_GIFS.kickoff;

  const embed = new EmbedBuilder()
    .setAuthor({
      name: `${state.phase === "FINISHED" ? "FULL TIME" : `${state.minute}'`} • Turn ${Math.min(state.turn, state.maxTurns)}/${state.maxTurns}`,
    })
    .setTitle(`${state.home.clubName}  ${state.home.score} — ${state.away.score}  ${state.away.clubName}`)
    .setColor(state.phase === "FINISHED" ? 0x22c55e : state.phase === "ATTACK_BOX" ? 0xf97316 : 0x38bdf8)
    .setDescription(`${statusLine}\n\n${recentLog}`)
    .addFields(
      {
        name: "Key Matchup",
        value: `**${atkStar.name}** (\`${atkStar.overall} ${atkStar.exactPos}\` • ${atkStar.playStyle} / ${atkStar.trait})  vs  **${defStar.name}** (\`${defStar.overall} ${defStar.exactPos}\` • ${defStar.playStyle})`,
        inline: false,
      },
      {
        name: `${homeLock} ${state.home.clubName}`,
        value: `xG \`${state.home.xg.toFixed(2)}\` • Shots \`${state.home.shots}\` • Momentum \`${state.home.momentum}/3\``,
        inline: true,
      },
      {
        name: `${awayLock} ${state.away.clubName}`,
        value: `xG \`${state.away.xg.toFixed(2)}\` • Shots \`${state.away.shots}\` • Momentum \`${state.away.momentum}/3\``,
        inline: true,
      },
      {
        name: "Possession",
        value: `${homePoss}% ${possessionBar(homePoss)} ${awayPoss}%`,
        inline: false,
      },
    )
    .setImage(gifUrl);

  if (state.phase === "FINISHED") {
    return { embed, components: [] };
  }

  const rows: ActionRowBuilder<ButtonBuilder>[] = [];
  const atkButtons = (state.phase === "BUILD_UP" ? BUILDUP_OPTIONS : SHOT_OPTIONS).map((o) =>
    new ButtonBuilder()
      .setCustomId(`tactics:match:atk:${state.id}:${o.id}`)
      .setLabel(o.label)
      .setEmoji(o.emoji)
      .setStyle(state.phase === "ATTACK_BOX" ? ButtonStyle.Danger : ButtonStyle.Primary),
  );
  const defButtons = (state.phase === "BUILD_UP" ? DEFENSE_OPTIONS : KEEPER_OPTIONS).map((o) =>
    new ButtonBuilder()
      .setCustomId(`tactics:match:def:${state.id}:${o.id}`)
      .setLabel(o.label)
      .setEmoji(o.emoji)
      .setStyle(ButtonStyle.Secondary),
  );

  if (state.away.isAi) {
    rows.push(
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        state.possession === "HOME" ? atkButtons : defButtons,
      ),
    );
  } else {
    rows.push(new ActionRowBuilder<ButtonBuilder>().addComponents(atkButtons));
    rows.push(new ActionRowBuilder<ButtonBuilder>().addComponents(defButtons));
  }

  rows.push(
    new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder()
        .setCustomId(`tactics:match:forfeit:${state.id}`)
        .setLabel("Forfeit")
        .setStyle(ButtonStyle.Secondary),
    ),
  );

  return { embed, components: rows };
}

/** Builds a clean manager Tactics profile & badges embed. */
export function buildTacticsProfileEmbed(user: User, displayName: string): EmbedBuilder {
  const club = user.clubName || `${displayName} FC`;
  const games = user.tacticsWins + user.tacticsLosses + user.tacticsDraws;
  const badges = user.badges.length > 0 ? user.badges.join("  •  ") : "*No badges unlocked yet*";

  return new EmbedBuilder()
    .setTitle(`${club} — Tactics Profile`)
    .setColor(0x38bdf8)
    .addFields(
      { name: "Manager", value: displayName, inline: true },
      { name: "Rating", value: `\`${user.tacticsRating} ELO\``, inline: true },
      { name: "Record", value: `\`${user.tacticsWins}W-${user.tacticsDraws}D-${user.tacticsLosses}L\` (${games})`, inline: true },
      { name: "Badges", value: badges, inline: false },
    );
}
