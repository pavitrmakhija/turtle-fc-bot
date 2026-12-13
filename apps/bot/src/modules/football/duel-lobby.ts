import crypto from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import axios from "axios";
import {
  ActionRowBuilder,
  ButtonBuilder,
  EmbedBuilder,
  type ButtonInteraction,
  type ChatInputCommandInteraction,
  type Message,
  type TextBasedChannel,
} from "discord.js";
import type { Manager, Player } from "@turtle/database";
import type { BotContext } from "../../core/types.js";
import { ensureUser } from "../../core/user-service.js";
import { FORMATIONS } from "./catalog.js";
import { pickAsymmetricDraftCandidates } from "./draft-pool.js";
import type { MatchSimulationResult } from "./embeds.js";
import {
  buildDraftRoundView,
  buildLobbyView,
  buildLockedRoundSummaryEmbed,
  DRAFT_VOTE_SECONDS,
  DUEL_COIN_REWARDS,
  type ActiveDraftRound,
  type DuelGameplayMode,
  type DuelLobbySession,
  type DuelTeamSize,
} from "./duel-lobby-ui.js";
import { streamLiveMatchSimulation } from "./live-match.js";
import { startRealDuelMatch } from "./real-duel.js";
import { recordTaskEvent } from "./tasks.js";

export { DUEL_COIN_REWARDS, formatVoteSlots, type DuelGameplayMode, type DuelTeamSize } from "./duel-lobby-ui.js";

const activeLobbies = new Map<string, DuelLobbySession>();
const channelToLobby = new Map<string, string>();

/** Tallies votes across 3 options and returns winning index 0..2. */
export function resolveWinningVoteIndex(votes: Iterable<number>, fallbackIndex = 0): number {
  const counts = [0, 0, 0];
  for (const v of votes) {
    if (v >= 0 && v <= 2) counts[v] = (counts[v] ?? 0) + 1;
  }
  const max = Math.max(...counts);
  if (max === 0) return fallbackIndex;
  return counts.indexOf(max);
}

async function pickThreeManagers(ctx: BotContext): Promise<Manager[]> {
  const all = await ctx.prisma.manager.findMany();
  return [...all].sort(() => Math.random() - 0.5).slice(0, 3);
}

async function updateLobbyMessage(
  ctx: BotContext,
  session: DuelLobbySession,
  payload: { content?: string | null; embeds: EmbedBuilder[]; components: ActionRowBuilder<ButtonBuilder>[] },
) {
  const channel = await ctx.client.channels.fetch(session.channelId).catch(() => null);
  if (!channel || !channel.isTextBased()) return;
  const msg = await (channel as TextBasedChannel).messages.fetch(session.messageId).catch(() => null);
  if (!msg) return;
  await msg.edit(payload).catch(() => undefined);
}

async function spawnFreshLobbyMessage(
  ctx: BotContext,
  session: DuelLobbySession,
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
  await updateLobbyMessage(ctx, session, payload);
}

function toEngineSquad(name: string, picks: DuelLobbySession["homePicks"]) {
  return {
    userId: name,
    username: name,
    formation: "4-3-3",
    players: picks.map((pk, idx) => ({
      userPlayerId: `${name}-${idx}`,
      playerId: pk.player.id,
      name: pk.player.name,
      shortName: pk.player.shortName,
      position: pk.player.position,
      slotRole: pk.role,
      exactPos: pk.player.exactPos,
      rarity: pk.player.rarity,
      club: pk.player.club,
      nation: pk.player.nation,
      overall: pk.player.overall,
      pac: pk.player.pac,
      sho: pk.player.sho,
      pas: pk.player.pas,
      dri: pk.player.dri,
      def: pk.player.def,
      phy: pk.player.phy,
    })),
  };
}

async function finishDraftAndSimulate(ctx: BotContext, session: DuelLobbySession) {
  session.status = "FINISHED";
  session.currentRound = null;
  activeLobbies.delete(session.id);
  if (channelToLobby.get(session.channelId) === session.id) {
    channelToLobby.delete(session.channelId);
  }

  const homeName = session.homeManager ? `🔵 Home (${session.homeManager.shortName})` : "🔵 Team Home";
  const awayName = session.awayManager ? `🔴 Away (${session.awayManager.shortName})` : "🔴 Team Away";

  if (session.gameplay === "real_duel") {
    await startRealDuelMatch({
      ctx,
      id: session.id,
      channelId: session.channelId,
      messageId: session.messageId,
      teamSize: session.teamSize,
      homeName,
      awayName,
      homeTeam: session.homeTeam,
      awayTeam: session.awayTeam,
      homePicks: session.homePicks,
      awayPicks: session.awayPicks,
      ...(session.userHooks ? { userHooks: session.userHooks } : {}),
    });
    return;
  }

  let sim: MatchSimulationResult;
  try {
    const res = await axios.post<MatchSimulationResult>(
      `${ctx.env.matchEngineUrl}/simulate`,
      {
        home: toEngineSquad(homeName, session.homePicks),
        away: toEngineSquad(awayName, session.awayPicks),
      },
      { timeout: 5000 },
    );
    sim = res.data;
  } catch {
    await updateLobbyMessage(ctx, session, {
      content: "🔴 Could not reach the Go match engine to simulate this match.",
      embeds: [],
      components: [],
    });
    return;
  }

  const winCoins = DUEL_COIN_REWARDS[session.teamSize];
  const drawCoins = Math.round(winCoins / 2);
  const winners =
    sim.winner === "HOME"
      ? session.homeTeam
      : sim.winner === "AWAY"
        ? session.awayTeam
        : [...session.homeTeam, ...session.awayTeam];
  const payout = sim.winner === "DRAW" ? drawCoins : winCoins;

  const allHumans = [...session.homeTeam, ...session.awayTeam];
  await Promise.all([
    ...winners.map((w) =>
      ctx.prisma.user.update({ where: { id: w.userId }, data: { coins: { increment: payout } } }),
    ),
    ...allHumans.map((p) => recordTaskEvent(ctx.prisma, p.userId, "match")),
  ]);

  const rewardText =
    sim.winner === "DRAW"
      ? `Draw! Everyone earned \`+${payout} Coins\`.`
      : winners.length > 0
        ? `Winners earned \`+${payout} Coins\` each: ${winners.map((w) => `<@${w.userId}>`).join(", ")}`
        : `Match finished!`;

  await spawnFreshLobbyMessage(ctx, session, {
    content: null,
    embeds: [new EmbedBuilder().setColor(0x38bdf8).setDescription("🏟️ **Draft Complete!** Starting match simulation...")],
    components: [],
  });

  await streamLiveMatchSimulation({
    homeName,
    awayName,
    sim,
    store: ctx.store,
    editMessage: (payload) => updateLobbyMessage(ctx, session, payload),
    extraFinalFields: [{ name: "🪙 Stadium Rewards", value: rewardText, inline: false }],
  });
}

async function advanceDraftRound(ctx: BotContext, session: DuelLobbySession, roundIndex: number) {
  if (session.status !== "DRAFTING") return;

  if (roundIndex >= 12) {
    await finishDraftAndSimulate(ctx, session);
    return;
  }

  const slots = FORMATIONS["4-3-3"]!;
  let label: string;
  let homeChoices: ActiveDraftRound["homeChoices"];
  let awayChoices: ActiveDraftRound["awayChoices"];

  if (roundIndex < 11) {
    const slot = slots[roundIndex]!;
    label = `${slot.label} (${slot.role})`;
    const allPlayers = await ctx.prisma.player.findMany();
    const usedH = new Set(session.homePicks.map((p) => p.player.id));
    const usedA = new Set(session.awayPicks.map((p) => p.player.id));
    const h3 = pickAsymmetricDraftCandidates(allPlayers, slot.label, usedH);
    const a3 = pickAsymmetricDraftCandidates(allPlayers, slot.label, usedA);
    homeChoices = h3.map((p) => ({ id: p.id, name: p.shortName, meta: `${p.overall} ${p.exactPos} • ${p.club}`, raw: p }));
    awayChoices = a3.map((p) => ({ id: p.id, name: p.shortName, meta: `${p.overall} ${p.exactPos} • ${p.club}`, raw: p }));
  } else {
    label = "Team Manager";
    const [h3, a3] = await Promise.all([pickThreeManagers(ctx), pickThreeManagers(ctx)]);
    homeChoices = h3.map((m) => ({ id: m.id, name: m.name, meta: `${m.overall} • ${m.tacticName}`, raw: m }));
    awayChoices = a3.map((m) => ({ id: m.id, name: m.name, meta: `${m.overall} • ${m.tacticName}`, raw: m }));
  }

  const round: ActiveDraftRound = {
    roundIndex,
    label,
    deadlineUnix: Math.floor(Date.now() / 1000) + DRAFT_VOTE_SECONDS,
    homeChoices,
    awayChoices,
    homeVotes: new Map(),
    awayVotes: new Map(),
  };
  session.currentRound = round;

  const view = buildDraftRoundView(session, round);
  if (roundIndex === 0) {
    await updateLobbyMessage(ctx, session, {
      content: null,
      embeds: [new EmbedBuilder().setColor(0x22c55e).setDescription("🏁 **Duel Lobby Closed — Live Draft Started!**")],
      components: [],
    });
  }
  await spawnFreshLobbyMessage(ctx, session, { content: null, ...view });

  round.timer = setTimeout(() => {
    void finalizeRound(ctx, session, roundIndex);
  }, DRAFT_VOTE_SECONDS * 1000);
}

async function finalizeRound(ctx: BotContext, session: DuelLobbySession, roundIndex: number) {
  const round = session.currentRound;
  if (!round || round.roundIndex !== roundIndex || session.status !== "DRAFTING" || round.locked) return;
  round.locked = true;
  if (round.timer) clearTimeout(round.timer);

  const hIdx = resolveWinningVoteIndex(round.homeVotes.values(), 0);
  const aIdx = resolveWinningVoteIndex(round.awayVotes.values(), 0);
  const hPick = round.homeChoices[hIdx] ?? round.homeChoices[0]!;
  const aPick = round.awayChoices[aIdx] ?? round.awayChoices[0]!;

  if (roundIndex < 11) {
    const slot = FORMATIONS["4-3-3"]![roundIndex]!;
    session.homePicks.push({ role: slot.role, player: hPick.raw as Player });
    session.awayPicks.push({ role: slot.role, player: aPick.raw as Player });
  } else {
    session.homeManager = hPick.raw as Manager;
    session.awayManager = aPick.raw as Manager;
  }

  await updateLobbyMessage(ctx, session, {
    content: null,
    embeds: [buildLockedRoundSummaryEmbed(roundIndex, round.label, hPick.name, aPick.name)],
    components: [],
  });
  await delay(350);

  if (session.status !== "DRAFTING") return;
  session.currentRound = null;
  await advanceDraftRound(ctx, session, roundIndex + 1);
}

async function addParticipantToLobby(
  ctx: BotContext,
  session: DuelLobbySession,
  userId: string,
  username: string,
): Promise<{ joined: boolean; msg: string; full: boolean }> {
  if (session.status !== "LOBBY") return { joined: false, msg: "Draft has already started!", full: false };
  const already =
    session.homeTeam.some((m) => m.userId === userId) ||
    session.awayTeam.some((m) => m.userId === userId);
  if (already) return { joined: false, msg: "You're already in this duel lobby!", full: false };
  if (session.homeTeam.length >= session.teamSize && session.awayTeam.length >= session.teamSize) {
    return { joined: false, msg: "This lobby is already full!", full: true };
  }

  await ensureUser(ctx.prisma, userId, username);
  if (session.homeTeam.length <= session.awayTeam.length && session.homeTeam.length < session.teamSize) {
    session.homeTeam.push({ userId, username });
  } else {
    session.awayTeam.push({ userId, username });
  }

  const full = session.homeTeam.length >= session.teamSize && session.awayTeam.length >= session.teamSize;
  return { joined: true, msg: `Joined the ${session.teamSize}v${session.teamSize} Stadium Duel!`, full };
}

/** Starts a new 1v1-5v5 Stadium Draft Duel lobby. */
export async function startDuelLobby(
  interaction: ChatInputCommandInteraction,
  ctx: BotContext,
  teamSize: DuelTeamSize,
  gameplay: DuelGameplayMode = "simulation",
) {
  if (!interaction.guild) {
    await interaction.reply({ content: "Duel lobbies can only be hosted in a server.", ephemeral: true });
    return;
  }
  if (channelToLobby.has(interaction.channelId)) {
    await interaction.reply({ content: "❌ A Duel Lobby is already active in this channel.", ephemeral: true });
    return;
  }

  await ensureUser(ctx.prisma, interaction.user.id, interaction.user.username);
  const id = crypto.randomBytes(4).toString("hex");
  const session: DuelLobbySession = {
    id,
    guildId: interaction.guild.id,
    channelId: interaction.channelId,
    messageId: "",
    hostId: interaction.user.id,
    teamSize,
    gameplay,
    status: "LOBBY",
    homeTeam: [{ userId: interaction.user.id, username: interaction.user.username }],
    awayTeam: [],
    homePicks: [],
    awayPicks: [],
    homeManager: null,
    awayManager: null,
    currentRound: null,
    userHooks: new Map(),
  };

  const view = buildLobbyView(session);
  const msg = await interaction.reply({ embeds: view.embeds, components: view.components, fetchReply: true });
  session.messageId = msg.id;
  activeLobbies.set(id, session);
  channelToLobby.set(interaction.channelId, id);
}

/** Allows users to type `-j` in chat to join an active Duel Lobby in the channel. */
export async function handleDuelJoinMessage(message: Message, ctx: BotContext): Promise<void> {
  if (message.content.trim().toLowerCase() !== "-j") return;
  const lobbyId = channelToLobby.get(message.channelId);
  if (!lobbyId) return;
  const session = activeLobbies.get(lobbyId);
  if (!session || session.status !== "LOBBY") return;

  const res = await addParticipantToLobby(ctx, session, message.author.id, message.author.username);
  if (!res.joined) return;

  if (res.full) {
    session.status = "DRAFTING";
    await advanceDraftRound(ctx, session, 0);
  } else {
    await updateLobbyMessage(ctx, session, buildLobbyView(session));
  }
}

/** Handles Lobby Join/Start/Cancel and 10s Draft Voting buttons. */
export async function handleDuelLobbyButton(
  interaction: ButtonInteraction,
  ctx: BotContext,
): Promise<boolean> {
  if (!interaction.customId.startsWith("football:duellobby:")) return false;
  const [, , action, lobbyId, roundStr, idxStr] = interaction.customId.split(":");
  const session = lobbyId ? activeLobbies.get(lobbyId) : undefined;
  if (!session) {
    await interaction.reply({ content: "⏱️ This duel lobby has ended.", ephemeral: true });
    return true;
  }
  session.userHooks?.set(interaction.user.id, interaction);

  if (action === "cancel") {
    if (interaction.user.id !== session.hostId) {
      await interaction.reply({ content: "❌ Only the lobby host can cancel.", ephemeral: true });
      return true;
    }
    if (session.currentRound?.timer) clearTimeout(session.currentRound.timer);
    session.status = "FINISHED";
    activeLobbies.delete(session.id);
    channelToLobby.delete(session.channelId);
    await interaction.update({ content: "❌ Duel lobby cancelled.", embeds: [], components: [] });
    return true;
  }

  if (action === "join") {
    const res = await addParticipantToLobby(ctx, session, interaction.user.id, interaction.user.username);
    if (!res.joined) {
      await interaction.reply({ content: res.msg, ephemeral: true });
      return true;
    }
    if (res.full) {
      session.status = "DRAFTING";
      await interaction.deferUpdate();
      await advanceDraftRound(ctx, session, 0);
    } else {
      await interaction.update(buildLobbyView(session));
    }
    return true;
  }

  if (action === "start") {
    if (interaction.user.id !== session.hostId) {
      await interaction.reply({ content: "❌ Only the lobby host can start early.", ephemeral: true });
      return true;
    }
    session.status = "DRAFTING";
    await interaction.deferUpdate();
    await advanceDraftRound(ctx, session, 0);
    return true;
  }

  if (action === "vote") {
    const round = session.currentRound;
    const roundIdx = Number.parseInt(roundStr ?? "-1", 10);
    const choiceIdx = Number.parseInt(idxStr ?? "0", 10);
    if (!round || round.roundIndex !== roundIdx || round.locked) {
      await interaction.reply({ content: "⏱️ That pick round already closed!", ephemeral: true });
      return true;
    }

    const isHome = session.homeTeam.some((m) => m.userId === interaction.user.id);
    const isAway = session.awayTeam.some((m) => m.userId === interaction.user.id);
    if (!isHome && !isAway) {
      await interaction.reply({ content: "❌ Only joined players can vote in this draft.", ephemeral: true });
      return true;
    }

    if (isHome) round.homeVotes.set(interaction.user.id, choiceIdx);
    else round.awayVotes.set(interaction.user.id, choiceIdx);

    const allHumansVoted =
      round.homeVotes.size >= session.homeTeam.length &&
      round.awayVotes.size >= session.awayTeam.length;

    await interaction.update(buildDraftRoundView(session, round));
    if (allHumansVoted) {
      await finalizeRound(ctx, session, roundIdx);
    }
    return true;
  }

  return false;
}
