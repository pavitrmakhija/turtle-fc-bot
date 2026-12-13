import { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder } from "discord.js";
import type { Player } from "@turtle/database";
import {
  GOAL_CORNERS,
  OPEN_PLAY_MOVES,
  renderGoalFrame,
  SHOT_TYPES,
  type GoalCorner,
  type RealDuelZone,
  type SetPieceKind,
  type ShotType,
} from "./real-duel-rules.js";

export interface RealDuelTurnState {
  id: string;
  turnNumber: number;
  totalTurns: number;
  minuteLabel: string;
  attackSide: "HOME" | "AWAY";
  kind: RealDuelZone | SetPieceKind;
  attacker: Player;
  defender: Player;
  goalkeeper: Player;
  homeScore: number;
  awayScore: number;
  homeName: string;
  awayName: string;
  deadlineUnix: number;
  atkChoice: string | null;
  shotType: ShotType | null;
  atkCorner: GoalCorner | null;
  defChoice: string | null; // open-play defense ID or keeper GoalCorner
  history: string[];
}

export function isSetPiece(kind: RealDuelTurnState["kind"]): kind is SetPieceKind {
  return kind === "PENALTY" || kind === "FREEKICK";
}

export function isAttackLocked(turn: RealDuelTurnState): boolean {
  return isSetPiece(turn.kind) ? Boolean(turn.shotType && turn.atkCorner) : Boolean(turn.atkChoice);
}

export function isDefenseLocked(turn: RealDuelTurnState): boolean {
  return Boolean(turn.defChoice);
}

/** Builds the public stadium broadcast embed (hides exact moves until resolution!). */
export function buildRealDuelBroadcastView(turn: RealDuelTurnState) {
  const atkReady = isAttackLocked(turn) ? "🟢 Locked In" : "⏳ Choosing...";
  const defReady = isDefenseLocked(turn) ? "🟢 Locked In" : "⏳ Choosing...";

  const homeLock = turn.attackSide === "HOME" ? `Attack: ${atkReady}` : `Defense: ${defReady}`;
  const awayLock = turn.attackSide === "AWAY" ? `Attack: ${atkReady}` : `Defense: ${defReady}`;

  const kindTitle =
    turn.kind === "PENALTY"
      ? "🥅 PENALTY KICK"
      : turn.kind === "FREEKICK"
        ? "🎯 FREE KICK"
        : turn.kind === "ATTACK"
          ? "⚡ ATTACKING BOX"
          : turn.kind === "MIDFIELD"
            ? "⚙️ MIDFIELD DUEL"
            : "🛡️ BUILD-UP PRESS";

  const matchup = isSetPiece(turn.kind)
    ? `**Shooter:** ${turn.attacker.shortName} (\`${turn.attacker.sho} SHO\`)  vs  **GK:** ${turn.goalkeeper.shortName} (\`${turn.goalkeeper.overall} OVR\`)`
    : `**With Ball:** ${turn.attacker.shortName} (\`${turn.attacker.overall} ${turn.attacker.exactPos}\`)  vs  **Defender:** ${turn.defender.shortName} (\`${turn.defender.overall} ${turn.defender.exactPos}\`)`;

  const feed = turn.history.slice(-5).join("\n") || "*Match underway — captains choosing their moves secretly!*";

  const embed = new EmbedBuilder()
    .setTitle(`⚔️ REAL-DUEL (${turn.minuteLabel})  •  ${turn.homeName}  ${turn.homeScore} — ${turn.awayScore}  ${turn.awayName}`)
    .setColor(isSetPiece(turn.kind) ? 0xef4444 : 0xf97316)
    .setDescription(
      `**Moment ${turn.turnNumber}/${turn.totalTurns}:** ${kindTitle}\n` +
        `${matchup}\n` +
        `⏳ Picks close <t:${turn.deadlineUnix}:R> • Click your team's button below — **only you can see your popup!**`,
    )
    .addFields(
      { name: `🔵 ${turn.homeName}`, value: homeLock, inline: true },
      { name: `🔴 ${turn.awayName}`, value: awayLock, inline: true },
      { name: "🎙️ Key Moments", value: feed, inline: false },
    )
    .setFooter({ text: "100% in-chat & secret — opponent and audience cannot see your ephemeral pick!" });

  const homeDone = turn.attackSide === "HOME" ? isAttackLocked(turn) : isDefenseLocked(turn);
  const awayDone = turn.attackSide === "AWAY" ? isAttackLocked(turn) : isDefenseLocked(turn);
  const homeRole = turn.attackSide === "HOME" ? "Attack" : isSetPiece(turn.kind) ? "GK Dive" : "Defense";
  const awayRole = turn.attackSide === "AWAY" ? "Attack" : isSetPiece(turn.kind) ? "GK Dive" : "Defense";

  const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId(`football:realduel:panel:${turn.id}:${turn.turnNumber}:HOME`)
      .setLabel(homeDone ? `🔵 Home Locked ✓` : `🔵 Home (${homeRole})`)
      .setStyle(homeDone ? ButtonStyle.Success : ButtonStyle.Primary),
    new ButtonBuilder()
      .setCustomId(`football:realduel:panel:${turn.id}:${turn.turnNumber}:AWAY`)
      .setLabel(awayDone ? `🔴 Away Locked ✓` : `🔴 Away (${awayRole})`)
      .setStyle(awayDone ? ButtonStyle.Success : ButtonStyle.Danger),
  );

  return { embeds: [embed], components: [row] };
}

/** Builds the private in-chat ephemeral tactical controls for ONE user (green on chosen button/corner!). */
export function buildSecretControlView(turn: RealDuelTurnState, side: "HOME" | "AWAY") {
  const isAttacker = side === turn.attackSide;

  if (isSetPiece(turn.kind)) {
    const title = turn.kind === "PENALTY" ? "🥅 Secret Penalty Controls" : "🎯 Secret Free Kick Controls";

    if (isAttacker) {
      const shotSelected = turn.shotType;
      const cornerSelected = turn.atkCorner;
      const goalBox = renderGoalFrame(cornerSelected ?? undefined);

      const embed = new EmbedBuilder()
        .setTitle(`${title} — SHOOTER (${turn.attacker.shortName})`)
        .setColor(shotSelected && cornerSelected ? 0x22c55e : 0x38bdf8)
        .setDescription(
          `**1.** Choose shot style (**Low Driven**, **Chip**, or **Power**)\n` +
            `**2.** Pick where to aim on the goal frame — selected corner turns **🟩 GREEN**!\n\n` +
            goalBox +
            `\n**Shot:** ${shotSelected ? `✅ **${SHOT_TYPES[shotSelected].label}**` : "*Select below*"}\n` +
            `**Aim:** ${cornerSelected ? `🟩 **${GOAL_CORNERS[cornerSelected].label}**` : "*Select a corner*"}`,
        );

      const shotRow = new ActionRowBuilder<ButtonBuilder>().addComponents(
        (["low_driven", "chip", "power"] as ShotType[]).map((st) =>
          new ButtonBuilder()
            .setCustomId(`football:realduel:shot:${turn.id}:${turn.turnNumber}:${st}`)
            .setLabel(SHOT_TYPES[st].label)
            .setEmoji(SHOT_TYPES[st].emoji)
            .setStyle(shotSelected === st ? ButtonStyle.Success : ButtonStyle.Secondary),
        ),
      );

      const { topRow, botRow } = buildGoalGridRows(turn.id, turn.turnNumber, "aim", cornerSelected);
      return { embeds: [embed], components: [shotRow, topRow, botRow] };
    }

    const diveSelected = (turn.defChoice as GoalCorner | null) ?? null;
    const goalBox = renderGoalFrame(diveSelected ?? undefined);
    const embed = new EmbedBuilder()
      .setTitle(`${title} — GOALKEEPER (${turn.goalkeeper.shortName})`)
      .setColor(diveSelected ? 0x22c55e : 0xef4444)
      .setDescription(
        `Pick where to dive (or **Stand/Crouch Middle** to catch a Chip!) — selected spot turns **🟩 GREEN**!\n\n` +
          goalBox +
          `\n**Dive:** ${diveSelected ? `🟩 **${GOAL_CORNERS[diveSelected].label}**` : "*Tap a direction below*"}`,
      );

    const { topRow, botRow } = buildGoalGridRows(turn.id, turn.turnNumber, "dive", diveSelected);
    return { embeds: [embed], components: [topRow, botRow] };
  }

  // Open Play Rock-Paper-Scissors panel!
  const zoneMoves = OPEN_PLAY_MOVES[turn.kind];
  const moves = isAttacker ? zoneMoves.attack : zoneMoves.defense;
  const chosenId = isAttacker ? turn.atkChoice : turn.defChoice;

  const listLines = moves
    .map((m) => `${chosenId === m.id ? "🟢" : "▫️"} ${m.emoji} **${m.label}** — *${m.hint}*`)
    .join("\n");

  const embed = new EmbedBuilder()
    .setTitle(
      isAttacker
        ? `⚔️ Secret Attack Move (${turn.kind}) — ${turn.attacker.shortName}`
        : `🛡️ Secret Defense Move (${turn.kind}) — ${turn.defender.shortName}`,
    )
    .setColor(chosenId ? 0x22c55e : 0xf97316)
    .setDescription(
      `Only **you** can see this panel. Your selected button turns **GREEN**!\n\n${listLines}`,
    );

  const action = isAttacker ? "atk" : "def";
  const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
    moves.map((m) =>
      new ButtonBuilder()
        .setCustomId(`football:realduel:${action}:${turn.id}:${turn.turnNumber}:${m.id}`)
        .setLabel(m.label)
        .setEmoji(m.emoji)
        .setStyle(chosenId === m.id ? ButtonStyle.Success : ButtonStyle.Secondary),
    ),
  );

  return { embeds: [embed], components: [row] };
}

function buildGoalGridRows(
  turnId: string,
  turnNumber: number,
  action: "aim" | "dive",
  selected: GoalCorner | null,
) {
  const mkCornerBtn = (c: GoalCorner) =>
    new ButtonBuilder()
      .setCustomId(`football:realduel:${action}:${turnId}:${turnNumber}:${c}`)
      .setLabel(GOAL_CORNERS[c].label)
      .setEmoji(GOAL_CORNERS[c].emoji)
      .setStyle(selected === c ? ButtonStyle.Success : ButtonStyle.Secondary);

  const topRow = new ActionRowBuilder<ButtonBuilder>().addComponents(
    mkCornerBtn("upper_left"),
    new ButtonBuilder()
      .setCustomId(`football:realduel:bar:${turnId}:${turnNumber}`)
      .setLabel("──── GOAL ────")
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(true),
    mkCornerBtn("upper_right"),
  );

  const botRow = new ActionRowBuilder<ButtonBuilder>().addComponents(
    mkCornerBtn("lower_left"),
    mkCornerBtn("middle"),
    mkCornerBtn("lower_right"),
  );

  return { topRow, botRow };
}
