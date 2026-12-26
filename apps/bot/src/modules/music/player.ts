import {
  AudioPlayerStatus,
  createAudioPlayer,
  createAudioResource,
  entersState,
  joinVoiceChannel,
  NoSubscriberBehavior,
  StreamType,
  VoiceConnectionStatus,
} from "@discordjs/voice";
import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  type TextBasedChannel,
  type VoiceBasedChannel,
} from "discord.js";
import { resolveTrackInput, spawnFfmpegAudio, stopSessionStreams } from "./stream.js";
import {
  buildProgressBar,
  defaultFilters,
  formatDurationClock,
  type GuildMusicSession,
  listActiveFilters,
  type MusicTrack,
} from "./types.js";

/** Computes accurate elapsed playback seconds accounting for pauses & seeks. */
export function getElapsedSeconds(session: GuildMusicSession): number {
  if (!session.current) return 0;
  const now = session.pausedAtMs ?? Date.now();
  const playedMs = Math.max(0, now - session.startedAtMs - session.totalPausedMs);
  const total = session.seekOffsetSec + Math.floor(playedMs / 1000);
  return session.current.durationSec > 0 ? Math.min(session.current.durationSec, total) : total;
}

/** Builds the Jockie-style Now Playing embed + interactive control buttons. */
export function buildNowPlayingPayload(session: GuildMusicSession) {
  const track = session.current;
  if (!track) {
    return {
      embeds: [new EmbedBuilder().setColor(0x64748b).setDescription("🎵 Nothing is playing right now. Type `t!play <song>`!")],
      components: [] as ActionRowBuilder<ButtonBuilder>[],
    };
  }

  const elapsed = getElapsedSeconds(session);
  const filters = listActiveFilters(session.filters);
  const loopLabel = session.loop === "track" ? "🔂 Track" : session.loop === "queue" ? "🔁 Queue" : "Off";

  const embed = new EmbedBuilder()
    .setAuthor({ name: session.paused ? "⏸️ Paused" : "🎶 Now Playing" })
    .setTitle(track.title.slice(0, 250))
    .setColor(session.paused ? 0xfacc15 : 0x22c55e)
    .setDescription(
      `**Artist:** ${track.artist}\n` +
        `${buildProgressBar(elapsed, track.durationSec)}\n\n` +
        `👤 Requested by <@${track.requestedById}>  •  🔊 **${session.volume}%**  •  🔁 **${loopLabel}**` +
        (session.stay247 ? "  •  🌙 **24/7**" : "") +
        (filters.length > 0 ? `\n🎛️ **Filters:** ${filters.join(", ")}` : ""),
    )
    .setFooter({ text: `Source: ${track.source} • Queue: ${session.queue.length} upcoming` });

  if (track.webUrl) embed.setURL(track.webUrl);
  if (track.artworkUrl) embed.setThumbnail(track.artworkUrl);

  const controls: Array<[string, string, ButtonStyle, boolean?]> = [
    ["pause", session.paused ? "▶️" : "⏸️", session.paused ? ButtonStyle.Success : ButtonStyle.Secondary],
    ["skip", "⏭️", ButtonStyle.Primary],
    ["loop", session.loop === "track" ? "🔂" : "🔁", session.loop === "off" ? ButtonStyle.Secondary : ButtonStyle.Success],
    ["shuffle", "🔀", ButtonStyle.Secondary, session.queue.length < 2],
    ["stop", "⏹️", ButtonStyle.Danger],
  ];
  const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
    controls.map(([id, emoji, style, disabled]) =>
      new ButtonBuilder()
        .setCustomId(`music:ctrl:${session.guildId}:${id}`)
        .setEmoji(emoji)
        .setStyle(style)
        .setDisabled(Boolean(disabled)),
    ),
  );

  return { embeds: [embed], components: [row] };
}

class GuildMusicManager {
  private readonly sessions = new Map<string, GuildMusicSession>();

  get(guildId: string): GuildMusicSession | undefined {
    return this.sessions.get(guildId);
  }

  /** Connects (or reuses) a guild voice session cleanly. */
  async ensureSession(voiceChannel: VoiceBasedChannel, textChannel: TextBasedChannel | null): Promise<GuildMusicSession> {
    const existing = this.sessions.get(voiceChannel.guild.id);
    if (existing && existing.connection.state.status !== VoiceConnectionStatus.Destroyed) {
      if (textChannel) existing.textChannel = textChannel;
      if (existing.idleTimer) {
        clearTimeout(existing.idleTimer);
        existing.idleTimer = null;
      }
      return existing;
    }

    const connection = joinVoiceChannel({
      channelId: voiceChannel.id,
      guildId: voiceChannel.guild.id,
      adapterCreator: voiceChannel.guild.voiceAdapterCreator,
      selfDeaf: true,
      debug: true,
    });
    const player = createAudioPlayer({ behaviors: { noSubscriber: NoSubscriberBehavior.Pause } });
    connection.on("debug", (msg) => {
      if (!/heartbeat|keepalive|"op":3|"op":6/i.test(msg)) console.log("[music:vc-debug]", msg);
    });
    connection.on("stateChange", (o, n) => console.log("[music:vc-state]", o.status, "->", n.status));
    player.on("stateChange", (o, n) => console.log("[music:player-state]", o.status, "->", n.status));

    const session: GuildMusicSession = {
      guildId: voiceChannel.guild.id,
      voiceChannelId: voiceChannel.id,
      textChannel,
      connection,
      player,
      current: null,
      queue: [],
      loop: "off",
      stay247: false,
      volume: 100,
      filters: defaultFilters(),
      paused: false,
      startedAtMs: 0,
      pausedAtMs: null,
      totalPausedMs: 0,
      seekOffsetSec: 0,
      ffmpegProc: null,
      inputStream: null,
      resource: null,
      idleTimer: null,
    };

    connection.on("error", (err) => console.error("[music:voice-error]", err.message));
    try {
      await entersState(connection, VoiceConnectionStatus.Ready, 15_000);
    } catch (err) {
      connection.destroy();
      throw new Error(`Could not connect to voice channel: ${(err as Error).message}`);
    }

    this.sessions.set(voiceChannel.guild.id, session);
    connection.subscribe(player);
    console.log("[music:voice] Connected to VC:", voiceChannel.id, "guild:", voiceChannel.guild.id);

    connection.on(VoiceConnectionStatus.Destroyed, () => this.cleanup(session.guildId));
    connection.on(VoiceConnectionStatus.Disconnected, async () => {
      try {
        await Promise.race([
          entersState(connection, VoiceConnectionStatus.Signalling, 5_000),
          entersState(connection, VoiceConnectionStatus.Connecting, 5_000),
        ]);
      } catch {
        this.destroy(session.guildId);
      }
    });

    player.on(AudioPlayerStatus.Idle, () => {
      void this.onTrackFinish(session);
    });
    player.on("error", (err) => {
      console.error("[music:player-error]", err.message);
      void this.onTrackFinish(session);
    });

    return session;
  }

  /** Starts or seeks a track through FFmpeg PCM with active audio filters and volume. */
  async startTrack(session: GuildMusicSession, track: MusicTrack, seekSec = 0, announce = true): Promise<void> {
    if (session.idleTimer) {
      clearTimeout(session.idleTimer);
      session.idleTimer = null;
    }
    stopSessionStreams(session);

    session.current = track;
    session.paused = false;
    session.startedAtMs = Date.now();
    session.pausedAtMs = null;
    session.totalPausedMs = 0;
    session.seekOffsetSec = Math.max(0, seekSec);

    const input = await resolveTrackInput(track);
    if (!input) {
      if (session.textChannel && session.textChannel.isSendable()) {
        await session.textChannel.send(`⚠️ Could not extract audio for **${track.title}** — skipping.`).catch(() => undefined);
      }
      await this.onTrackFinish(session);
      return;
    }

    const ffmpeg = spawnFfmpegAudio(session, track, input, seekSec);
    if (!ffmpeg.stdout) return;

    console.log("[music:play]", track.title, "| source=", input.label, "| guild=", session.guildId);
    const resource = createAudioResource(ffmpeg.stdout, {
      inputType: StreamType.Raw,
      inlineVolume: true,
    });
    resource.volume?.setVolume(Math.max(0, Math.min(2, session.volume / 100)));
    session.resource = resource;
    session.player.play(resource);

    if (announce && session.textChannel && session.textChannel.isSendable()) {
      await session.textChannel.send(buildNowPlayingPayload(session)).catch(() => undefined);
    }
  }

  private async onTrackFinish(session: GuildMusicSession): Promise<void> {
    stopSessionStreams(session);
    const finished = session.current;
    if (!finished) return;

    if (session.loop === "track") {
      await this.startTrack(session, finished, 0, false);
      return;
    }
    if (session.loop === "queue") {
      session.queue.push(finished);
    }

    const next = session.queue.shift();
    if (next) {
      await this.startTrack(session, next, 0, true);
      return;
    }

    session.current = null;
    if (session.stay247) return;

    session.idleTimer = setTimeout(() => {
      if (!session.current && !session.stay247) {
        this.destroy(session.guildId);
      }
    }, 60_000);
    session.idleTimer.unref();
  }

  /** Re-applies audio filters immediately by seamlessly restarting from the current timestamp. */
  async refreshFilters(session: GuildMusicSession): Promise<void> {
    if (!session.current) return;
    const elapsed = getElapsedSeconds(session);
    await this.startTrack(session, session.current, elapsed, false);
  }

  destroy(guildId: string): void {
    const s = this.sessions.get(guildId);
    if (!s) return;
    s.current = null;
    s.queue = [];
    this.cleanup(guildId);
    if (s.connection.state.status !== VoiceConnectionStatus.Destroyed) {
      s.connection.destroy();
    }
  }

  private cleanup(guildId: string): void {
    const s = this.sessions.get(guildId);
    if (!s) return;
    if (s.idleTimer) clearTimeout(s.idleTimer);
    stopSessionStreams(s);
    s.player.stop(true);
    this.sessions.delete(guildId);
  }
}

export const musicManager = new GuildMusicManager();
export { formatDurationClock };
