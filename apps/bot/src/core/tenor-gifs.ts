import axios from "axios";
import type { EphemeralStore } from "./types.js";

/** Verified Full-HD (AAAAC) real football GIFs on Tenor CDN. */
export const VERIFIED_FOOTBALL_GIFS = {
  kickoff: "https://media.tenor.com/dinC51VdqL4AAAAC/football-ready-for-some-football.gif",
  pack: "https://media.tenor.com/r2_z2D5GrWYAAAAC/pack-opening.gif",
  finesse: "https://media.tenor.com/E4sgPokxowgAAAAC/messi-barcelona.gif", // Messi free kick vs Liverpool
  chip: "https://media.tenor.com/qAbmTxrO2p0AAAAC/r2v-messi.gif",
  power: "https://media.tenor.com/_Sy2O2hf7isAAAAC/ronaldo-cristiano-ronaldo.gif",
  trivela: "https://media.tenor.com/cZUQG7Jbsb4AAAAC/quaresma-ricardo-quaresma.gif",
  driven: "https://media.tenor.com/z85sRZKmPh0AAAAC/mbappe.gif",
  save: "https://media.tenor.com/CIQTqHp6eOgAAAAC/football-save.gif",
  woodwork: "https://media.tenor.com/12aUo7IeAh8AAAAC/fridolina-rolfo-sweden.gif",
  goalDefault: "https://media.tenor.com/z85sRZKmPh0AAAAC/mbappe.gif",
} as const;

const GIF_CACHE_TTL_SECONDS = 86400;

/** Masks a player's name into an initial hint (e.g. "Kylian Mbappé" -> "K_____ M_____"). */
export function maskPlayerNameHint(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .map((word) => {
      const chars = Array.from(word);
      if (chars.length <= 1) return chars[0] ?? "";
      return `${chars[0]}${"_".repeat(Math.min(7, chars.length - 1))}`;
    })
    .join(" ");
}

function normalizeToken(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

async function upgradeToHdTenorGif(thumbUrl: string): Promise<string> {
  const hdCandidate = thumbUrl.replace(/AAAAM\//, "AAAAC/");
  if (hdCandidate === thumbUrl) return thumbUrl;
  try {
    const head = await axios.head(hdCandidate, { timeout: 2000 });
    const size = Number(head.headers["content-length"] ?? "0");
    if (head.status === 200 && size > 0 && size <= 16 * 1024 * 1024) {
      return hdCandidate;
    }
  } catch {
    // Fall back to original verified URL
  }
  return thumbUrl;
}

/** Fetches and caches a clear Full-HD media.tenor.com GIF URL for a query. */
export async function fetchRealTenorGif(
  store: EphemeralStore,
  query: string,
  mustMatchToken?: string,
  fallbackUrl: string = VERIFIED_FOOTBALL_GIFS.goalDefault,
): Promise<string> {
  const slug = normalizeToken(query);
  if (!slug) return fallbackUrl;

  const cacheKey = `turtle:hdgif:v2:${slug}`;
  const cached = await store.get(cacheKey);
  if (cached) return cached;

  try {
    const res = await axios.get<string>(
      `https://tenor.com/search/${encodeURIComponent(slug)}-gifs`,
      {
        timeout: 2500,
        headers: { "User-Agent": "Mozilla/5.0" },
        responseType: "text",
      },
    );
    const matches = res.data.match(/https:\/\/media\.tenor\.com\/[^"']+\.gif/g) ?? [];
    const token = mustMatchToken ? normalizeToken(mustMatchToken) : "";
    const filtered = matches.filter((u) => !u.includes("favicon"));
    const bestThumb =
      (token ? filtered.find((u) => u.toLowerCase().includes(token)) : undefined) ??
      filtered[0];

    const finalUrl = bestThumb ? await upgradeToHdTenorGif(bestThumb) : fallbackUrl;
    await store.set(cacheKey, finalUrl, GIF_CACHE_TTL_SECONDS);
    return finalUrl;
  } catch {
    return fallbackUrl;
  }
}

/** Fetches a clear HD highlight GIF matched specifically to a footballer's name. */
export async function fetchPlayerHighlightGif(
  store: EphemeralStore,
  playerName: string,
): Promise<string> {
  const parts = normalizeToken(playerName).split("-").filter((p) => p.length >= 3);
  const surname = parts[parts.length - 1] ?? "";
  return fetchRealTenorGif(
    store,
    `${playerName} football`,
    surname,
    VERIFIED_FOOTBALL_GIFS.goalDefault,
  );
}
