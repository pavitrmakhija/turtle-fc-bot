import { setTimeout as delay } from "node:timers/promises";
import {
  EmbedBuilder,
  type ActionRowBuilder,
  type ButtonBuilder,
  type ButtonInteraction,
  type TextBasedChannel,
} from "discord.js";
import type { Player } from "@turtle/database";
import { VERIFIED_FOOTBALL_GIFS } from "../../core/tenor-gifs.js";
import type { BotContext } from "../../core/types.js";
import { DUEL_COIN_REWARDS, type DuelTeamSize, type LobbyParticipant } from "./duel-lobby-ui.js";
import {
  GOAL_CORNERS,
  OPEN_PLAY_MOVES,
  resolveOpenPlayMoment,
  resolveSetPieceMoment,
  SHOT_TYPES,
  type GoalCorner,
  type RealDuelZone,
  type SetPieceKind,
  type ShotType,
} from "./real-duel-rules.js";
import {
  buildRealDuelBroadcastView,
  buildSecretControlView,
  isAttackLocked,
  isDefenseLocked,
  isSetPiece,
  type RealDuelTurnState,
} from "./real-duel-ui.js";
import { recordTaskEvent } from "./tasks.js";

const TURN_TIMEOUT_SECONDS = 25;
const SCHEDULED_MINUTES = ["11'", "23'", "35'", "45+1'", "57'", "69'", "81'", "90+1'"];

interface RealDuelSession {
  id: string;
  channelId: string;
  messageId: string;
  teamSize: DuelTeamSize;
  homeName: string;
  awayName: string;
  homeTeam: LobbyParticipant[];
  awayTeam: LobbyParticipant[];
  homePicks: Array<{ role: "GK" | "DEF" | "MID" | "FWD"; player: Player }>;
  awayPicks: Array<{ role: "GK" | "DEF" | "MID" | "FWD"; player: Player }>;
  homeScore: number;
  awayScore: number;
  homeMomentum: number;
  awayMomentum: number;
  turnIndex: number;
  turnSeq: number;
  history: string[];
  currentTurn: RealDuelTurnState | null;
  playerHooks: Map<string, ButtonInteraction>;
  turnTimer?: NodeJS.Timeout;
  resolving: boolean;
  finished: boolean;
}

const activeRealDuels = new Map<string, RealDuelSession>();

function pickPlayerByRoles(
  picks: RealDuelSession["homePicks"],
  preferred: Array<"GK" | "DEF" | "MID" | "FWD">,
): Player {
  const matches = picks.filter((p) => preferred.includes(p.role));
  const pool = matches.length > 0 ? matches : picks;
  return pool[Math.floor(Math.random() * pool.length)]!.player;
}

function getUserSide(session: RealDuelSession, userId: string): "HOME" | "AWAY" | null {
  if (session.homeTeam.some((m) => m.userId === userId)) return "HOME";
  if (session.awayTeam.some((m) => m.userId === userId)) return "AWAY";
  return null;
}

async function editBroadcast(
  ctx: BotContext,
  session: RealDuelSession,
  payload: { content?: string | null; embeds: EmbedBuilder[]; components: ActionRowBuilder<ButtonBuilder>[] },
) {
  const channel = await ctx.client.channels.fetch(session.channelId).catch(() => null);
  if (!channel || !channel.isTextBased()) return;
  const msg = await (channel as TextBasedChannel).messages.fetch(session.messageId).catch(() => null);
  if (!msg) return;
  await msg.edit(payload).catch(() => undefined);
}

async function spawnBroadcast(
  ctx: BotContext,
  session: RealDuelSession,
  payload: { content?: string | null; embeds: EmbedBuilder[]; components: ActionRowBuilder<ButtonBuilder>[] },
) {
  const channel = await ctx.client.channels.fetch(session.channelId).catch(() => null);
  if (channel && channel.isTextBased() && channel.isSendable()) {
    const sent = await channel.send({
      ...(payload.content ? { content: payload.content } : {}),
      embeds: payload.embeds,
      components: payload.components,
    }).catch(() => null);
    if (sent) {
      session.messageId = sent.id;
      return;
    }
  }
  await editBroadcast(ctx, session, payload);
}

async function autoSpawnSecretPanels(session: RealDuelSession, turn: RealDuelTurnState) {
  const targets: Array<{ userId: string; side: "HOME" | "AWAY" }> = [
    ...session.homeTeam.map((m) => ({ userId: m.userId, side: "HOME" as const })),
    ...session.awayTeam.map((m) => ({ userId: m.userId, side: "AWAY" as const })),
  ];
  await Promise.allSettled(
    targets.map(async ({ userId, side }) => {
      const hook = session.playerHooks.get(userId);
      if (!hook) return;
      const view = buildSecretControlView(turn, side);
      await hook.followUp({ ...view, ephemeral: true });
    }),
  );
}

function pickRandomAiMove(turn: RealDuelTurnState, aiIsAttacking: boolean) {
  const corners: GoalCorner[] = ["upper_left", "upper_right", "middle", "lower_left", "lower_right"];
  if (isSetPiece(turn.kind)) {
    if (aiIsAttacking) {
      const shots: ShotType[] = ["low_driven", "chip", "power"];
      turn.shotType = shots[Math.floor(Math.random() * shots.length)]!;
      turn.atkCorner = corners[Math.floor(Math.random() * corners.length)]!;
    } else {
      turn.defChoice = corners[Math.floor(Math.random() * corners.length)]!;
    }
    return;
  }

  const moves = OPEN_PLAY_MOVES[turn.kind];
  if (aiIsAttacking) {
    turn.atkChoice = moves.attack[Math.floor(Math.random() * moves.attack.length)]!.id;
  } else {
    turn.defChoice = moves.defense[Math.floor(Math.random() * moves.defense.length)]!.id;
  }
}

function fillDefaultMissingChoices(turn: RealDuelTurnState) {
  const corners: GoalCorner[] = ["upper_left", "upper_right", "middle", "lower_left", "lower_right"];
  if (isSetPiece(turn.kind)) {
    if (!turn.shotType) turn.shotType = "power";
    if (!turn.atkCorner) turn.atkCorner = corners[Math.floor(Math.random() * corners.length)]!;
    if (!turn.defChoice) turn.defChoice = corners[Math.floor(Math.random() * corners.length)]!;
    return;
  }
  const zoneMoves = OPEN_PLAY_MOVES[turn.kind];
  if (!turn.atkChoice) turn.atkChoice = zoneMoves.attack[0]!.id;
  if (!turn.defChoice) turn.defChoice = zoneMoves.defense[0]!.id;
}

function gifForKind(kind: "goal" | "save" | "woodwork" | "skill" | "finesse" | "counter" | "foul"): string {
  if (kind === "save") return VERIFIED_FOOTBALL_GIFS.save;
  if (kind === "woodwork") return VERIFIED_FOOTBALL_GIFS.woodwork;
  if (kind === "finesse") return VERIFIED_FOOTBALL_GIFS.finesse;
  if (kind === "counter") return VERIFIED_FOOTBALL_GIFS.tackle;
  if (kind === "foul") return VERIFIED_FOOTBALL_GIFS.redCard;
  if (kind === "skill") return VERIFIED_FOOTBALL_GIFS.trivela;
  return VERIFIED_FOOTBALL_GIFS.driven;
}

async function finishRealDuel(ctx: BotContext, session: RealDuelSession) {
  if (session.finished) return;
  session.finished = true;
  if (session.turnTimer) clearTimeout(session.turnTimer);
  activeRealDuels.delete(session.id);

  const winner =
    session.homeScore > session.awayScore
      ? "HOME"
      : session.awayScore > session.homeScore
        ? "AWAY"
        : "DRAW";
  const winCoins = DUEL_COIN_REWARDS[session.teamSize];
  const payout = winner === "DRAW" ? Math.round(winCoins / 2) : winCoins;
  const winners =
    winner === "HOME"
      ? session.homeTeam
      : winner === "AWAY"
        ? session.awayTeam
        : [...session.homeTeam, ...session.awayTeam];

  const allHumans = [...session.homeTeam, ...session.awayTeam];
  await Promise.all([
    ...winners.map((w) =>
      ctx.prisma.user.update({ where: { id: w.userId }, data: { coins: { increment: payout } } }),
    ),
    ...allHumans.map((p) => recordTaskEvent(ctx.prisma, p.userId, "match")),
  ]);

  const headline =
    winner === "HOME"
      ? `🏆 **${session.homeName}** win the Real-Duel!`
      : winner === "AWAY"
        ? `🏆 **${session.awayName}** win the Real-Duel!`
        : "🤝 **Draw!**";

  const embed = new EmbedBuilder()
    .setTitle(`🏁 FULL TIME  •  ${session.homeName}  ${session.homeScore} — ${session.awayScore}  ${session.awayName}`)
    .setColor(winner === "DRAW" ? 0x94a3b8 : 0x22c55e)
    .setDescription(`${headline}\n\n${session.history.slice(-8).join("\n")}`)
    .addFields({
      name: "🪙 Stadium Rewards",
      value:
        winner === "DRAW"
          ? `Everyone earned \`+${payout} Coins\`.`
          : winners.length > 0
            ? `Winners earned \`+${payout} Coins\` each: ${winners.map((w) => `<@${w.userId}>`).join(", ")}`
            : "Match complete!",
      inline: false,
    });

  await spawnBroadcast(ctx, session, { content: null, embeds: [embed], components: [] });
}

async function resolveCurrentTurn(ctx: BotContext, session: RealDuelSession) {
  const turn = session.currentTurn;
  if (!turn || session.resolving || session.finished) return;
  session.resolving = true;
  if (session.turnTimer) clearTimeout(session.turnTimer);

  fillDefaultMissingChoices(turn);

  let scored = false;
  let headline = "";
  let commentary = "";
  let gifUrl = "";
  let triggeredSetPiece: SetPieceKind | null = null;

  if (isSetPiece(turn.kind)) {
    const res = resolveSetPieceMoment({
      kind: turn.kind,
      shotType: turn.shotType!,
      shooterCorner: turn.atkCorner!,
      keeperCorner: turn.defChoice as GoalCorner,
      shooter: turn.attacker,
      goalkeeper: turn.goalkeeper,
    });
    scored = res.scored;
    headline = res.headline;
    commentary =
      `${res.commentary}\n` +
      `↳ *Secret Picks:* **${SHOT_TYPES[turn.shotType!].label} → ${GOAL_CORNERS[turn.atkCorner!].label}** vs GK **${GOAL_CORNERS[turn.defChoice as GoalCorner].label}**`;
    gifUrl = gifForKind(res.gifKind);
  } else {
    const mom = turn.attackSide === "HOME" ? session.homeMomentum : session.awayMomentum;
    const res = resolveOpenPlayMoment({
      zone: turn.kind,
      attackMoveId: turn.atkChoice!,
      defenseMoveId: turn.defChoice!,
      attacker: turn.attacker,
      defender: turn.defender,
      goalkeeper: turn.goalkeeper,
      momentumBonus: mom,
    });
    scored = res.scored;
    headline = res.headline;
    commentary = res.commentary;
    triggeredSetPiece = res.triggeredSetPiece;
    gifUrl = gifForKind(
      res.triggeredSetPiece
        ? "foul"
        : res.headline === "COUNTERED!"
          ? "counter"
          : res.gifKind,
    );
    if (turn.attackSide === "HOME") session.homeMomentum = res.momentumGain;
    else session.awayMomentum = res.momentumGain;
  }

  if (scored) {
    if (turn.attackSide === "HOME") session.homeScore++;
    else session.awayScore++;
  }
  const line = `**[${turn.minuteLabel}]** ${commentary}`;
  session.history.push(line);

  const revealEmbed = new EmbedBuilder()
    .setTitle(`📺 ${turn.minuteLabel}  •  ${headline}  (${session.homeName} ${session.homeScore} — ${session.awayScore} ${session.awayName})`)
    .setColor(scored ? 0x22c55e : triggeredSetPiece ? 0xeab308 : 0x38bdf8)
    .setDescription(line)
    .setImage(gifUrl)
    .setFooter({ text: "Next moment starting in 6 seconds..." });

  await editBroadcast(ctx, session, { content: null, embeds: [revealEmbed], components: [] });
  await delay(6000);
  if (session.finished) return;

  session.currentTurn = null;
  session.resolving = false;

  if (triggeredSetPiece) {
    await launchTurn(ctx, session, triggeredSetPiece, turn.attackSide, turn.minuteLabel);
    return;
  }

  session.turnIndex++;
  if (session.turnIndex < SCHEDULED_MINUTES.length) {
    await scheduleNextTurn(ctx, session);
    return;
  }

  // Sudden-death Penalty if still tied after 90'!
  if (session.homeScore === session.awayScore) {
    await launchTurn(ctx, session, "PENALTY", Math.random() < 0.5 ? "HOME" : "AWAY", "90+3'");
    return;
  }

  await finishRealDuel(ctx, session);
}

async function launchTurn(
  ctx: BotContext,
  session: RealDuelSession,
  kind: RealDuelZone | SetPieceKind,
  attackSide: "HOME" | "AWAY",
  minuteLabel: string,
) {
  const atkPicks = attackSide === "HOME" ? session.homePicks : session.awayPicks;
  const defPicks = attackSide === "HOME" ? session.awayPicks : session.homePicks;

  const attacker =
    kind === "DEFENSE"
      ? pickPlayerByRoles(atkPicks, ["DEF"])
      : kind === "MIDFIELD"
        ? pickPlayerByRoles(atkPicks, ["MID"])
        : pickPlayerByRoles(atkPicks, ["FWD", "MID"]);
  const defender =
    kind === "DEFENSE"
      ? pickPlayerByRoles(defPicks, ["FWD", "MID"])
      : kind === "MIDFIELD"
        ? pickPlayerByRoles(defPicks, ["MID"])
        : pickPlayerByRoles(defPicks, ["DEF"]);
  const goalkeeper = pickPlayerByRoles(defPicks, ["GK"]);

  const turnNumber = ++session.turnSeq;
  const turn: RealDuelTurnState = {
    id: session.id,
    turnNumber,
    totalTurns: Math.max(SCHEDULED_MINUTES.length, turnNumber),
    minuteLabel,
    attackSide,
    kind,
    attacker,
    defender,
    goalkeeper,
    homeScore: session.homeScore,
    awayScore: session.awayScore,
    homeName: session.homeName,
    awayName: session.awayName,
    deadlineUnix: Math.floor(Date.now() / 1000) + TURN_TIMEOUT_SECONDS,
    atkChoice: null,
    shotType: null,
    atkCorner: null,
    defChoice: null,
    history: session.history,
  };

  // Auto-fill AI opponent side when running 1v1 solo vs AI.
  const atkHumans = attackSide === "HOME" ? session.homeTeam : session.awayTeam;
  const defHumans = attackSide === "HOME" ? session.awayTeam : session.homeTeam;
  if (atkHumans.length === 0) pickRandomAiMove(turn, true);
  if (defHumans.length === 0) pickRandomAiMove(turn, false);

  session.currentTurn = turn;
  await spawnBroadcast(ctx, session, { content: null, ...buildRealDuelBroadcastView(turn) });
  await autoSpawnSecretPanels(session, turn);

  session.turnTimer = setTimeout(() => {
    void resolveCurrentTurn(ctx, session);
  }, TURN_TIMEOUT_SECONDS * 1000);
}

async function scheduleNextTurn(ctx: BotContext, session: RealDuelSession) {
  const idx = session.turnIndex;
  const minuteLabel = SCHEDULED_MINUTES[idx] ?? "90'";
  const attackSide: "HOME" | "AWAY" = idx % 2 === 0 ? "HOME" : "AWAY";
  const zones: RealDuelZone[] = ["DEFENSE", "MIDFIELD", "ATTACK"];
  const kind: RealDuelZone | SetPieceKind =
    idx === 2 && Math.random() < 0.45
      ? "FREEKICK"
      : idx === 6 && Math.random() < 0.45
        ? "PENALTY"
        : zones[idx % zones.length]!;
  await launchTurn(ctx, session, kind, attackSide, minuteLabel);
}

/** Starts an interactive Rock-Paper-Scissors + Penalty/Freekick Real-Duel match. */
export async function startRealDuelMatch(options: {
  ctx: BotContext;
  id: string;
  channelId: string;
  messageId: string;
  teamSize: DuelTeamSize;
  homeName: string;
  awayName: string;
  homeTeam: LobbyParticipant[];
  awayTeam: LobbyParticipant[];
  homePicks: Array<{ role: "GK" | "DEF" | "MID" | "FWD"; player: Player }>;
  awayPicks: Array<{ role: "GK" | "DEF" | "MID" | "FWD"; player: Player }>;
  userHooks?: Map<string, ButtonInteraction>;
}) {
  const session: RealDuelSession = {
    ...options,
    homeScore: 0,
    awayScore: 0,
    homeMomentum: 0,
    awayMomentum: 0,
    turnIndex: 0,
    turnSeq: 0,
    history: [],
    currentTurn: null,
    playerHooks: new Map(options.userHooks ?? []),
    resolving: false,
    finished: false,
  };
  activeRealDuels.set(session.id, session);
  await scheduleNextTurn(options.ctx, session);
}

/** Handles in-chat secret team buttons & private ephemeral selections. */
export async function handleRealDuelButton(
  interaction: ButtonInteraction,
  ctx: BotContext,
): Promise<boolean> {
  if (!interaction.customId.startsWith("football:realduel:")) return false;
  const [, , action, sessionId, turnNumStr, value] = interaction.customId.split(":");
  const session = sessionId ? activeRealDuels.get(sessionId) : undefined;
  const turn = session?.currentTurn;

  if (!session || !turn || Number.parseInt(turnNumStr ?? "-1", 10) !== turn.turnNumber || session.resolving) {
    await interaction.reply({ content: "⏱️ This key moment has already ended!", ephemeral: true });
    return true;
  }

  const side = getUserSide(session, interaction.user.id);
  if (!side) {
    await interaction.reply({ content: "❌ Only players in this match can pick moves.", ephemeral: true });
    return true;
  }
  session.playerHooks.set(interaction.user.id, interaction);

  if (action === "panel") {
    if (value && value !== side) {
      const targetLabel = side === "HOME" ? "🔵 Home" : "🔴 Away";
      await interaction.reply({
        content: `❌ You're on **${targetLabel}**! Click your own team's button.`,
        ephemeral: true,
      });
      return true;
    }
    const view = buildSecretControlView(turn, side);
    await interaction.reply({ ...view, ephemeral: true });
    return true;
  }

  const isAttacker = side === turn.attackSide;
  if ((action === "atk" || action === "shot" || action === "aim") && !isAttacker) {
    await interaction.reply({ content: "❌ You are defending this moment!", ephemeral: true });
    return true;
  }
  if ((action === "def" || action === "dive") && isAttacker) {
    await interaction.reply({ content: "❌ You are attacking this moment!", ephemeral: true });
    return true;
  }

  if (action === "atk" && value) turn.atkChoice = value;
  if (action === "def" && value) turn.defChoice = value;
  if (action === "shot" && value) turn.shotType = value as ShotType;
  if (action === "aim" && value) turn.atkCorner = value as GoalCorner;
  if (action === "dive" && value) turn.defChoice = value as GoalCorner;

  await interaction.update(buildSecretControlView(turn, side));

  const bothReady = isAttackLocked(turn) && isDefenseLocked(turn);
  if (!bothReady) {
    await editBroadcast(ctx, session, { content: null, ...buildRealDuelBroadcastView(turn) });
    return true;
  }

  await delay(650);
  await resolveCurrentTurn(ctx, session);
  return true;
}
