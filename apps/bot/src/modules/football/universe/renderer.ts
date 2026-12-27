/**
 * Stage 6: Cached PNG Card & Pitch Rendering reusing @turtle/card-renderer.
 * Provides automatic text-only fallback if SVG/Resvg rendering fails on any host.
 */

import { renderFormationPitchPng, renderSvgToPng } from "@turtle/card-renderer";
import { RARITY_META, RANK_STAGES } from "./balance.js";
import type { SquadEvaluation } from "./squad-service.js";
import type { OwnedCardView, PlayerTemplateData } from "./types.js";

const VISUAL_VERSION = "v1";
const imageCache = new Map<string, Buffer>();
const MAX_CACHE_ENTRIES = 120;

function cachePut(key: string, buf: Buffer): Buffer {
  if (imageCache.size >= MAX_CACHE_ENTRIES) {
    const oldest = imageCache.keys().next().value;
    if (oldest) imageCache.delete(oldest);
  }
  imageCache.set(key, buf);
  return buf;
}

function escapeXml(text: string): string {
  return text.replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&apos;" }[ch] ?? ch));
}

/** Renders an original Football Club Universe player card PNG with versioned caching & safe fallback. */
export function renderUniverseCardPng(
  template: PlayerTemplateData,
  owned?: Pick<OwnedCardView, "rank" | "trainingLevel" | "effectiveOvr" | "effectiveStats">,
): Buffer | null {
  try {
    const ovr = owned?.effectiveOvr ?? template.baseOvr;
    const rank = owned?.rank ?? 0;
    const tr = owned?.trainingLevel ?? 0;
    const key = `card:${VISUAL_VERSION}:${template.id}:${rank}:${tr}:${ovr}`;
    const hit = imageCache.get(key);
    if (hit) return hit;

    const meta = RARITY_META[template.rarity];
    const hex = `#${meta.color.toString(16).padStart(6, "0")}`;
    const rankInfo = RANK_STAGES[rank] ?? RANK_STAGES[0]!;
    const stats = owned?.effectiveStats ?? template;
    const isGk = template.primaryPos === "GK";

    const statGrid = isGk
      ? `REF ${stats.gkReflexes}  DIV ${stats.gkDiving}  HAN ${stats.gkHandling}  POS ${stats.gkPositioning}`
      : `PAC ${stats.pac}  SHO ${stats.sho}  PAS ${stats.pas}  DRI ${stats.dri}  DEF ${stats.def}  PHY ${stats.phy}`;

    const svg = `<svg width="420" height="540" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="#0b1220"/>
          <stop offset="100%" stop-color="#172554"/>
        </linearGradient>
      </defs>
      <rect width="420" height="540" rx="28" fill="url(#bg)" stroke="${hex}" stroke-width="6"/>
      <rect x="18" y="18" width="384" height="504" rx="18" fill="none" stroke="${hex}" stroke-opacity="0.35" stroke-width="2"/>
      <text x="42" y="88" font-family="sans-serif" font-size="62" font-weight="bold" fill="${hex}">${ovr}</text>
      <text x="46" y="122" font-family="sans-serif" font-size="24" font-weight="bold" fill="#e2e8f0">${escapeXml(template.primaryPos)}</text>
      <text x="378" y="72" text-anchor="end" font-family="sans-serif" font-size="16" font-weight="bold" fill="${hex}">${escapeXml(meta.label.toUpperCase())}</text>
      <text x="378" y="98" text-anchor="end" font-family="sans-serif" font-size="14" fill="#94a3b8">${escapeXml(template.cardVersion.replaceAll("_", " "))}</text>
      <circle cx="210" cy="235" r="78" fill="#0f172a" stroke="${hex}" stroke-width="3"/>
      <text x="210" y="250" text-anchor="middle" font-family="sans-serif" font-size="44" font-weight="bold" fill="#f8fafc">${escapeXml(template.name.split(" ").map((w) => w[0]).join("").slice(0, 2).toUpperCase())}</text>
      <text x="210" y="362" text-anchor="middle" font-family="sans-serif" font-size="26" font-weight="bold" fill="#ffffff">${escapeXml(template.name.slice(0, 22))}</text>
      <text x="210" y="392" text-anchor="middle" font-family="sans-serif" font-size="16" fill="#cbd5e1">${escapeXml(`${template.club} • ${template.nationality}`)}</text>
      <text x="210" y="424" text-anchor="middle" font-family="sans-serif" font-size="14" fill="${hex}">${escapeXml(`Rank: ${rankInfo.name} (+${rankInfo.ovrBonus}) • Train Lv.${tr}`)}</text>
      <rect x="30" y="446" width="360" height="44" rx="10" fill="#0f172a"/>
      <text x="210" y="473" text-anchor="middle" font-family="monospace" font-size="14" font-weight="bold" fill="#f8fafc">${escapeXml(statGrid)}</text>
      <text x="210" y="510" text-anchor="middle" font-family="sans-serif" font-size="13" fill="#94a3b8">${escapeXml(template.playstyles.join(" • ") || "Balanced")}</text>
    </svg>`;

    return cachePut(key, renderSvgToPng(svg));
  } catch {
    return null; // Safe text-only fallback
  }
}

/** Renders the active squad pitch PNG reusing @turtle/card-renderer's formation pitch engine. */
export function renderUniversePitchPng(teamName: string, evaluation: SquadEvaluation): Buffer | null {
  try {
    const slotKey = evaluation.starters.map((s) => `${s.slot.index}:${s.card.id}:${s.card.effectiveOvr}`).join(",");
    const key = `pitch:${VISUAL_VERSION}:${evaluation.preset.formation}:${evaluation.chemistry.total}:${slotKey}`;
    const hit = imageCache.get(key);
    if (hit) return hit;

    const png = renderFormationPitchPng({
      teamName,
      formation: evaluation.preset.formation,
      mentality: evaluation.preset.mentality,
      tacticLabel: `${evaluation.preset.buildUp.replaceAll("_", " ")} • ${evaluation.preset.defensiveApproach.replaceAll("_", " ")}`,
      teamOverall: evaluation.startingXiOvr,
      familiarityPct: evaluation.chemistry.total,
      slots: evaluation.starters.map((s) => ({
        slotIndex: s.slot.index,
        label: s.slot.label,
        role: s.slot.roleGroup,
        xPct: s.slot.xPct,
        yPct: s.slot.yPct,
        player: {
          shortName: s.card.template.name.split(" ").pop() ?? s.card.template.name,
          overall: s.card.effectiveOvr,
          exactPos: s.card.template.primaryPos,
          position: s.slot.roleGroup,
        },
      })),
    });
    return cachePut(key, png);
  } catch {
    return null;
  }
}
