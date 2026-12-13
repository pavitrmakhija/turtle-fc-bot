import axios from "axios";
import type { EphemeralStore } from "./types.js";

/** Verified Full-HD (AAAAC, <12MB) real football GIFs on Tenor CDN. */
export const VERIFIED_FOOTBALL_GIFS = {
  kickoff: "https://media.tenor.com/-2ubbdF2FN8AAAAC/soccer-football.gif",
  pack: "https://media.tenor.com/r2_z2D5GrWYAAAAC/pack-opening.gif",
  finesse: "https://media.tenor.com/Pt6H8IVDt2AAAAAC/free-kick-goal-lionel-messi.gif",
  chip: "https://media.tenor.com/qAbmTxrO2p0AAAAC/r2v-messi.gif",
  power: "https://media.tenor.com/ec8FqQq4WioAAAAC/ronaldo-vs-barcelona-ronaldo-goal.gif",
  trivela: "https://media.tenor.com/cZUQG7Jbsb4AAAAC/quaresma-ricardo-quaresma.gif",
  driven: "https://media.tenor.com/4HY9T2-NFWQAAAAC/haaland-gol.gif",
  bellingham: "https://media.tenor.com/FRIr_b9FfZkAAAAC/jude-bellingham-goal-celebration.gif",
  save: "https://media.tenor.com/guFBt8EgGdIAAAAC/manuelneuer-neuerthewall.gif",
  woodwork: "https://media.tenor.com/4wbAVlYn_nAAAAAC/soccer-ball-kick-goal-post.gif",
  redCard: "https://media.tenor.com/IA1TajVNBnUAAAAC/red-card-world-cup.gif",
  tackle: "https://media.tenor.com/W8pzoaLwZkcAAAAC/de-ligt-slide-tackle.gif",
  halftime: "https://media.tenor.com/4fJgB5fuhcIAAAAC/mourinho-jose-mourinho.gif",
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

async function upgradeToHdTenorGif(thumbUrl: string): Promise<string | null> {
  const hdCandidate = thumbUrl.replace(/AAAAM\//, "AAAAC/");
  try {
    const head = await axios.head(hdCandidate, { timeout: 2000 });
    const size = Number(head.headers["content-length"] ?? "0");
    if (head.status === 200 && size > 0 && size <= 12 * 1024 * 1024) {
      return hdCandidate;
    }
  } catch {
    // Fall back safely
  }
  return null;
}

const SOCCER_URL_HINTS = ["goal", "football", "soccer", "barcelona", "madrid", "city", "arsenal", "liverpool", "bayern", "juventus", "psg", "messi", "ronaldo", "mbappe", "haaland", "neymar", "salah", "bellingham", "ucl", "world-cup", "premier"];

/** Fetches and caches a clear Full-HD media.tenor.com GIF strictly matching the footballer. */
export async function fetchRealTenorGif(
  store: EphemeralStore,
  query: string,
  mustMatchToken?: string,
  fallbackUrl: string = VERIFIED_FOOTBALL_GIFS.goalDefault,
): Promise<string> {
  const slug = normalizeToken(query);
  if (!slug) return fallbackUrl;

  const cacheKey = `turtle:hdgif:v3:${slug}`;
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

    // Only accept a search result if the filename explicitly matches both the surname (>=4 chars) and football context.
    const matched =
      token.length >= 4
        ? filtered.find((u) => {
            const lower = u.toLowerCase();
            return lower.includes(token) && SOCCER_URL_HINTS.some((kw) => lower.includes(kw));
          })
        : undefined;

    const hd = matched ? await upgradeToHdTenorGif(matched) : null;
    const finalUrl = hd ?? fallbackUrl;
    await store.set(cacheKey, finalUrl, GIF_CACHE_TTL_SECONDS);
    return finalUrl;
  } catch {
    return fallbackUrl;
  }
}

/** Fetches a clear HD soccer highlight GIF matched specifically to a footballer's name. */
export async function fetchPlayerHighlightGif(
  store: EphemeralStore,
  playerName: string,
  fallbackUrl: string = VERIFIED_FOOTBALL_GIFS.goalDefault,
): Promise<string> {
  const parts = normalizeToken(playerName).split("-").filter((p) => p.length >= 4);
  const surname = parts[parts.length - 1] ?? "";
  return fetchRealTenorGif(
    store,
    `${playerName} football goal`,
    surname,
    fallbackUrl,
  );
}
