import { Innertube, UniversalCache } from "youtubei.js";
import type { MusicTrack } from "./types.js";

let ytClientPromise: Promise<Innertube> | null = null;
let cachedAudiusHost: string | null = null;

/** Returns the singleton YouTube client for search and stream resolution. */
export function getYoutube(): Promise<Innertube> {
  if (!ytClientPromise) {
    ytClientPromise = Innertube.create({ cache: new UniversalCache(false) }).catch((err) => {
      ytClientPromise = null;
      throw err;
    });
  }
  return ytClientPromise;
}

async function getAudiusHost(): Promise<string> {
  if (cachedAudiusHost) return cachedAudiusHost;
  try {
    const res = await fetch("https://api.audius.co", { signal: AbortSignal.timeout(4000) });
    const data = (await res.json()) as { data?: string[] };
    cachedAudiusHost = data.data?.[0] ?? "https://discoveryprovider.audius.co";
  } catch {
    cachedAudiusHost = "https://discoveryprovider.audius.co";
  }
  return cachedAudiusHost;
}

function decodeHtml(text: string): string {
  return text
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, "\"")
    .replace(/&#039;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}

function extractYoutubeVideoId(url: string): string | null {
  const m = url.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/|music\.youtube\.com\/watch\?v=)([A-Za-z0-9_-]{11})/i);
  return m?.[1] ?? null;
}

/** Searches Saavn tracks, keeping popularity counts to skip low-play covers when searching official tracks. */
export async function searchSaavnTracks(
  query: string,
  limit: number,
  userId: string,
  userTag: string,
  minPlays = 0,
): Promise<MusicTrack[]> {
  try {
    const res = await fetch(
      `https://saavn.sumit.co/api/search/songs?query=${encodeURIComponent(query)}&limit=${Math.max(limit * 2, 8)}`,
      { signal: AbortSignal.timeout(5000) },
    );
    if (!res.ok) return [];
    const json = (await res.json()) as {
      data?: {
        results?: Array<{
          name?: string;
          duration?: number;
          playCount?: number;
          url?: string;
          artists?: { primary?: Array<{ name?: string }> };
          image?: Array<{ url?: string }>;
          downloadUrl?: Array<{ url?: string }>;
        }>;
      };
    };

    const tracks: MusicTrack[] = [];
    for (const r of json.data?.results ?? []) {
      if ((Number(r.playCount) || 0) < minPlays) continue;
      const bestStream = r.downloadUrl?.[r.downloadUrl.length - 1]?.url;
      if (!bestStream || !r.name) continue;
      const artist = r.artists?.primary?.map((a) => a.name).filter(Boolean).join(", ") || "Unknown Artist";
      tracks.push({
        title: decodeHtml(r.name),
        artist: decodeHtml(artist),
        durationSec: Number(r.duration) || 0,
        source: "Saavn",
        streamUrl: bestStream,
        ...(r.url ? { webUrl: r.url } : {}),
        ...(r.image?.[r.image.length - 1]?.url ? { artworkUrl: r.image[r.image.length - 1]!.url } : {}),
        requestedById: userId,
        requestedByTag: userTag,
      });
    }
    return tracks.slice(0, limit);
  } catch {
    return [];
  }
}

async function searchYoutubeTracks(
  query: string,
  limit: number,
  userId: string,
  userTag: string,
): Promise<MusicTrack[]> {
  try {
    const yt = await getYoutube();
    const res = await yt.search(query, { type: "video" });
    const tracks: MusicTrack[] = [];
    for (const v of (res.videos ?? []).slice(0, limit)) {
      if (!("id" in v) || !v.id) continue;
      const title = "title" in v && v.title ? String(v.title.text ?? "") : "";
      const author = "author" in v && v.author ? String(v.author.name ?? "YouTube") : "YouTube";
      const dur = "duration" in v && v.duration && "seconds" in v.duration ? Number(v.duration.seconds ?? 0) : 0;
      const thumb = "thumbnails" in v ? v.thumbnails?.[0]?.url : undefined;
      if (!title) continue;
      tracks.push({
        title,
        artist: author,
        durationSec: dur,
        source: "YouTube",
        streamUrl: "",
        youtubeId: v.id,
        webUrl: `https://www.youtube.com/watch?v=${v.id}`,
        ...(thumb ? { artworkUrl: thumb } : {}),
        requestedById: userId,
        requestedByTag: userTag,
      });
    }
    return tracks;
  } catch {
    return [];
  }
}

export async function searchAudiusTracks(
  query: string,
  limit: number,
  userId: string,
  userTag: string,
): Promise<MusicTrack[]> {
  try {
    const host = await getAudiusHost();
    const res = await fetch(
      `${host}/v1/tracks/search?query=${encodeURIComponent(query)}&app_name=turtlefc`,
      { signal: AbortSignal.timeout(5000) },
    );
    if (!res.ok) return [];
    const json = (await res.json()) as {
      data?: Array<{
        id?: string;
        title?: string;
        duration?: number;
        permalink?: string;
        artwork?: { "480x480"?: string; "150x150"?: string };
        user?: { name?: string };
      }>;
    };

    const tracks: MusicTrack[] = [];
    for (const t of (json.data ?? []).slice(0, limit)) {
      if (!t.id || !t.title) continue;
      const art = t.artwork?.["480x480"] ?? t.artwork?.["150x150"];
      tracks.push({
        title: t.title,
        artist: t.user?.name ?? "Audius Artist",
        durationSec: Number(t.duration) || 0,
        source: "Audius",
        streamUrl: `${host}/v1/tracks/${t.id}/stream?app_name=turtlefc`,
        ...(t.permalink ? { webUrl: `https://audius.co${t.permalink}` } : {}),
        ...(art ? { artworkUrl: art } : {}),
        requestedById: userId,
        requestedByTag: userTag,
      });
    }
    return tracks;
  } catch {
    return [];
  }
}

/** Lazily resolves fresh playable stream URLs (especially YouTube IOS streams + datacenter fallbacks). */
export async function resolvePlayableStreamUrl(track: MusicTrack): Promise<string | null> {
  if (track.streamUrl) return track.streamUrl;
  if (track.youtubeId) {
    try {
      const yt = await getYoutube();
      const info = await yt.getBasicInfo(track.youtubeId, { client: "IOS" });
      const fmt = info.chooseFormat({ type: "audio", quality: "best" });
      if (fmt?.url) return fmt.url;
    } catch {
      // Fallback below if YouTube blocks datacenter IP
    }

    const q = `${track.title.replace(/\(Official.*?\)|\[Official.*?\]/gi, "").trim()} ${track.artist}`.trim();
    const saavnFallback = await searchSaavnTracks(q, 1, track.requestedById, track.requestedByTag, 0);
    if (saavnFallback[0]?.streamUrl) return saavnFallback[0].streamUrl;
    const audiusFallback = await searchAudiusTracks(q, 1, track.requestedById, track.requestedByTag);
    if (audiusFallback[0]?.streamUrl) return audiusFallback[0].streamUrl;
  }
  return null;
}

/** Searches multi-source tracks (direct audio, YouTube/Spotify URLs, official Saavn, YouTube, Audius). */
export async function searchMusicTracks(
  rawQuery: string,
  userId: string,
  userTag: string,
  limit = 5,
): Promise<MusicTrack[]> {
  const query = rawQuery.trim();
  if (!query) return [];

  if (/^https?:\/\/.+\.(mp3|wav|ogg|flac|m4a|aac|mp4)(\?.*)?$/i.test(query)) {
    const cleanName = query.split("?")[0]?.split("/").pop() || "Audio Stream";
    return [{ title: cleanName, artist: "Direct URL", durationSec: 0, source: "Stream", streamUrl: query, webUrl: query, requestedById: userId, requestedByTag: userTag }];
  }

  const directYtId = extractYoutubeVideoId(query);
  if (directYtId) {
    try {
      const yt = await getYoutube();
      const info = await yt.getBasicInfo(directYtId, { client: "IOS" });
      return [{
        title: info.basic_info.title ?? "YouTube Audio",
        artist: info.basic_info.author ?? "YouTube",
        durationSec: Number(info.basic_info.duration) || 0,
        source: "YouTube",
        streamUrl: "",
        youtubeId: directYtId,
        webUrl: `https://www.youtube.com/watch?v=${directYtId}`,
        ...(info.basic_info.thumbnail?.[0]?.url ? { artworkUrl: info.basic_info.thumbnail[0].url } : {}),
        requestedById: userId,
        requestedByTag: userTag,
      }];
    } catch {
      return [];
    }
  }

  let effectiveQuery = query;
  const deezerMatch = /^https?:\/\/(?:www\.)?deezer\.com\/(?:[a-z]{2}\/)?track\/(\d+)/i.exec(query);
  if (deezerMatch?.[1]) {
    const dz = await fetch(`https://api.deezer.com/track/${deezerMatch[1]}`, { signal: AbortSignal.timeout(5000) }).catch(() => null);
    const data = dz?.ok ? ((await dz.json()) as { title?: string; artist?: { name?: string } }) : null;
    if (!data?.title) return [];
    effectiveQuery = `${data.title} ${data.artist?.name ?? ""}`.trim();
  } else if (/^https?:\/\/open\.spotify\.com\/(track|album|playlist)\//i.test(query)) {
    const sp = await fetch(`https://open.spotify.com/oembed?url=${encodeURIComponent(query)}`, { signal: AbortSignal.timeout(5000) }).catch(() => null);
    const data = sp?.ok ? ((await sp.json()) as { title?: string }) : null;
    if (!data?.title) return [];
    effectiveQuery = data.title;
  }

  // Prefer high-play official Saavn streams (0 bot blocks), then YouTube official search, then Audius
  const officialSaavn = await searchSaavnTracks(effectiveQuery, limit, userId, userTag, 10_000);
  if (officialSaavn.length > 0 && limit === 1) return officialSaavn;

  const ytHits = await searchYoutubeTracks(effectiveQuery, limit, userId, userTag);
  const merged = [...officialSaavn, ...ytHits];
  if (merged.length > 0) return merged.slice(0, limit);

  const audiusHits = await searchAudiusTracks(effectiveQuery, limit, userId, userTag);
  if (audiusHits.length > 0) return audiusHits;

  return searchSaavnTracks(effectiveQuery, limit, userId, userTag, 0);
}

export interface LyricsResult {
  title: string;
  artist: string;
  lyrics: string;
}

/** Fetches synced/plain song lyrics from LRCLIB by title or lyric snippet. */
export async function fetchLyrics(query: string): Promise<LyricsResult | null> {
  try {
    const res = await fetch(`https://lrclib.net/api/search?q=${encodeURIComponent(query.trim())}`, {
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) return null;
    const rows = (await res.json()) as Array<{
      trackName?: string;
      artistName?: string;
      plainLyrics?: string;
      syncedLyrics?: string;
    }>;
    const match = rows.find((r) => r.plainLyrics || r.syncedLyrics);
    if (!match) return null;
    const clean =
      match.plainLyrics?.trim() ||
      match.syncedLyrics?.replace(/\[\d+:\d+(?:\.\d+)?\]\s*/g, "").trim() ||
      "";
    if (!clean) return null;
    return { title: match.trackName ?? query, artist: match.artistName ?? "Unknown Artist", lyrics: clean };
  } catch {
    return null;
  }
}
