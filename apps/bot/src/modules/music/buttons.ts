import type { ButtonInteraction } from "discord.js";
import { buildNowPlayingPayload, musicManager } from "./player.js";
import type { GuildMusicSession, MusicTrack } from "./types.js";

const pendingSearch = new Map<string, { ownerId: string; guildId: string; tracks: MusicTrack[] }>();

/** Stores top search results for `t!search` interactive number buttons. */
export function registerPendingMusicSearch(msgId: string, ownerId: string, guildId: string, tracks: MusicTrack[]): void {
  pendingSearch.set(msgId, { ownerId, guildId, tracks });
  setTimeout(() => pendingSearch.delete(msgId), 120_000).unref();
}

/** Performs Fisher-Yates shuffle on a guild music queue. */
export function shuffleSessionQueue(session: GuildMusicSession): void {
  for (let i = session.queue.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = session.queue[i]!;
    session.queue[i] = session.queue[j]!;
    session.queue[j] = tmp;
  }
}

/** Handles search picker & Now Playing interactive control buttons. */
export async function handleMusicButton(interaction: ButtonInteraction): Promise<boolean> {
  if (interaction.customId.startsWith("music:pick:")) {
    const [, , msgId, idxStr] = interaction.customId.split(":");
    const pending = pendingSearch.get(msgId ?? "");
    const track = pending?.tracks[Number.parseInt(idxStr ?? "-1", 10)];
    if (!interaction.inCachedGuild() || !pending || !track || pending.ownerId !== interaction.user.id) {
      await interaction.reply({ content: "Run `t!search <song>` to open your own search menu!", ephemeral: true });
      return true;
    }
    const vc = interaction.member.voice.channel;
    if (!vc) { await interaction.reply({ content: "❌ Join a voice channel first!", ephemeral: true }); return true; }
    pendingSearch.delete(msgId!);
    await interaction.update({ content: `✅ Selected **${track.title}** — ${track.artist}`, embeds: [], components: [] });
    const textCh = interaction.channel?.isTextBased() && !interaction.channel.isDMBased() ? interaction.channel : null;
    const session = await musicManager.ensureSession(vc, textCh);
    if (!session.current) {
      await musicManager.startTrack(session, track, 0, true);
    } else {
      session.queue.push(track);
      await interaction.followUp({ content: `➕ Queued **${track.title}** (#${session.queue.length}).` });
    }
    return true;
  }

  if (!interaction.customId.startsWith("music:ctrl:")) return false;
  const [, , guildId, action] = interaction.customId.split(":");
  const session = musicManager.get(guildId ?? "");
  if (!interaction.inCachedGuild() || !session) {
    await interaction.reply({ content: "⏰ This player session has ended.", ephemeral: true });
    return true;
  }
  if (interaction.member.voice.channelId !== session.voiceChannelId) {
    await interaction.reply({ content: `❌ Join <#${session.voiceChannelId}> to control playback!`, ephemeral: true });
    return true;
  }

  if (action === "pause") {
    if (session.paused) {
      if (session.pausedAtMs) session.totalPausedMs += Date.now() - session.pausedAtMs;
      session.pausedAtMs = null;
      session.paused = false;
      session.player.unpause();
    } else {
      session.player.pause();
      session.paused = true;
      session.pausedAtMs = Date.now();
    }
    await interaction.update(buildNowPlayingPayload(session));
    return true;
  }

  if (action === "skip") {
    if (session.loop === "track") session.loop = "off";
    session.player.stop(true);
    await interaction.reply({ content: "⏭️ Skipped!", ephemeral: true });
    return true;
  }

  if (action === "loop") {
    session.loop = session.loop === "off" ? "track" : session.loop === "track" ? "queue" : "off";
    await interaction.update(buildNowPlayingPayload(session));
    return true;
  }

  if (action === "shuffle") {
    shuffleSessionQueue(session);
    await interaction.reply({ content: `🔀 Shuffled **${session.queue.length}** queued tracks!`, ephemeral: true });
    return true;
  }

  if (action === "stop") {
    musicManager.destroy(guildId!);
    await interaction.update({ content: "⏹️ Stopped playback and left the voice channel.", embeds: [], components: [] });
    return true;
  }
  return false;
}
