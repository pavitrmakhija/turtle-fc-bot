/**
 * Handlers for /football match *, /football circuit, and interactive match/circuit buttons.
 * Pending H2H choices are ALWAYS acknowledged ephemerally and never revealed until both lock.
 */

import crypto from "node:crypto";
import { EmbedBuilder, type ButtonInteraction, type ChatInputCommandInteraction } from "discord.js";
import { getOwnedCardViews } from "../club-service.js";
import {
  circuitConversionRate,
  initCircuitRun,
  resolveCircuitStep,
  type CircuitAction,
  type CircuitRunState,
} from "../circuit-engine.js";
import { joinMatchmakingQueue } from "../competitive-service.js";
import { buildCircuitView, buildLiveMatchView } from "../embeds.js";
import { PVE_CPU_CLUBS } from "../events-pve-service.js";
import { buildMatchReport, type LiveMatchState, type ManagerDilemmaChoice } from "../match-engine.js";
import { createFootballMatch, submitManagerDilemma, submitMatchDecision } from "../match-service.js";
import type { FootballRepository } from "../repository.js";
import { randomSeed } from "../rng.js";

const activeCircuits = new Map<string, { ownerId: string; run: CircuitRunState; strikerStats: { sho: number; dri: number; pas: number; pac: number }; expiresAt: number }>();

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
      await interaction.reply({ content: `❌ ${res.error}`, ephemeral: true });
      return;
    }
    const view = buildLiveMatchView(res.data, res.data.stateJson as LiveMatchState);
    await interaction.reply({ embeds: [view.embed], components: view.components });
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
      await interaction.reply({ content: `❌ ${res.error}`, ephemeral: true });
      return;
    }
    const view = buildLiveMatchView(res.data, res.data.stateJson as LiveMatchState);
    await interaction.reply({
      content: `<@${userId}> vs <@${opp.id}> — Lock your private decisions below!`,
      embeds: [view.embed],
      components: view.components,
    });
    return;
  }

  if (sub === "ranked") {
    const res = await joinMatchmakingQueue(repo, guildId, userId, "RANKED");
    if (!res.ok || !res.data) {
      await interaction.reply({ content: `❌ ${res.error}`, ephemeral: true });
      return;
    }
    if (res.data.matched && res.data.opponentUserId) {
      const mRes = await createFootballMatch(repo, {
        guildId, channelId: interaction.channelId, mode: "RANKED",
        homeUserId: userId, awayUserId: res.data.opponentUserId,
      });
      if (!mRes.ok || !mRes.data) {
        await interaction.reply({ content: `❌ ${mRes.error}`, ephemeral: true });
        return;
      }
      const view = buildLiveMatchView(mRes.data, mRes.data.stateJson as LiveMatchState);
      await interaction.reply({
        content: `🔥 **Ranked Match Found!** <@${userId}> vs <@${res.data.opponentUserId}>`,
        embeds: [view.embed],
        components: view.components,
      });
      return;
    }
    await interaction.reply({ content: `⏳ Queued for Ranked H2H (\`${res.data.queueSize}\` waiting). ${res.data.offerCpuLabel ?? ""}`, ephemeral: true });
    return;
  }

  if (sub === "status") {
    const active = (await repo.listActiveMatches(guildId)).filter((m) => m.homeUserId === userId || m.awayUserId === userId);
    if (active.length === 0) {
      await interaction.reply({ content: "No active matches right now. Start one with `/football match cpu`!", ephemeral: true });
      return;
    }
    const first = active[0]!;
    const view = buildLiveMatchView(first, first.stateJson as LiveMatchState);
    await interaction.reply({ embeds: [view.embed], components: view.components, ephemeral: true });
  }
}

export async function handleCircuitCommand(interaction: ChatInputCommandInteraction, repo: FootballRepository): Promise<void> {
  const club = await repo.getClub(interaction.user.id);
  if (!club) {
    await interaction.reply({ content: "❌ Found a club first with `/football start`!", ephemeral: true });
    return;
  }
  const owned = await getOwnedCardViews(repo, interaction.user.id);
  const topFwd = owned.sort((a, b) => b.effectiveStats.sho - a.effectiveStats.sho)[0];
  const strikerStats = topFwd
    ? { sho: topFwd.effectiveStats.sho, dri: topFwd.effectiveStats.dri, pas: topFwd.effectiveStats.pas, pac: topFwd.effectiveStats.pac }
    : { sho: 68, dri: 68, pas: 64, pac: 68 };

  const runId = crypto.randomBytes(4).toString("hex");
  const run = initCircuitRun(randomSeed(), 5);
  activeCircuits.set(runId, { ownerId: interaction.user.id, run, strikerStats, expiresAt: Date.now() + 15 * 60_000 });
  const view = buildCircuitView(interaction.user.id, runId, run);
  await interaction.reply({ embeds: [view.embed], components: view.components });
}

/** Handles interactive buttons for live matches (`fbu:m:*`), dilemmas (`fbu:md:*`), and Chance Circuit (`fbu:cc:*`). */
export async function handleMatchOrCircuitButton(interaction: ButtonInteraction, repo: FootballRepository): Promise<boolean> {
  const id = interaction.customId;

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
    if (res.data.report) {
      const r = res.data.report;
      const reportEmbed = new EmbedBuilder()
        .setTitle(`🏁 Full Time Report — ${state.home.teamName} ${r.scoreline} ${state.away.teamName}`)
        .setColor(0xfacc15)
        .addFields(
          { name: "Possession", value: `\`${r.homePossession}% - ${r.awayPossession}%\``, inline: true },
          { name: "Shots (On Target)", value: `\`${r.homeShots}(${r.homeOnTarget}) - ${r.awayShots}(${r.awayOnTarget})\``, inline: true },
          { name: "Saves / Key Passes", value: `\`${r.homeSaves}/${r.homeKeyPasses} - ${r.awaySaves}/${r.awayKeyPasses}\``, inline: true },
          { name: "MOTM", value: r.motm ? `**${r.motm.name}** (\`${r.motm.rating}\` • ${r.motm.goals}G ${r.motm.assists}A)` : "—", inline: false },
          { name: "Goals", value: r.goalscorers.join(", ") || "*Goalless tactical battle*", inline: false },
        );
      await interaction.update({ embeds: [view.embed, reportEmbed], components: [] });
      return true;
    }
    await interaction.update({ embeds: [view.embed], components: view.components });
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
    await interaction.update({ embeds: [view.embed], components: view.components });
    return true;
  }

  return false;
}
