import { type ChildProcess, spawn } from "node:child_process";
import { createRequire } from "node:module";
import { Readable } from "node:stream";
import { getYoutube, searchAudiusTracks, searchSaavnTracks } from "./resolver.js";
import { buildFfmpegFilterChain, type GuildMusicSession, type MusicTrack } from "./types.js";

const require = createRequire(import.meta.url);

const CHUNK_BYTES = 512 * 1024;
const IOS_UA = "com.google.ios.youtube/19.29.1 (iPhone16,2; U; CPU iOS 17_5_1 like Mac OS X;)";

export type AudioInputSource =
  | { kind: "url"; url: string; label: string }
  | { kind: "stream"; stream: Readable; label: string };

async function fetchRangeChunk(
  url: string,
  start: number,
  end: number,
  signal: AbortSignal,
): Promise<{ data: Uint8Array; totalBytes: number | null; status: number } | null> {
  const res = await fetch(url, {
    headers: {
      Range: `bytes=${start}-${end}`,
      "User-Agent": IOS_UA,
    },
    signal,
  }).catch(() => null);

  if (!res || (res.status !== 200 && res.status !== 206)) {
    if (!signal.aborted) {
      console.warn("[music:range-fail]", res?.status ?? "network-err", "start=", start);
    }
    return null;
  }

  let totalBytes: number | null = null;
  const cr = res.headers.get("content-range");
  const match = cr ? /bytes \d+-\d+\/(\d+)/i.exec(cr) : null;
  if (match?.[1]) {
    totalBytes = Number(match[1]);
  } else if (res.status === 200) {
    const cl = Number(res.headers.get("content-length") ?? 0);
    if (cl > 0) totalBytes = start + cl;
  }

  const buf = new Uint8Array(await res.arrayBuffer());
  return { data: buf, totalBytes, status: res.status };
}

/**
 * Streams a YouTube/HTTPS audio resource using backpressure-driven HTTP Range requests.
 * Avoids FFmpeg's direct `403 Forbidden` rejection on `googlevideo.com` IOS URLs.
 */
export async function createRangeHttpStream(url: string, knownTotalBytes?: number): Promise<Readable | null> {
  const controller = new AbortController();
  const first = await fetchRangeChunk(url, 0, CHUNK_BYTES - 1, controller.signal);
  if (!first || first.data.byteLength === 0) {
    controller.abort();
    return null;
  }

  let offset = first.data.byteLength;
  let total = first.totalBytes ?? knownTotalBytes ?? null;
  let sentFirst = false;
  let finished = first.status === 200 || (total !== null && offset >= total);
  let reading = false;

  return new Readable({
    highWaterMark: CHUNK_BYTES * 2,
    read() {
      if (!sentFirst) {
        sentFirst = true;
        this.push(first.data);
        if (finished) this.push(null);
        return;
      }
      if (finished || reading || controller.signal.aborted) {
        if (finished) this.push(null);
        return;
      }

      reading = true;
      const end = total !== null ? Math.min(total - 1, offset + CHUNK_BYTES - 1) : offset + CHUNK_BYTES - 1;
      void fetchRangeChunk(url, offset, end, controller.signal).then((chunk) => {
        reading = false;
        if (controller.signal.aborted) return;
        if (!chunk || chunk.data.byteLength === 0) {
          finished = true;
          this.push(null);
          return;
        }
        offset += chunk.data.byteLength;
        if (chunk.totalBytes) total = chunk.totalBytes;
        if ((total !== null && offset >= total) || chunk.data.byteLength < CHUNK_BYTES) {
          finished = true;
        }
        this.push(chunk.data);
        if (finished) this.push(null);
      });
    },
    destroy(err, cb) {
      controller.abort();
      cb(err);
    },
  });
}

/** Resolves a verified audio input source (Range stream for YouTube, direct URL/fallback otherwise). */
export async function resolveTrackInput(track: MusicTrack): Promise<AudioInputSource | null> {
  if (track.streamUrl) {
    return { kind: "url", url: track.streamUrl, label: track.source };
  }

  if (track.youtubeId) {
    try {
      const yt = await getYoutube();
      const info = await yt.getBasicInfo(track.youtubeId, { client: "IOS" });
      const fmt = info.chooseFormat({ type: "audio", quality: "best" });
      if (fmt?.url) {
        const stream = await createRangeHttpStream(fmt.url, Number(fmt.content_length) || undefined);
        if (stream) {
          return { kind: "stream", stream, label: "YouTube-IOS-Range" };
        }
      }
    } catch (err) {
      console.warn("[music:yt-error]", track.youtubeId, (err as Error).message);
    }

    const cleanQ = `${track.title.replace(/\(.*?\)|\[.*?\]/g, "").trim()} ${track.artist}`.trim();
    console.warn("[music:yt-fallback] Trying Audius/Saavn for:", cleanQ);
    const audius = await searchAudiusTracks(cleanQ, 1, track.requestedById, track.requestedByTag);
    if (audius[0]?.streamUrl) {
      return { kind: "url", url: audius[0].streamUrl, label: "Audius-Fallback" };
    }
    const saavn = await searchSaavnTracks(cleanQ, 1, track.requestedById, track.requestedByTag, 0);
    if (saavn[0]?.streamUrl) {
      return { kind: "url", url: saavn[0].streamUrl, label: "Saavn-Fallback" };
    }
  }

  return null;
}

function resolveFfmpegPath(): string {
  try {
    const staticBin = require("ffmpeg-static") as string | null;
    if (staticBin) return staticBin;
  } catch {
    // Fallback to system ffmpeg on PATH
  }
  return "ffmpeg";
}

/** Kills any active FFmpeg process and HTTP input stream cleanly. */
export function stopSessionStreams(session: GuildMusicSession): void {
  if (session.inputStream) {
    session.inputStream.destroy();
    session.inputStream = null;
  }
  if (session.ffmpegProc && !session.ffmpegProc.killed) {
    session.ffmpegProc.kill("SIGKILL");
  }
  session.ffmpegProc = null;
}

/** Spawns FFmpeg converting either an HTTP URL or Range-piped stream into 48kHz stereo PCM. */
export function spawnFfmpegAudio(
  session: GuildMusicSession,
  track: MusicTrack,
  input: AudioInputSource,
  seekSec: number,
): ChildProcess {
  const args: string[] = [];
  if (input.kind === "url") {
    if (!track.isLocal && /^https?:\/\//i.test(input.url)) {
      args.push("-reconnect", "1", "-reconnect_streamed", "1", "-reconnect_delay_max", "5");
    }
    if (seekSec > 0) args.push("-ss", String(Math.floor(seekSec)));
    args.push("-i", input.url);
  } else {
    args.push("-i", "pipe:0");
    if (seekSec > 0) args.push("-ss", String(Math.floor(seekSec)));
  }
  args.push("-vn");

  const af = buildFfmpegFilterChain(session.filters);
  if (af) args.push("-af", af);
  args.push("-f", "s16le", "-ar", "48000", "-ac", "2", "pipe:1");

  const stdio: ["pipe" | "ignore", "pipe", "pipe"] = [input.kind === "stream" ? "pipe" : "ignore", "pipe", "pipe"];
  const ffmpeg = spawn(resolveFfmpegPath(), args, { stdio });
  session.ffmpegProc = ffmpeg;

  let stderrTail = "";
  ffmpeg.stderr?.on("data", (chunk: Buffer) => {
    stderrTail = (stderrTail + chunk.toString()).slice(-400);
  });
  ffmpeg.on("error", (err) => console.error("[music:ffmpeg-spawn]", err.message));
  ffmpeg.on("close", (code, sig) => {
    if (code && code !== 0 && sig !== "SIGKILL") {
      console.error("[music:ffmpeg-exit]", { title: track.title, code, source: input.label, stderr: stderrTail.trim() });
    }
  });

  if (input.kind === "stream" && ffmpeg.stdin) {
    session.inputStream = input.stream;
    ffmpeg.stdin.on("error", () => undefined);
    input.stream.on("error", () => undefined);
    input.stream.pipe(ffmpeg.stdin);
  }
  return ffmpeg;
}
