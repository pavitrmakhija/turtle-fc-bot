import fs from "node:fs";
import path from "node:path";
import { SEED_PLAYERS } from "../src/seed-players.js";

async function fetchJson<T>(url: string): Promise<T> {
  const res = await fetch(url, {
    headers: { "User-Agent": "Mozilla/5.0" },
    signal: AbortSignal.timeout(6000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as T;
}

interface RenderzSearchItem {
  assetId: number;
  cardName?: string | null;
  firstName?: string | null;
  lastName?: string | null;
  commonName?: string | null;
  rating: number;
  position: string;
  source?: string | null;
}

interface RenderzDetail {
  position: string;
  potentialPositions?: string[];
  avgStats?: { avg1: number; avg2: number; avg3: number; avg4: number; avg5: number; avg6: number };
  playStyles?: Array<{ titleKey?: string; name?: string }>;
  traits?: Array<string | { title?: string }>;
}

const POSITION_GROUPS: Record<string, "GK" | "DEF" | "MID" | "FWD"> = {
  GK: "GK",
  LB: "DEF", LWB: "DEF", CB: "DEF", RB: "DEF", RWB: "DEF",
  CDM: "MID", CM: "MID", CAM: "MID", LM: "MID", RM: "MID",
  LW: "FWD", RW: "FWD", CF: "FWD", ST: "FWD",
};

function norm(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function mapPlayStyle(raw?: string): string | undefined {
  if (!raw) return undefined;
  const key = raw.toLowerCase();
  if (key.includes("finesse")) return "Finesse Expert";
  if (key.includes("power_shot") || key.includes("long_shot")) return "Long Shot Taker";
  if (key.includes("dead_ball") || key.includes("set_piece")) return "Set Piece Specialist";
  if (key.includes("incisive") || key.includes("long_ball")) return "Bullet Pass";
  if (key.includes("tiki")) return "Tiki-Taka";
  if (key.includes("press")) return "Press Proven";
  if (key.includes("whipped")) return "Whipped Crosser";
  if (key.includes("trickster") || key.includes("technical") || key.includes("rapid")) return "Speed Dribbler";
  if (key.includes("quick_step")) return "Quick Step";
  if (key.includes("anticipate") || key.includes("stand_tackle")) return "Anticipate";
  if (key.includes("intercept")) return "Interceptor";
  if (key.includes("jockey")) return "Jockey";
  if (key.includes("bruiser") || key.includes("slide_tackle")) return "Bruiser";
  if (key.includes("relentless")) return "Engine";
  if (key.includes("aerial") || key.includes("header")) return "Power Header";
  if (key.includes("low_driven") || key.includes("chip")) return "Clinical Finisher";
  if (key.includes("trivela") || key.includes("outside")) return "Outside Foot";
  if (key.includes("footwork") || key.includes("rush") || key.includes("gk")) return "Reflex Keeper";
  return undefined;
}

function normalizeStats(
  avg: NonNullable<RenderzDetail["avgStats"]>,
  targetOverall: number,
  isGk: boolean,
): { pac: number; sho: number; pas: number; dri: number; def: number; phy: number } | undefined {
  const vals = [avg.avg1, avg.avg2, avg.avg3, avg.avg4, avg.avg5, avg.avg6];
  if (vals.some((v) => !Number.isFinite(v) || v <= 0)) return undefined;
  const mean = vals.reduce((a, b) => a + b, 0) / 6;
  if (mean <= 0) return undefined;

  const anchor = isGk ? targetOverall - 1 : Math.max(66, targetOverall - 6);
  const clamp = (v: number, min = 36, max = 98) => Math.max(min, Math.min(max, Math.round(v)));
  return {
    pac: clamp((avg.avg1 / mean) * anchor, isGk ? 45 : 36, 98),
    sho: clamp((avg.avg2 / mean) * anchor, 34, 98),
    pas: clamp((avg.avg3 / mean) * anchor, 42, 98),
    dri: clamp((avg.avg4 / mean) * anchor, 38, 98),
    def: clamp((avg.avg5 / mean) * anchor, isGk ? 45 : 32, 98),
    phy: clamp((avg.avg6 / mean) * anchor, 48, 98),
  };
}

function scoreCandidate(item: RenderzSearchItem, target: (typeof SEED_PLAYERS)[number]): number {
  const src = (item.source ?? "").toUpperCase();
  if (src.includes("SHAPESHIFTER")) return -500;
  const candidatePosGroup = POSITION_GROUPS[item.position] ?? "MID";
  if (target.position === "GK" && candidatePosGroup !== "GK") return -500;
  if (target.position !== "GK" && candidatePosGroup === "GK") return -500;

  const itemFull = norm(`${item.firstName ?? ""} ${item.lastName ?? ""} ${item.cardName ?? ""} ${item.commonName ?? ""}`);
  const targetTokens = norm(target.name).split(" ").filter((t) => t.length >= 3);
  const surname = targetTokens[targetTokens.length - 1] ?? "";
  if (surname && !itemFull.includes(surname)) return -200;

  let score = 0;
  const exactHits = targetTokens.filter((t) => itemFull.includes(t)).length;
  score += exactHits * 25;
  if (item.position === target.exactPos) score += 35;
  else if (candidatePosGroup === target.position) score += 15;

  if (target.rarity === "ICON" && src.includes("ICON")) score += 30;
  else if (target.rarity === "HERO" && src.includes("HERO")) score += 30;
  else if (target.rarity !== "ICON" && target.rarity !== "HERO" && !src.includes("ICON") && !src.includes("HERO")) score += 20;

  score += Math.min(15, item.rating / 10);
  return score;
}

async function searchBestAsset(player: (typeof SEED_PLAYERS)[number]): Promise<RenderzSearchItem | null> {
  const queries = [norm(player.name), norm(player.shortName)].filter((q) => q.length >= 3);
  for (const q of queries) {
    try {
      const data = await fetchJson<{ players?: RenderzSearchItem[] }>(
        `https://renderz.app/api/players/search?keyword=${encodeURIComponent(q)}&scope=all&size=24`,
      );
      const list = data.players ?? [];
      if (list.length === 0) continue;
      const ranked = [...list]
        .map((item) => ({ item, score: scoreCandidate(item, player) }))
        .filter((x) => x.score > 0)
        .sort((a, b) => b.score - a.score);
      if (ranked[0]) return ranked[0].item;
    } catch {
      // Try next query
    }
  }
  return null;
}

async function main() {
  const enrichment: Record<
    number,
    {
      cardImageUrl: string;
      playStyle?: string;
      trait?: string;
      altPositions?: string[];
      pac?: number;
      sho?: number;
      pas?: number;
      dri?: number;
      def?: number;
      phy?: number;
    }
  > = {};

  let matched = 0;
  const batchSize = 8;

  for (let i = 0; i < SEED_PLAYERS.length; i += batchSize) {
    const batch = SEED_PLAYERS.slice(i, i + batchSize);
    await Promise.all(
      batch.map(async (player) => {
        const best = await searchBestAsset(player);
        if (!best) return;

        let detail: RenderzDetail | null = null;
        try {
          const dData = await fetchJson<{ result?: RenderzDetail }>(
            `https://renderz.app/api/player/${best.assetId}`,
          );
          detail = dData.result ?? null;
        } catch {
          // Use card image even if detail call fails
        }

        const entry: (typeof enrichment)[number] = {
          cardImageUrl: `https://renderz.app/og/players/${best.assetId}.jpg`,
        };

        if (detail) {
          const ps = mapPlayStyle(detail.playStyles?.[0]?.titleKey ?? detail.playStyles?.[0]?.name);
          if (ps) entry.playStyle = ps;
          const firstTrait = detail.traits?.[0];
          const traitTitle = typeof firstTrait === "string" ? firstTrait : firstTrait?.title;
          if (traitTitle) entry.trait = traitTitle;

          if (player.position !== "GK" && Array.isArray(detail.potentialPositions) && detail.potentialPositions.length > 0) {
            const mergedAlts = Array.from(
              new Set([
                ...player.altPositions,
                ...detail.potentialPositions.filter((p) => p !== player.exactPos && p !== "GK"),
              ]),
            ).slice(0, 3);
            if (mergedAlts.length > 0) entry.altPositions = mergedAlts;
          }

          if (detail.avgStats) {
            const normStats = normalizeStats(detail.avgStats, player.overall, player.position === "GK");
            if (normStats) Object.assign(entry, normStats);
          }
        }

        enrichment[player.id] = entry;
        matched++;
      }),
    );
    if ((i / batchSize) % 5 === 0) {
      console.log(`Processed ${Math.min(i + batchSize, SEED_PLAYERS.length)}/${SEED_PLAYERS.length} (matched ${matched})...`);
    }
  }

  const outPath = path.resolve(process.cwd(), "src/catalog/renderz-data.ts");
  const content =
    `export interface RenderzEnrichment {\n` +
    `  cardImageUrl: string;\n` +
    `  playStyle?: string;\n` +
    `  trait?: string;\n` +
    `  altPositions?: string[];\n` +
    `  pac?: number;\n` +
    `  sho?: number;\n` +
    `  pas?: number;\n` +
    `  dri?: number;\n` +
    `  def?: number;\n` +
    `  phy?: number;\n` +
    `}\n\n` +
    `export const RENDERZ_ENRICHMENT: Record<number, RenderzEnrichment> = ${JSON.stringify(enrichment, null, 2)};\n`;

  fs.writeFileSync(outPath, content, "utf8");
  console.log(`Done! Enriched ${matched}/${SEED_PLAYERS.length} players into ${outPath}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
