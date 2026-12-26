import type { ChildProcess } from "node:child_process";
import type { AudioPlayer, AudioResource, VoiceConnection } from "@discordjs/voice";
import type { TextBasedChannel } from "discord.js";

export type LoopMode = "off" | "track" | "queue";

export interface AudioFilterState {
  bassboost: number;
  eightD: boolean;
  karaoke: boolean;
  nightcore: boolean;
  speed: number;
}

export interface MusicTrack {
  title: string;
  artist: string;
  durationSec: number;
  source: "YouTube" | "Saavn" | "Audius" | "Upload" | "Stream";
  streamUrl: string;
  youtubeId?: string;
  saavnEncryptedUrl?: string;
  saavnBitrate?: number;
  originalQuery?: string;
  webUrl?: string;
  artworkUrl?: string;
  requestedById: string;
  requestedByTag: string;
  isLocal?: boolean;
}

export interface GuildMusicSession {
  guildId: string;
  voiceChannelId: string;
  textChannel: TextBasedChannel | null;
  connection: VoiceConnection;
  player: AudioPlayer;
  current: MusicTrack | null;
  queue: MusicTrack[];
  loop: LoopMode;
  stay247: boolean;
  volume: number;
  filters: AudioFilterState;
  paused: boolean;
  startedAtMs: number;
  pausedAtMs: number | null;
  totalPausedMs: number;
  seekOffsetSec: number;
  ffmpegProc: ChildProcess | null;
  inputStream: { destroy(): void } | null;
  resource: AudioResource | null;
  idleTimer: NodeJS.Timeout | null;
}

/** Creates default flat audio filter settings. */
export function defaultFilters(): AudioFilterState {
  return { bassboost: 0, eightD: false, karaoke: false, nightcore: false, speed: 1 };
}

/** Builds an FFmpeg `-af` filter graph string from active Jockie-style audio filters. */
export function buildFfmpegFilterChain(f: AudioFilterState): string | null {
  const parts: string[] = [];
  if (f.bassboost > 0) parts.push(`bass=g=${Math.min(20, Math.max(1, f.bassboost))}:f=110:w=0.6`);
  if (f.eightD) parts.push("apulsator=hz=0.125");
  if (f.karaoke) parts.push("stereotools=mlev=0.015625");
  if (f.nightcore) parts.push("asetrate=48000*1.2,aresample=48000");
  if (Math.abs(f.speed - 1) > 0.02) {
    const clamped = Math.min(2.0, Math.max(0.5, f.speed));
    parts.push(`atempo=${clamped.toFixed(2)}`);
  }
  return parts.length > 0 ? parts.join(",") : null;
}

/** Lists human-readable active filter labels for `t!filters` & Now Playing. */
export function listActiveFilters(f: AudioFilterState): string[] {
  const out: string[] = [];
  if (f.bassboost > 0) out.push(`Bassboost (+${f.bassboost}dB)`);
  if (f.eightD) out.push("8D");
  if (f.karaoke) out.push("Karaoke");
  if (f.nightcore) out.push("Nightcore");
  if (Math.abs(f.speed - 1) > 0.02) out.push(`Speed (${f.speed.toFixed(2)}x)`);
  return out;
}

/** Formats duration seconds into `mm:ss` or `hh:mm:ss`. */
export function formatDurationClock(totalSec: number): string {
  if (!Number.isFinite(totalSec) || totalSec <= 0) return "0:00";
  const sec = Math.floor(totalSec);
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  return `${m}:${String(s).padStart(2, "0")}`;
}

/** Renders a clean 12-segment playback progress bar. */
export function buildProgressBar(elapsedSec: number, totalSec: number): string {
  if (totalSec <= 0) return "🔴 `LIVE STREAM`";
  const ratio = Math.max(0, Math.min(1, elapsedSec / totalSec));
  const width = 12;
  const dot = Math.min(width - 1, Math.floor(ratio * width));
  const bar = Array.from({ length: width }, (_, i) => (i === dot ? "🔘" : "▬")).join("");
  return `\`${formatDurationClock(elapsedSec)}\` ${bar} \`${formatDurationClock(totalSec)}\``;
}
