/**
 * Handlers for /football events, tournament, leaderboard, and admin * controls.
 */

import { EmbedBuilder, PermissionFlagsBits, type ChatInputCommandInteraction } from "discord.js";
import {
  createFootballTournament,
  getFootballLeaderboard,
  registerTournamentEntry,
  startTournament,
} from "../competitive-service.js";
import {
  adminConfigureSpawns,
  adminToggleEvent,
  adminToggleFeaturePause,
  isValidSpawnKind,
  seedDefaultEvents,
} from "../events-pve-service.js";
import type { FootballRepository } from "../repository.js";
import { buildSpawnHint, createSpawnInChannel } from "../spawn-service.js";
import type { FootballTournamentFormat } from "../types.js";
import { ActionRowBuilder, ButtonBuilder, ButtonStyle } from "discord.js";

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
    await interaction.reply({ embeds: [embed] });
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
    await interaction.reply({ embeds: [embed] });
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
            "*No tournaments yet. Create one with `/football tournament action:create`!*",
        )
        .setFooter({ text: "System-funded prizes • Zero wagering or entry betting" });
      await interaction.reply({ embeds: [embed] });
      return;
    }
    if (action === "create") {
      const name = interaction.options.getString("name") ?? "Turtle FC Open Cup";
      const format = (interaction.options.getString("format") as FootballTournamentFormat | null) ?? "SINGLE_ELIM";
      const maxOvr = interaction.options.getInteger("max_ovr") ?? null;
      const res = await createFootballTournament(repo, { guildId, createdBy: interaction.user.id, name, format, maxOvr });
      await interaction.reply({ content: res.ok && res.data ? `🏆 Created **${res.data.name}** (\`${res.data.id}\`, ${res.data.format}${maxOvr ? `, Max ${maxOvr} OVR` : ""})!` : `❌ ${res.error}` });
      return;
    }
    const tId = interaction.options.getString("tournament_id") ?? "";
    if (!tId) {
      await interaction.reply({ content: "❌ Provide `tournament_id`.", ephemeral: true });
      return;
    }
    if (action === "join") {
      const res = await registerTournamentEntry(repo, tId, interaction.user.id);
      await interaction.reply({ content: res.ok ? `✅ Joined tournament \`${tId}\`!` : `❌ ${res.error}`, ephemeral: true });
      return;
    }
    if (action === "start") {
      const res = await startTournament(repo, tId);
      if (!res.ok || !res.data) {
        await interaction.reply({ content: `❌ ${res.error}`, ephemeral: true });
        return;
      }
      const lines = res.data.pairings.map((p) => `\`${p.matchId}\` <@${p.homeUserId}> vs ${p.awayUserId ? `<@${p.awayUserId}>` : "*BYE*"}`);
      await interaction.reply({ content: `🔥 **${res.data.tournament.name}** started!\n${lines.join("\n")}` });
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
    await interaction.reply({ content: "🔒 Football admin controls require **Administrator** or **Manage Server** permission.", ephemeral: true });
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
    await interaction.reply({
      content: `✅ Spawn config saved: enabled=\`${updated.enabled}\`, messages=\`${updated.messagesPerSpawn}\`, channels=${updated.channelIds.length > 0 ? updated.channelIds.map((c) => `<#${c}>`).join(", ") : "*All*"}`,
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
    );
    await interaction.reply({ embeds: [embed], components: [row] });
    return;
  }

  if (sub === "event_toggle") {
    const key = interaction.options.getString("key", true);
    const enabled = interaction.options.getBoolean("enabled", true);
    const res = await adminToggleEvent(repo, guildId, interaction.user.id, key, enabled);
    await interaction.reply({ content: res.ok ? `✅ Event \`${key}\` set to \`${enabled}\`.` : `❌ ${res.error}`, ephemeral: true });
    return;
  }

  if (sub === "pause") {
    const feature = interaction.options.getString("feature", true);
    const paused = interaction.options.getBoolean("paused", true);
    await adminToggleFeaturePause(repo, guildId, interaction.user.id, feature, paused);
    await interaction.reply({ content: `${paused ? "⏸️ Paused" : "▶️ Resumed"} feature \`${feature}\`.`, ephemeral: true });
    return;
  }

  if (sub === "logs") {
    const logs = await repo.listAdminAudit(guildId, 10);
    const embed = new EmbedBuilder()
      .setTitle("🧾 Football Admin Audit Log")
      .setColor(0x64748b)
      .setDescription(logs.map((l) => `\`${l.action}\` by <@${l.actorId}> — \`${JSON.stringify(l.detailsJson).slice(0, 80)}\``).join("\n") || "*No admin actions recorded yet.*");
    await interaction.reply({ embeds: [embed], ephemeral: true });
  }
}
