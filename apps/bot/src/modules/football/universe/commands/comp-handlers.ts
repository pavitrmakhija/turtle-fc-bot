/**
 * Handlers for /football events, tournament, leaderboard, and admin * controls.
 */

import { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, PermissionFlagsBits, type ChatInputCommandInteraction } from "discord.js";
import {
  createFootballTournament,
  getFootballLeaderboard,
  registerTournamentEntry,
  startTournament,
  type BracketPairing,
} from "../competitive-service.js";
import {
  adminConfigureSpawns,
  adminToggleEvent,
  adminToggleFeaturePause,
  isValidSpawnKind,
  seedDefaultEvents,
} from "../events-pve-service.js";
import { buildLiveMatchView } from "../embeds.js";
import type { LiveMatchState } from "../match-engine.js";
import { createFootballMatch } from "../match-service.js";
import type { FootballRepository } from "../repository.js";
import { buildSpawnHint, createSpawnInChannel } from "../spawn-service.js";
import type { FootballTournamentFormat } from "../types.js";
import { buildSpawnEmbedAndRow, invalidateSpawnCache } from "./interactions.js";
import { respond } from "./reply.js";

export async function handleCompetitiveSubcommand(
  sub: string,
  interaction: ChatInputCommandInteraction,
  repo: FootballRepository,
): Promise<void> {
  const guildId = interaction.guildId ?? "dm";

  if (sub === "events") {
    const events = await seedDefaultEvents(repo);
    const lines = events.map((e) => `${e.enabled ? "🟢" : "⚪"} **${e.name}** (\`${e.key}\`) — ${e.description}`);
    const embed = new EmbedBuilder().setTitle("🗓️ Football Events & Seasonal Circuits").setColor(0xa855f7).setDescription(lines.join("\n"));
    await respond(interaction,{ embeds: [embed] });
    return;
  }

  if (sub === "leaderboard") {
    const cat = (interaction.options.getString("category") as "rating" | "stars" | "tournaments" | "collection" | "level" | null) ?? "rating";
    const rows = await getFootballLeaderboard(repo, cat, 10);
    const labels = {
      rating: "Ranked Rating (MMR)",
      stars: "Seasonal Stars",
      tournaments: "Tournament Wins",
      collection: "Dex Collection %",
      level: "Club Level",
    };
    const embed = new EmbedBuilder()
      .setTitle(`🏆 Football Leaderboard — ${labels[cat]}`)
      .setColor(0xfacc15)
      .setDescription(
        rows.map((r) => `**${r.rank}.** ${r.badge} **${r.clubName}** — ${r.value}`).join("\n") || "*No ranked clubs yet!*",
      )
      .setFooter({ text: "Competitive rankings stay separate from store spending or coin wealth." });
    await respond(interaction,{ embeds: [embed] });
    return;
  }

  if (sub === "tournament") {
    const action = interaction.options.getString("action", true);
    if (action === "list") {
      const list = await repo.listTournaments(guildId);
      const embed = new EmbedBuilder()
        .setTitle("🏆 Server Tournaments")
        .setColor(0x22c55e)
        .setDescription(
          list.slice(0, 10).map((t) => `\`${t.id}\` **${t.name}** — ${t.format} • ${t.status} • \`${t.entries.length}/${t.maxParticipants}\``).join("\n") ||
            "*No tournaments yet. Create one with `/fmatch tournament action:create`!*",
        )
        .setFooter({ text: "System-funded prizes • Zero wagering or entry betting" });
      await respond(interaction,{ embeds: [embed] });
      return;
    }
    if (action === "create") {
      const name = interaction.options.getString("name") ?? "Turtle FC Open Cup";
      const format = (interaction.options.getString("format") as FootballTournamentFormat | null) ?? "SINGLE_ELIM";
      const maxOvr = interaction.options.getInteger("max_ovr") ?? null;
      const res = await createFootballTournament(repo, { guildId, createdBy: interaction.user.id, name, format, maxOvr });
      await respond(interaction,{ content: res.ok && res.data ? `🏆 Created **${res.data.name}** (\`${res.data.id}\`, ${res.data.format}${maxOvr ? `, Max ${maxOvr} OVR` : ""})!` : `❌ ${res.error}` });
      return;
    }
    const tId = interaction.options.getString("tournament_id") ?? "";
    if (!tId) {
      await respond(interaction,{ content: "❌ Provide `tournament_id`.", ephemeral: true });
      return;
    }
    if (action === "view") {
      const t = await repo.getTournament(tId);
      if (!t) {
        await respond(interaction,{ content: "❌ Tournament not found.", ephemeral: true });
        return;
      }
      const pairings = ((t.bracketJson as { pairings?: BracketPairing[] }).pairings ?? []);
      const lines = pairings.map((p) => {
        const resTag = p.winnerUserId ? ` → 🏆 <@${p.winnerUserId}> (${p.score ?? "Done"})` : " *(Pending)*";
        return `R${p.round} \`${p.matchId}\`: <@${p.homeUserId}> vs ${p.awayUserId ? `<@${p.awayUserId}>` : "*BYE*"}${resTag}`;
      });
      const embed = new EmbedBuilder()
        .setTitle(`🏆 ${t.name} (${t.status})`)
        .setColor(0xfacc15)
        .setDescription((lines.join("\n") || `*Entries (${t.entries.length}/${t.maxParticipants}): Waiting to start*`))
        .setFooter({ text: `Play your pairing with /fmatch tournament action:play tournament_id:${t.id}` });
      await respond(interaction,{ embeds: [embed] });
      return;
    }
    if (action === "play") {
      const t = await repo.getTournament(tId);
      if (!t || t.status !== "IN_PROGRESS") {
        await respond(interaction,{ content: "❌ Tournament is not in progress.", ephemeral: true });
        return;
      }
      const pairings = ((t.bracketJson as { pairings?: BracketPairing[] }).pairings ?? []);
      const uid = interaction.user.id;
      const myPairing = pairings.find((p) => !p.winnerUserId && p.awayUserId && (p.homeUserId === uid || p.awayUserId === uid));
      if (!myPairing || !myPairing.awayUserId) {
        await respond(interaction,{ content: "❌ You have no open scheduled matchup in this tournament right now.", ephemeral: true });
        return;
      }
      const res = await createFootballMatch(repo, {
        guildId, channelId: interaction.channelId, mode: "TOURNAMENT",
        homeUserId: myPairing.homeUserId, awayUserId: myPairing.awayUserId,
        knockout: true, tournamentMatchId: `${t.id}:${myPairing.matchId}`,
      });
      if (!res.ok || !res.data) {
        await respond(interaction,{ content: `❌ ${res.error}`, ephemeral: true });
        return;
      }
      const view = buildLiveMatchView(res.data, res.data.stateJson as LiveMatchState);
      await respond(interaction,{
        content: `🏆 **${t.name}** (\`${myPairing.matchId}\`) — <@${myPairing.homeUserId}> vs <@${myPairing.awayUserId}>`,
        embeds: [view.embed],
        components: view.components,
      });
      return;
    }
    if (action === "join") {
      const res = await registerTournamentEntry(repo, tId, interaction.user.id);
      await respond(interaction,{ content: res.ok ? `✅ Joined tournament \`${tId}\`!` : `❌ ${res.error}`, ephemeral: true });
      return;
    }
    if (action === "start") {
      const res = await startTournament(repo, tId);
      if (!res.ok || !res.data) {
        await respond(interaction,{ content: `❌ ${res.error}`, ephemeral: true });
        return;
      }
      const lines = res.data.pairings.map((p) => `\`${p.matchId}\` <@${p.homeUserId}> vs ${p.awayUserId ? `<@${p.awayUserId}>` : "*BYE*"}`);
      await respond(interaction,{ content: `🔥 **${res.data.tournament.name}** started!\n${lines.join("\n")}` });
    }
  }
}

export async function handleAdminGroup(
  sub: string,
  interaction: ChatInputCommandInteraction,
  repo: FootballRepository,
): Promise<void> {
  const isAdmin =
    Boolean(interaction.memberPermissions?.has(PermissionFlagsBits.Administrator)) ||
    Boolean(interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild));
  if (!isAdmin) {
    await respond(interaction,{ content: "🔒 Football admin controls require **Administrator** or **Manage Server** permission.", ephemeral: true });
    return;
  }
  const guildId = interaction.guildId ?? "dm";

  if (sub === "spawn_config") {
    const ch = interaction.options.getChannel("channel");
    const msgs = interaction.options.getInteger("messages") ?? undefined;
    const enabled = interaction.options.getBoolean("enabled") ?? undefined;
    const cur = await repo.getSpawnConfig(guildId);
    const channelIds = ch ? Array.from(new Set([...cur.channelIds, ch.id])) : cur.channelIds;
    const updated = await adminConfigureSpawns(repo, guildId, interaction.user.id, { channelIds, messagesPerSpawn: msgs, enabled });
    invalidateSpawnCache(guildId);
    await respond(interaction, {
      content: `✅ Spawn config saved: enabled=\`${updated.enabled}\`, messages=\`${updated.messagesPerSpawn}\`, channels=${updated.channelIds.length > 0 ? updated.channelIds.map((c) => `<#${c}>`).join(", ") : "*All*"}`,
      ephemeral: true,
    });
    return;
  }

  if (sub === "autospawn") {
    const ch = interaction.options.getChannel("channel");
    const interval = interaction.options.getInteger("interval_minutes") ?? 15;
    const enabled = interaction.options.getBoolean("enabled") ?? true;
    const targetChannelId = ch?.id ?? interaction.channelId;

    const updated = await adminConfigureSpawns(repo, guildId, interaction.user.id, {
      autoSpawnChannelId: enabled ? targetChannelId : null,
      autoSpawnIntervalMin: interval,
      autoSpawnEnabled: enabled,
      lastAutoSpawnAt: enabled ? new Date() : null,
    });
    invalidateSpawnCache(guildId);

    if (!enabled) {
      await respond(interaction, { content: "⏸️ Timed auto-spawning disabled for this server.", ephemeral: true });
      return;
    }

    const { template } = await createSpawnInChannel(repo, guildId, targetChannelId, "STANDARD");
    const payload = buildSpawnEmbedAndRow(template, updated.spawnTtlSec, targetChannelId, `Auto-Spawn (every ${updated.autoSpawnIntervalMin}m)`);
    const fetched = await interaction.client.channels.fetch(targetChannelId).catch(() => null);
    if (fetched && "send" in fetched && typeof fetched.send === "function") {
      await fetched.send(payload).catch(() => undefined);
    }

    await respond(interaction, {
      content: `✅ Timed auto-spawns enabled in <#${targetChannelId}> every **${updated.autoSpawnIntervalMin} minutes** (70% Silver / 25% Gold / 5% Icon). First card dropped!`,
      ephemeral: true,
    });
    return;
  }

  if (sub === "drop") {
    const rawKind = interaction.options.getString("kind") ?? "STANDARD";
    const kind = isValidSpawnKind(rawKind) ? rawKind : "STANDARD";
    const { spawn, template } = await createSpawnInChannel(repo, guildId, interaction.channelId, kind);
    const embed = new EmbedBuilder()
      .setTitle(`⚽ A ${kind} Footballer Has Appeared!`)
      .setColor(0x22c55e)
      .setDescription(`${buildSpawnHint(template, spawn.hintLevel)}\n\nClick **Claim** or run \`/football claim <name>\`!`)
      .setFooter({ text: `Spawn expires in ${Math.round((spawn.expiresAt.getTime() - Date.now()) / 1000)}s` });
    const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder().setCustomId(`fbu:sp:open:${interaction.channelId}`).setLabel("Claim Player").setEmoji("⚽").setStyle(ButtonStyle.Success),
      new ButtonBuilder().setCustomId(`fbu:sp:hint:${interaction.channelId}`).setLabel("Hint").setEmoji("💡").setStyle(ButtonStyle.Secondary),
    );
    await respond(interaction,{ embeds: [embed], components: [row] });
    return;
  }

  if (sub === "event_toggle") {
    const key = interaction.options.getString("key", true);
    const enabled = interaction.options.getBoolean("enabled", true);
    const res = await adminToggleEvent(repo, guildId, interaction.user.id, key, enabled);
    await respond(interaction,{ content: res.ok ? `✅ Event \`${key}\` set to \`${enabled}\`.` : `❌ ${res.error}`, ephemeral: true });
    return;
  }

  if (sub === "pause") {
    const feature = interaction.options.getString("feature", true);
    const paused = interaction.options.getBoolean("paused", true);
    await adminToggleFeaturePause(repo, guildId, interaction.user.id, feature, paused);
    invalidateSpawnCache(guildId);
    await respond(interaction,{ content: `${paused ? "⏸️ Paused" : "▶️ Resumed"} feature \`${feature}\`.`, ephemeral: true });
    return;
  }

  if (sub === "logs") {
    const logs = await repo.listAdminAudit(guildId, 10);
    const embed = new EmbedBuilder()
      .setTitle("🧾 Football Admin Audit Log")
      .setColor(0x64748b)
      .setDescription(logs.map((l) => `\`${l.action}\` by <@${l.actorId}> — \`${JSON.stringify(l.detailsJson).slice(0, 80)}\``).join("\n") || "*No admin actions recorded yet.*");
    await respond(interaction,{ embeds: [embed], ephemeral: true });
  }
}
