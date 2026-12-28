/**
 * Handlers for /fmatch *, /football circuit, and interactive match/circuit buttons.
 * Pending H2H choices are ALWAYS acknowledged ephemerally and never revealed until both lock.
 */

import crypto from "node:crypto";
import {
  ActionRowBuilder,
  EmbedBuilder,
  StringSelectMenuBuilder,
  type ButtonInteraction,
  type ChatInputCommandInteraction,
  type StringSelectMenuInteraction,
} from "discord.js";
import { getOwnedCardViews } from "../club-service.js";
import {
  appendSuddenDeathRound,
  circuitConversionRate,
  initCircuitRun,
  resolveCircuitStep,
  type CircuitAction,
  type CircuitRunState,
} from "../circuit-engine.js";
import { joinMatchmakingQueue } from "../competitive-service.js";
import { buildCircuitView, buildLiveMatchView } from "../embeds.js";
import { PVE_CPU_CLUBS } from "../events-pve-service.js";
import type { LiveMatchState, ManagerDilemmaChoice, PenaltyDir } from "../match-engine.js";
import {
  createFootballMatch,
  submitManagerDilemma,
  submitMatchDecision,
  submitMatchSubstitution,
  submitPenaltyChoice,
} from "../match-service.js";
import type { FootballRepository } from "../repository.js";
import { randomSeed } from "../rng.js";
import { respond } from "./reply.js";

interface CircuitSession {
  ownerId: string;
  run: CircuitRunState;
  strikerStats: { sho: number; dri: number; pas: number; pac: number };
  h2hKey?: string;
  expiresAt: number;
}
const activeCircuits = new Map<string, CircuitSession>();
const h2hCircuits = new Map<string, { homeId: string; awayId: string; homeRun?: CircuitRunState; awayRun?: CircuitRunState }>();

export async function handleMatchGroup(
  sub: string,
  interaction: ChatInputCommandInteraction,
  repo: FootballRepository,
): Promise<void> {
  const guildId = interaction.guildId ?? "dm";
  const userId = interaction.user.id;

  if (sub === "cpu") {
    const tier = interaction.options.getString("tier") ?? "training_xi";
    const cpu = PVE_CPU_CLUBS.find((c) => c.key === tier) ?? PVE_CPU_CLUBS[0]!;
    const res = await createFootballMatch(repo, {
      guildId, channelId: interaction.channelId, mode: "CPU", homeUserId: userId,
      cpuOpponent: { key: cpu.key, name: cpu.name, ovr: cpu.ovr, tactics: cpu.tactics },
    });
    if (!res.ok || !res.data) {
      await respond(interaction, { content: `❌ ${res.error}`, ephemeral: true });
      return;
    }
    const view = buildLiveMatchView(res.data, res.data.stateJson as LiveMatchState);
    await respond(interaction, { embeds: [view.embed], components: view.components });
    return;
  }

  if (sub === "challenge" || sub === "friendly") {
    const opp = interaction.options.getUser("opponent", true);
    const res = await createFootballMatch(repo, {
      guildId, channelId: interaction.channelId,
      mode: sub === "friendly" ? "FRIENDLY" : "CHALLENGE",
      homeUserId: userId, awayUserId: opp.id,
      knockout: sub === "challenge",
    });
    if (!res.ok || !res.data) {
      await respond(interaction, { content: `❌ ${res.error}`, ephemeral: true });
      return;
    }
    const view = buildLiveMatchView(res.data, res.data.stateJson as LiveMatchState);
    await respond(interaction, {
      content: `<@${userId}> vs <@${opp.id}> — Lock your private decisions below!`,
      embeds: [view.embed],
      components: view.components,
    });
    return;
  }

  if (sub === "ranked") {
    const res = await joinMatchmakingQueue(repo, guildId, userId, "RANKED");
    if (!res.ok || !res.data) {
      await respond(interaction, { content: `❌ ${res.error}`, ephemeral: true });
      return;
    }
    if (res.data.matched && res.data.opponentUserId) {
      const mRes = await createFootballMatch(repo, {
        guildId, channelId: interaction.channelId, mode: "RANKED",
        homeUserId: userId, awayUserId: res.data.opponentUserId,
      });
      if (!mRes.ok || !mRes.data) {
        await respond(interaction, { content: `❌ ${mRes.error}`, ephemeral: true });
        return;
      }
      const view = buildLiveMatchView(mRes.data, mRes.data.stateJson as LiveMatchState);
      await respond(interaction, {
        content: `🔥 **Ranked Match Found!** <@${userId}> vs <@${res.data.opponentUserId}>`,
        embeds: [view.embed],
        components: view.components,
      });
      return;
    }
    await respond(interaction, { content: `⏳ Queued for Ranked H2H (\`${res.data.queueSize}\` waiting). ${res.data.offerCpuLabel ?? ""}`, ephemeral: true });
    return;
  }

  if (sub === "status") {
    const active = (await repo.listActiveMatches(guildId)).filter((m) => m.homeUserId === userId || m.awayUserId === userId);
    if (active.length === 0) {
      await respond(interaction, { content: "No active matches right now. Start one with `/fmatch cpu`!", ephemeral: true });
      return;
    }
    const first = active[0]!;
    const view = buildLiveMatchView(first, first.stateJson as LiveMatchState);
    await respond(interaction, { embeds: [view.embed], components: view.components, ephemeral: true });
  }
}

function topAttackerStats(owned: Awaited<ReturnType<typeof getOwnedCardViews>>) {
  const topFwd = [...owned]
    .filter((c) => c.template.primaryPos !== "GK")
    .sort((a, b) => (b.effectiveStats.sho ?? 0) - (a.effectiveStats.sho ?? 0))[0];
  return topFwd
    ? {
        sho: topFwd.effectiveStats.sho ?? 68,
        dri: topFwd.effectiveStats.dri ?? 68,
        pas: topFwd.effectiveStats.pas ?? 64,
        pac: topFwd.effectiveStats.pac ?? 68,
      }
    : { sho: 68, dri: 68, pas: 64, pac: 68 };
}

export async function handleCircuitCommand(interaction: ChatInputCommandInteraction, repo: FootballRepository): Promise<void> {
  const userId = interaction.user.id;
  const opp = interaction.options.getUser("opponent");
  const club = await repo.getClub(userId);
  if (!club) {
    await respond(interaction, { content: "❌ Found a club first with `/football start`!", ephemeral: true });
    return;
  }

  const seed = randomSeed();
  if (opp) {
    if (opp.id === userId || opp.bot) {
      await respond(interaction, { content: "❌ Pick a human manager to challenge!", ephemeral: true });
      return;
    }
    const oppClub = await repo.getClub(opp.id);
    if (!oppClub) {
      await respond(interaction, { content: `❌ **${opp.username}** hasn't founded a club yet.`, ephemeral: true });
      return;
    }
    const [ownA, ownB] = await Promise.all([getOwnedCardViews(repo, userId), getOwnedCardViews(repo, opp.id)]);
    const h2hKey = crypto.randomBytes(4).toString("hex");
    h2hCircuits.set(h2hKey, { homeId: userId, awayId: opp.id });
    const runA = initCircuitRun(seed, 5);
    const runB = initCircuitRun(seed, 5);
    const idA = `${h2hKey}_h`;
    const idB = `${h2hKey}_a`;
    activeCircuits.set(idA, { ownerId: userId, run: runA, strikerStats: topAttackerStats(ownA), h2hKey, expiresAt: Date.now() + 15 * 60_000 });
    activeCircuits.set(idB, { ownerId: opp.id, run: runB, strikerStats: topAttackerStats(ownB), h2hKey, expiresAt: Date.now() + 15 * 60_000 });
    const vA = buildCircuitView(userId, idA, runA);
    const vB = buildCircuitView(opp.id, idB, runB);
    await respond(interaction, { content: `⚡ **H2H Chance Circuit!** <@${userId}> vs <@${opp.id}> — same 10 scenarios!`, embeds: [vA.embed], components: vA.components });
    await interaction.followUp({ content: `<@${opp.id}>'s Circuit Board:`, embeds: [vB.embed], components: vB.components });
    return;
  }

  const runId = crypto.randomBytes(4).toString("hex");
  const run = initCircuitRun(seed, 5);
  activeCircuits.set(runId, { ownerId: userId, run, strikerStats: topAttackerStats(await getOwnedCardViews(repo, userId)), expiresAt: Date.now() + 15 * 60_000 });
  const view = buildCircuitView(userId, runId, run);
  await respond(interaction, { embeds: [view.embed], components: view.components });
}

function buildReportEmbed(state: LiveMatchState, r: NonNullable<Awaited<ReturnType<typeof submitMatchDecision>>["data"]>["report"]) {
  if (!r) return null;
  return new EmbedBuilder()
    .setTitle(`🏁 Full Time Report — ${state.home.teamName} ${r.scoreline} ${state.away.teamName}`)
    .setColor(0xfacc15)
    .addFields(
      { name: "Possession", value: `\`${r.homePossession}% - ${r.awayPossession}%\``, inline: true },
      { name: "Shots (On Target)", value: `\`${r.homeShots}(${r.homeOnTarget}) - ${r.awayShots}(${r.awayOnTarget})\``, inline: true },
      { name: "Saves / Subs", value: `\`${r.homeSaves}/${r.homeSubs} - ${r.awaySaves}/${r.awaySubs}\``, inline: true },
      { name: "MOTM", value: r.motm ? `**${r.motm.name}** (\`${r.motm.rating}\` • ${r.motm.goals}G ${r.motm.assists}A)` : "—", inline: false },
      { name: "Goals", value: r.goalscorers.join(", ") || "*Goalless tactical battle*", inline: false },
    );
}

/** Handles interactive buttons for live matches (`fbu:m:*`), dilemmas (`fbu:md:*`), penalties (`fbu:mp:*`), subs (`fbu:msub:*`), and Circuit (`fbu:cc:*`). */
export async function handleMatchOrCircuitButton(interaction: ButtonInteraction, repo: FootballRepository): Promise<boolean> {
  const id = interaction.customId;

  if (id.startsWith("fbu:msub:")) {
    const matchId = id.slice("fbu:msub:".length);
    const match = await repo.getMatch(matchId);
    if (!match || match.status === "FINISHED") {
      await interaction.reply({ content: "❌ Match is not active.", ephemeral: true });
      return true;
    }
    const sideKey = interaction.user.id === match.homeUserId ? "HOME" : interaction.user.id === match.awayUserId ? "AWAY" : null;
    if (!sideKey) {
      await interaction.reply({ content: "❌ You are not managing either club in this match.", ephemeral: true });
      return true;
    }
    const state = match.stateJson as LiveMatchState;
    const mySide = sideKey === "HOME" ? state.home : state.away;
    if (mySide.subsUsed >= 5 || mySide.bench.length === 0) {
      await interaction.reply({ content: "❌ No substitutions remaining.", ephemeral: true });
      return true;
    }
    const tiredOutfield = [...mySide.starters].filter((p) => p.roleGroup !== "GK").sort((a, b) => a.stamina - b.stamina);
    const options = mySide.bench.slice(0, 5).map((b, idx) => {
      const targetOut = tiredOutfield[Math.min(idx, Math.max(0, tiredOutfield.length - 1))] ?? mySide.starters[0]!;
      return {
        label: `In: ${b.name} (${b.effectiveOvr} ${b.primaryPos})`,
        description: `Replaces ${targetOut.name} (${Math.round(targetOut.stamina)}% stamina)`,
        value: `${targetOut.cardId}:${b.cardId}`,
      };
    });
    const row = new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
      new StringSelectMenuBuilder().setCustomId(`fbu:msubsel:${matchId}`).setPlaceholder("Pick bench replacement...").addOptions(options),
    );
    await interaction.reply({ content: `🔄 **Make Substitution** (${5 - mySide.subsUsed} left):`, components: [row], ephemeral: true });
    return true;
  }

  if (id.startsWith("fbu:mp:")) {
    const [, , matchId, dir] = id.split(":");
    const res = await submitPenaltyChoice(repo, matchId!, interaction.user.id, dir as PenaltyDir);
    if (!res.ok || !res.data) {
      await interaction.reply({ content: `❌ ${res.error}`, ephemeral: true });
      return true;
    }
    if (!res.data.resolved) {
      await interaction.reply({ content: "🔒 Penalty choice locked privately! Waiting for opponent...", ephemeral: true });
      return true;
    }
    const state = res.data.match.stateJson as LiveMatchState;
    const view = buildLiveMatchView(res.data.match, state);
    const rep = res.data.report ? buildReportEmbed(state, res.data.report) : null;
    await interaction.update({ embeds: rep ? [view.embed, rep] : [view.embed], components: view.components });
    return true;
  }

  if (id.startsWith("fbu:md:")) {
    const [, , matchId, choice] = id.split(":");
    const res = await submitManagerDilemma(repo, matchId!, interaction.user.id, choice as ManagerDilemmaChoice);
    if (!res.ok || !res.data) {
      await interaction.reply({ content: `❌ ${res.error}`, ephemeral: true });
      return true;
    }
    const view = buildLiveMatchView(res.data.match, res.data.match.stateJson as LiveMatchState);
    await interaction.update({ content: res.data.line, embeds: [view.embed], components: view.components });
    return true;
  }

  if (id.startsWith("fbu:m:")) {
    const [, , matchId, action] = id.split(":");
    const res = await submitMatchDecision(repo, matchId!, interaction.user.id, action!);
    if (!res.ok || !res.data) {
      await interaction.reply({ content: `❌ ${res.error}`, ephemeral: true });
      return true;
    }
    if (!res.data.resolved) {
      await interaction.reply({ content: "🔒 Decision locked privately! Waiting for your opponent...", ephemeral: true });
      return true;
    }
    const state = res.data.match.stateJson as LiveMatchState;
    const view = buildLiveMatchView(res.data.match, state);
    const rep = res.data.report ? buildReportEmbed(state, res.data.report) : null;
    await interaction.update({ embeds: rep ? [view.embed, rep] : [view.embed], components: rep ? [] : view.components });
    return true;
  }

  if (id.startsWith("fbu:cc:")) {
    const [, , ownerId, runId, action] = id.split(":");
    if (interaction.user.id !== ownerId) {
      await interaction.reply({ content: "Start your own run with `/football circuit`!", ephemeral: true });
      return true;
    }
    const session = activeCircuits.get(runId!);
    if (!session || session.expiresAt < Date.now()) {
      await interaction.reply({ content: "⏱️ This Chance Circuit expired. Launch a new one with `/football circuit`!", ephemeral: true });
      return true;
    }
    resolveCircuitStep(session.run, action as CircuitAction, session.strikerStats);

    let extraNotice = "";
    if (session.run.finished && session.h2hKey) {
      const h2h = h2hCircuits.get(session.h2hKey);
      if (h2h) {
        if (ownerId === h2h.homeId) h2h.homeRun = session.run;
        else h2h.awayRun = session.run;
        if (h2h.homeRun && h2h.awayRun) {
          if (h2h.homeRun.goals === h2h.awayRun.goals) {
            appendSuddenDeathRound(h2h.homeRun);
            appendSuddenDeathRound(h2h.awayRun);
            extraNotice = "⚡ **TIED! Sudden Death Round unlocked for both managers!**";
          } else {
            const winId = h2h.homeRun.goals > h2h.awayRun.goals ? h2h.homeId : h2h.awayId;
            await repo.applyWalletDelta(winId, { COINS: 180, STARS: 1 }, "H2H_CIRCUIT_WIN", session.h2hKey);
            h2hCircuits.delete(session.h2hKey);
            extraNotice = `🏆 <@${winId}> wins the H2H Chance Circuit (${h2h.homeRun.goals}–${h2h.awayRun.goals})! (+180 Coins, +1 Star)`;
          }
        }
      }
    }

    const view = buildCircuitView(ownerId, runId!, session.run);
    if (session.run.finished) {
      activeCircuits.delete(runId!);
      const club = await repo.getClub(ownerId);
      if (club) {
        const rewardCoins = 80 + session.run.goals * 35;
        await repo.applyWalletDelta(ownerId, { COINS: rewardCoins, TRAINING_XP: 60 + session.run.goals * 15 }, "CHANCE_CIRCUIT", runId);
        await repo.updateClub(ownerId, {
          circuitGoals: club.circuitGoals + session.run.goals,
          circuitAttempts: club.circuitAttempts + session.run.attempts,
          circuitWins: club.circuitWins + (session.run.goals >= 6 ? 1 : 0),
        });
        if (session.run.goals >= 9) await repo.unlockAchievement(ownerId, "PERFECT_CIRCUIT");
      }
      view.embed.setFooter({ text: `Conversion: ${circuitConversionRate(session.run)}% • Reward granted!` });
    }
    await interaction.update({ ...(extraNotice ? { content: extraNotice } : {}), embeds: [view.embed], components: view.components });
    return true;
  }

  return false;
}

/** Handles ephemeral substitution dropdown selection (`fbu:msubsel:<matchId>`). */
export async function handleMatchSelect(interaction: StringSelectMenuInteraction, repo: FootballRepository): Promise<boolean> {
  if (!interaction.customId.startsWith("fbu:msubsel:")) return false;
  const matchId = interaction.customId.slice("fbu:msubsel:".length);
  const [outCardId, inCardId] = (interaction.values[0] ?? "").split(":");
  if (!outCardId || !inCardId) return true;
  const res = await submitMatchSubstitution(repo, matchId, interaction.user.id, outCardId, inCardId);
  if (!res.ok || !res.data) {
    await interaction.update({ content: `❌ ${res.error}`, components: [] });
    return true;
  }
  await interaction.update({ content: `${res.data.line}\n*(Applied cleanly for the remaining phases!)*`, components: [] });
  return true;
}
