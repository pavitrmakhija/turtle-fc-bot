import { type ChildProcess, spawn } from "node:child_process";
import { createRequire } from "node:module";
import { Readable } from "node:stream";
import { getYoutube, searchAudiusTracks, searchSaavnTracks } from "./resolver.js";
import { buildFfmpegFilterChain, type GuildMusicSession, type MusicTrack } from "./types.js";

const BROWSER_UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36";

/** Resolves a direct 320/160kbps `aac.saavncdn.com` audio URL from JioSaavn's encrypted media token. */
export async function resolveSaavnDirectStreamUrl(encryptedMediaUrl: string, bitrate = 320): Promise<string | null> {
  try {
    const endpoint =
      `https://www.jiosaavn.com/api.php?__call=song.generateAuthToken` +
      `&url=${encodeURIComponent(encryptedMediaUrl)}&bitrate=${bitrate}&api_version=4&_format=json&ctx=web6dot0&_marker=0`;
    const res = await fetch(endpoint, { headers: { "User-Agent": BROWSER_UA }, signal: AbortSignal.timeout(5000) });
    if (!res.ok) return null;
    const json = (await res.json()) as { auth_url?: string };
    if (!json.auth_url) return null;
    return json.auth_url.replace("https://web.saavncdn.com/", "https://aac.saavncdn.com/").split("?")[0] ?? null;
  } catch {
    return null;
  }
}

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
  userAgent?: string,
): Promise<{ data: Uint8Array; totalBytes: number | null; status: number } | null> {
  const headers: Record<string, string> = { Range: `bytes=${start}-${end}` };
  if (userAgent) headers["User-Agent"] = userAgent;

  const res = await fetch(url, { headers, signal }).catch(() => null);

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
export async function createRangeHttpStream(
  url: string,
  knownTotalBytes?: number,
  userAgent?: string,
): Promise<Readable | null> {
  const controller = new AbortController();
  const first = await fetchRangeChunk(url, 0, CHUNK_BYTES - 1, controller.signal, userAgent);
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
      void fetchRangeChunk(url, offset, end, controller.signal, userAgent).then((chunk) => {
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

async function openDirectHttpStream(url: string, label: string): Promise<AudioInputSource | null> {
  const controller = new AbortController();
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok || !res.body) {
      console.warn("[music:http-fail]", label, res.status);
      return null;
    }
    const stream = Readable.fromWeb(res.body as never);
    stream.on("close", () => controller.abort());
    return { kind: "stream", stream, label };
  } catch (err) {
    console.warn("[music:http-err]", label, (err as Error).message);
    return null;
  }
}

/** Resolves a verified audio input source (Saavn direct CDN, YouTube ANDROID_VR/IOS Range, or Audius). */
export async function resolveTrackInput(track: MusicTrack): Promise<AudioInputSource | null> {
  if (track.streamUrl) {
    if (track.isLocal) return { kind: "url", url: track.streamUrl, label: track.source };
    return openDirectHttpStream(track.streamUrl, track.source);
  }

  if (track.saavnEncryptedUrl) {
    const cdnUrl = await resolveSaavnDirectStreamUrl(track.saavnEncryptedUrl, track.saavnBitrate ?? 320);
    if (cdnUrl) {
      const opened = await openDirectHttpStream(cdnUrl, "Saavn");
      if (opened) return opened;
    }
  }

  if (track.youtubeId) {
    const yt = await getYoutube();
    for (const [client, ua] of [["ANDROID_VR", undefined], ["IOS", IOS_UA]] as const) {
      try {
        const info = await yt.getBasicInfo(track.youtubeId, { client });
        const fmt = info.chooseFormat({ type: "audio", quality: "best" });
        if (fmt?.url) {
          const stream = await createRangeHttpStream(fmt.url, Number(fmt.content_length) || undefined, ua);
          if (stream) return { kind: "stream", stream, label: `YouTube-${client}-Range` };
        }
      } catch (err) {
        console.warn(`[music:yt-${client}-err]`, track.youtubeId, (err as Error).message);
      }
    }

    const cleanQ = track.originalQuery?.trim() || `${track.title.replace(/\(.*?\)|\[.*?\]/g, "").trim()} ${track.artist}`.trim();
    console.warn("[music:yt-fallback] Trying Saavn/Audius for:", cleanQ);
    const saavn = await searchSaavnTracks(cleanQ, 1, track.requestedById, track.requestedByTag, 0);
    if (saavn[0]?.saavnEncryptedUrl) {
      const cdnUrl = await resolveSaavnDirectStreamUrl(saavn[0].saavnEncryptedUrl, saavn[0].saavnBitrate ?? 320);
      if (cdnUrl) {
        const opened = await openDirectHttpStream(cdnUrl, "Saavn-Fallback");
        if (opened) return opened;
      }
    }
    const audius = await searchAudiusTracks(cleanQ, 1, track.requestedById, track.requestedByTag);
    if (audius[0]?.streamUrl) {
      const opened = await openDirectHttpStream(audius[0].streamUrl, "Audius-Fallback");
      if (opened) return opened;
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
  let loggedFormat = false;
  ffmpeg.stderr?.on("data", (chunk: Buffer) => {
    const text = chunk.toString();
    if (!loggedFormat && text.includes("Stream #0:0")) {
      loggedFormat = true;
      console.log("[music:ffmpeg-stream]", track.title, "| source=", input.label);
    }
    stderrTail = (stderrTail + text).slice(-400);
  });
  ffmpeg.on("error", (err) => console.error("[music:ffmpeg-spawn]", err.message));
  ffmpeg.on("close", (code, sig) => {
    if ((code && code !== 0 && sig !== "SIGKILL") || (!loggedFormat && sig !== "SIGKILL")) {
      console.error("[music:ffmpeg-exit]", { title: track.title, code, loggedFormat, source: input.label, stderr: stderrTail.trim() });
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
