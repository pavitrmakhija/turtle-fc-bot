import crypto from "node:crypto";
import type { ButtonInteraction, ChatInputCommandInteraction } from "discord.js";
import type { BotContext } from "../../core/types.js";
import { ensureUser } from "../../core/user-service.js";
import { awardMatchCoins } from "../football/shop.js";
import { recordTaskEvent } from "../football/tasks.js";
import { buildTacticsMatchView } from "./embeds.js";
import {
  BUILDUP_OPTIONS,
  DEFENSE_OPTIONS,
  KEEPER_OPTIONS,
  SHOT_OPTIONS,
  collectEarnedBadges,
  computeEloDelta,
  pickRandomAction,
  resolveTacticsPhase,
  type PitchStar,
  type TacticsMatchState,
  type TacticsSide,
} from "./engine.js";

const MATCH_TTL_SECONDS = 900;

const DEFAULT_STARS = {
  fwd: { name: "Mbappé", overall: 92, exactPos: "ST", playStyle: "Quick Step", trait: "Speed Dribbler", pac: 97, sho: 90, pas: 82, dri: 93, def: 38 },
  mid: { name: "Bellingham", overall: 90, exactPos: "CAM", playStyle: "Clinical Finisher", trait: "Playmaker", pac: 82, sho: 87, pas: 85, dri: 90, def: 78 },
  def: { name: "Van Dijk", overall: 90, exactPos: "CB", playStyle: "Anticipate", trait: "Power Header", pac: 79, sho: 60, pas: 74, dri: 72, def: 90 },
  gk: { name: "Courtois", overall: 90, exactPos: "GK", playStyle: "Reflex Keeper", trait: "One-on-One Keeper", pac: 60, sho: 45, pas: 76, dri: 68, def: 89 },
};

const AI_STARS = {
  fwd: { name: "Yamal", overall: 90, exactPos: "RW", playStyle: "Finesse Expert", trait: "Finesse Shot", pac: 89, sho: 83, pas: 86, dri: 93, def: 38 },
  mid: { name: "Pedri", overall: 89, exactPos: "CM", playStyle: "Tiki-Taka", trait: "Playmaker", pac: 79, sho: 73, pas: 88, dri: 91, def: 74 },
  def: { name: "Saliba", overall: 88, exactPos: "CB", playStyle: "Anticipate", trait: "Dive Into Tackles", pac: 83, sho: 45, pas: 73, dri: 74, def: 89 },
  gk: { name: "Alisson", overall: 89, exactPos: "GK", playStyle: "Reflex Keeper", trait: "Sweeper Keeper", pac: 62, sho: 44, pas: 82, dri: 70, def: 88 },
};

function matchStoreKey(matchId: string): string {
  return `turtle:tactics:match:${matchId}`;
}

async function loadSquadStars(ctx: BotContext, userId: string): Promise<TacticsSide["stars"]> {
  const squad = await ctx.prisma.draftSquad.findUnique({
    where: { userId },
    include: { slots: { include: { userPlayer: { include: { player: true } } } } },
  });
  if (!squad || squad.slots.length === 0) return DEFAULT_STARS;

  const pickBest = (pos: "FWD" | "MID" | "DEF" | "GK", fallback: PitchStar): PitchStar => {
    const matches = squad.slots
      .map((s) => s.userPlayer.player)
      .filter((p) => p.position === pos)
      .sort((a, b) => b.overall - a.overall);
    const p = matches[0];
    if (!p) return fallback;
    return {
      name: p.shortName,
      overall: p.overall,
      exactPos: p.exactPos,
      playStyle: p.playStyle,
      trait: p.trait,
      pac: p.pac,
      sho: p.sho,
      pas: p.pas,
      dri: p.dri,
      def: p.def,
    };
  };

  return {
    fwd: pickBest("FWD", DEFAULT_STARS.fwd),
    mid: pickBest("MID", DEFAULT_STARS.mid),
    def: pickBest("DEF", DEFAULT_STARS.def),
    gk: pickBest("GK", DEFAULT_STARS.gk),
  };
}

async function persistFinishedMatch(
  ctx: BotContext,
  state: TacticsMatchState,
): Promise<string> {
  const homeResult: 0 | 0.5 | 1 =
    state.home.score > state.away.score ? 1 : state.home.score < state.away.score ? 0 : 0.5;
  const awayResult: 0 | 0.5 | 1 = homeResult === 1 ? 0 : homeResult === 0 ? 1 : 0.5;

  const homeDb = await ctx.prisma.user.findUniqueOrThrow({ where: { id: state.home.userId } });

  if (state.away.isAi) {
    const delta = homeResult === 1 ? 8 : homeResult === 0 ? -4 : 2;
    const nextBadges = collectEarnedBadges(homeDb.badges, {
      won: homeResult === 1,
      goalsScored: state.home.score,
      goalsConceded: state.away.score,
      beatAi: true,
      usedPowerPlayGoal: state.home.usedPowerPlayGoal,
    });
    await ctx.prisma.user.update({
      where: { id: homeDb.id },
      data: {
        tacticsWins: { increment: homeResult === 1 ? 1 : 0 },
        tacticsDraws: { increment: homeResult === 0.5 ? 1 : 0 },
        tacticsLosses: { increment: homeResult === 0 ? 1 : 0 },
        tacticsRating: Math.max(400, homeDb.tacticsRating + delta),
        badges: nextBadges,
      },
    });
    await awardMatchCoins(ctx, homeDb.id, homeResult === 1);
    await recordTaskEvent(ctx.prisma, homeDb.id, "match");
    return `📊 **ELO:** ${state.home.clubName} (${delta >= 0 ? "+" : ""}${delta}) • 🪙 \`+${homeResult === 1 ? 150 : 60} Coins\``;
  }

  const awayDb = await ctx.prisma.user.findUniqueOrThrow({ where: { id: state.away.userId } });
  const deltaHome = computeEloDelta(homeDb.tacticsRating, awayDb.tacticsRating, homeResult);
  const deltaAway = computeEloDelta(awayDb.tacticsRating, homeDb.tacticsRating, awayResult);

  await ctx.prisma.$transaction([
    ctx.prisma.user.update({
      where: { id: homeDb.id },
      data: {
        tacticsWins: { increment: homeResult === 1 ? 1 : 0 },
        tacticsDraws: { increment: homeResult === 0.5 ? 1 : 0 },
        tacticsLosses: { increment: homeResult === 0 ? 1 : 0 },
        tacticsRating: Math.max(400, homeDb.tacticsRating + deltaHome),
        badges: collectEarnedBadges(homeDb.badges, {
          won: homeResult === 1,
          goalsScored: state.home.score,
          goalsConceded: state.away.score,
          beatAi: false,
          usedPowerPlayGoal: state.home.usedPowerPlayGoal,
        }),
      },
    }),
    ctx.prisma.user.update({
      where: { id: awayDb.id },
      data: {
        tacticsWins: { increment: awayResult === 1 ? 1 : 0 },
        tacticsDraws: { increment: awayResult === 0.5 ? 1 : 0 },
        tacticsLosses: { increment: awayResult === 0 ? 1 : 0 },
        tacticsRating: Math.max(400, awayDb.tacticsRating + deltaAway),
        badges: collectEarnedBadges(awayDb.badges, {
          won: awayResult === 1,
          goalsScored: state.away.score,
          goalsConceded: state.home.score,
          beatAi: false,
          usedPowerPlayGoal: state.away.usedPowerPlayGoal,
        }),
      },
    }),
  ]);

  await Promise.all([
    awardMatchCoins(ctx, homeDb.id, homeResult === 1),
    awardMatchCoins(ctx, awayDb.id, awayResult === 1),
    recordTaskEvent(ctx.prisma, homeDb.id, "match"),
    recordTaskEvent(ctx.prisma, awayDb.id, "match"),
  ]);

  return `📊 **ELO:** ${state.home.clubName} (${deltaHome >= 0 ? "+" : ""}${deltaHome}) | ${state.away.clubName} (${deltaAway >= 0 ? "+" : ""}${deltaAway})`;
}

/** Starts a live EA FC 26-inspired Turtle Tactics match (PvP or Solo vs Coach Shell AI). */
export async function startTacticsMatch(
  interaction: ChatInputCommandInteraction,
  ctx: BotContext,
): Promise<void> {
  if (!interaction.guild) {
    await interaction.reply({ content: "Tactics matches can only be played in a server.", ephemeral: true });
    return;
  }

  const opponent = interaction.options.getUser("opponent");
  const rounds = interaction.options.getInteger("rounds") ?? 6;
  const isAi = !opponent || opponent.id === ctx.client.user?.id;

  if (opponent && !isAi && (opponent.bot || opponent.id === interaction.user.id)) {
    await interaction.reply({
      content: "❌ Pick another human user, or omit `opponent` to play solo vs **Coach Shell AI**!",
      ephemeral: true,
    });
    return;
  }

  await interaction.deferReply();

  const homeUser = await ensureUser(ctx.prisma, interaction.user.id, interaction.user.username);
  const homeStars = await loadSquadStars(ctx, interaction.user.id);

  const home: TacticsSide = {
    userId: interaction.user.id,
    username: interaction.user.username,
    clubName: homeUser.clubName || `${interaction.user.username} FC`,
    isAi: false,
    stars: homeStars,
    score: 0,
    shots: 0,
    shotsOnTarget: 0,
    saves: 0,
    corners: 0,
    yellowCards: 0,
    xg: 0,
    stamina: 100,
    momentum: 0,
    usedPowerPlayGoal: false,
  };

  let away: TacticsSide;
  if (isAi) {
    away = {
      userId: "COACH_SHELL_AI",
      username: "Coach Shell",
      clubName: "Shell AI FC",
      isAi: true,
      stars: AI_STARS,
      score: 0,
      shots: 0,
      shotsOnTarget: 0,
      saves: 0,
      corners: 0,
      yellowCards: 0,
      xg: 0,
      stamina: 100,
      momentum: 0,
      usedPowerPlayGoal: false,
    };
  } else {
    const awayUser = await ensureUser(ctx.prisma, opponent.id, opponent.username);
    const awayStars = await loadSquadStars(ctx, opponent.id);
    away = {
      userId: opponent.id,
      username: opponent.username,
      clubName: awayUser.clubName || `${opponent.username} FC`,
      isAi: false,
      stars: awayStars,
      score: 0,
      shots: 0,
      shotsOnTarget: 0,
      saves: 0,
      corners: 0,
      yellowCards: 0,
      xg: 0,
      stamina: 100,
      momentum: 0,
      usedPowerPlayGoal: false,
    };
  }

  const state: TacticsMatchState = {
    id: crypto.randomBytes(5).toString("hex"),
    guildId: interaction.guild.id,
    channelId: interaction.channelId,
    home,
    away,
    possession: "HOME",
    phase: "BUILD_UP",
    turn: 1,
    maxTurns: rounds,
    minute: 5,
    homePossTicks: 1,
    awayPossTicks: 0,
    lastGifKey: "kickoff",
    pendingPicks: {},
    log: [],
  };

  const view = buildTacticsMatchView(state);
  const msg = await interaction.editReply({
    content: isAi
      ? `🤖 **Kickoff!** ${home.clubName} vs **Shell AI FC**`
      : `⚡ <@${away.userId}>, **${home.clubName}** challenged you to **Turtle Tactics**!`,
    embeds: [view.embed],
    components: view.components,
  });

  state.messageId = msg.id;
  await ctx.store.set(matchStoreKey(state.id), JSON.stringify(state), MATCH_TTL_SECONDS);
}

/** Handles EA FC 26 tactical pick and forfeit buttons on active Tactics matches. */
export async function handleTacticsButton(
  interaction: ButtonInteraction,
  ctx: BotContext,
): Promise<boolean> {
  if (!interaction.customId.startsWith("tactics:match:")) return false;
  const [, , roleOrAction, matchId, actionVal] = interaction.customId.split(":");
  if (!matchId) return true;

  const raw = await ctx.store.get(matchStoreKey(matchId));
  if (!raw) {
    await interaction.reply({ content: "⏱️ This Tactics match has expired.", ephemeral: true });
    return true;
  }

  const state = JSON.parse(raw) as TacticsMatchState;
  const uid = interaction.user.id;
  const sideKey = uid === state.home.userId ? "HOME" : uid === state.away.userId ? "AWAY" : null;
  if (!sideKey) {
    await interaction.reply({ content: "❌ Only the match players can control tactics.", ephemeral: true });
    return true;
  }

  if (state.phase === "FINISHED") {
    await interaction.reply({ content: "This match is already finished.", ephemeral: true });
    return true;
  }

  if (roleOrAction === "forfeit") {
    state.phase = "FINISHED";
    state.minute = 90;
    const winner = sideKey === "HOME" ? state.away : state.home;
    const loser = sideKey === "HOME" ? state.home : state.away;
    if (winner.score <= loser.score) winner.score = loser.score + 1;
    state.log.push(`🏳️ **${loser.clubName}** forfeited the match.`);
    state.log.push(await persistFinishedMatch(ctx, state));
    await ctx.store.del(matchStoreKey(matchId));
    const view = buildTacticsMatchView(state);
    await interaction.update({ embeds: [view.embed], components: view.components });
    return true;
  }

  if (roleOrAction === "atk" || roleOrAction === "def") {
    const isAttacker = sideKey === state.possession;
    if (roleOrAction === "atk" && !isAttacker) {
      await interaction.reply({ content: "🛡️ You're **defending** this turn — use the defense/GK buttons!", ephemeral: true });
      return true;
    }
    if (roleOrAction === "def" && isAttacker) {
      await interaction.reply({ content: "⚔️ You're **attacking** this turn — use the attack/shot buttons!", ephemeral: true });
      return true;
    }

    state.pendingPicks[sideKey] = actionVal ?? "through";

    if (state.away.isAi) {
      const aiIsAttacking = state.possession === "AWAY";
      state.pendingPicks.AWAY =
        state.phase === "BUILD_UP"
          ? pickRandomAction(aiIsAttacking ? BUILDUP_OPTIONS : DEFENSE_OPTIONS)
          : pickRandomAction(aiIsAttacking ? SHOT_OPTIONS : KEEPER_OPTIONS);
    }

    if (state.pendingPicks.HOME && state.pendingPicks.AWAY) {
      const result = resolveTacticsPhase(state, state.pendingPicks.HOME, state.pendingPicks.AWAY);
      if (result.finished) {
        state.log.push(await persistFinishedMatch(ctx, state));
        await ctx.store.del(matchStoreKey(matchId));
      } else {
        await ctx.store.set(matchStoreKey(matchId), JSON.stringify(state), MATCH_TTL_SECONDS);
      }
      const view = buildTacticsMatchView(state);
      await interaction.update({ embeds: [view.embed], components: view.components });
      return true;
    }

    await ctx.store.set(matchStoreKey(matchId), JSON.stringify(state), MATCH_TTL_SECONDS);
    const view = buildTacticsMatchView(state);
    await interaction.update({ embeds: [view.embed], components: view.components });
    return true;
  }

  return false;
}
