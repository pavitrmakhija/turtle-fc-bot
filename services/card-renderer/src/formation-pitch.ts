import { Resvg } from "@resvg/resvg-js";
import { escapeXml, type CardPlayerInput } from "./gif-encoder.js";

export interface FormationPitchSlot {
  slotIndex: number;
  label: string;
  role: "GK" | "DEF" | "MID" | "FWD";
  xPct: number;
  yPct: number;
  player?: {
    shortName: string;
    overall: number;
    exactPos: string;
    position: "GK" | "DEF" | "MID" | "FWD";
    rarity?: CardPlayerInput["rarity"];
  };
}

export interface FormationPitchInput {
  teamName: string;
  formation: string;
  mentality: string;
  tacticLabel?: string;
  teamOverall: number;
  familiarityPct: number;
  slots: FormationPitchSlot[];
}

function renderPlayerNode(slot: FormationPitchSlot): string {
  const cx = 26 + (slot.xPct / 100) * 508;
  const cy = 96 + (slot.yPct / 100) * 608;

  if (!slot.player) {
    return `<g transform="translate(${cx}, ${cy})">
    <circle cx="0" cy="-12" r="17" fill="#0f172a" fill-opacity="0.75" stroke="#475569" stroke-width="1.5" stroke-dasharray="3 2"/>
    <text x="0" y="-7" text-anchor="middle" fill="#94a3b8" font-size="14" font-weight="bold" font-family="Helvetica, Arial, sans-serif">+</text>
    <rect x="-20" y="3" width="40" height="15" rx="7" fill="#0f172a" stroke="#334155"/>
    <text x="0" y="14" text-anchor="middle" fill="#cbd5e1" font-size="10" font-weight="bold" font-family="Helvetica, Arial, sans-serif">${escapeXml(slot.label)}</text>
    <rect x="-36" y="21" width="72" height="17" rx="4" fill="#090d16" fill-opacity="0.85"/>
    <text x="0" y="33" text-anchor="middle" fill="#64748b" font-size="10" font-family="Helvetica, Arial, sans-serif">Empty</text>
    <rect x="-24" y="41" width="48" height="4" rx="2" fill="#334155"/>
  </g>`;
  }

  const p = slot.player;
  const inPrimary = p.position === slot.role;
  const ovrBg = inPrimary ? "#84cc16" : "#facc15";
  const fitColor = inPrimary ? "#22c55e" : "#facc15";
  const displayName = p.shortName.length > 12 ? `${p.shortName.slice(0, 11)}.` : p.shortName;

  return `<g transform="translate(${cx}, ${cy})">
    <circle cx="0" cy="-13" r="18" fill="#1e293b" stroke="#cbd5e1" stroke-width="1.8"/>
    <circle cx="0" cy="-18" r="7" fill="#e2e8f0" fill-opacity="0.9"/>
    <path d="M-11 -2 C-11 -10, 11 -10, 11 -2 Z" fill="#38bdf8" fill-opacity="0.85"/>

    <rect x="6" y="-33" width="28" height="18" rx="6" fill="${ovrBg}" stroke="#090d16" stroke-width="1.5"/>
    <text x="20" y="-20" text-anchor="middle" fill="#090d16" font-size="11" font-weight="bold" font-family="Helvetica, Arial, sans-serif">${p.overall}</text>

    <rect x="-21" y="2" width="42" height="16" rx="8" fill="#090d16" stroke="#334155" stroke-width="1"/>
    <text x="0" y="13" text-anchor="middle" fill="#f8fafc" font-size="10" font-weight="bold" font-family="Helvetica, Arial, sans-serif">${escapeXml(slot.label)}</text>

    <rect x="-42" y="20" width="84" height="18" rx="4" fill="#090d16" fill-opacity="0.92"/>
    <text x="0" y="33" text-anchor="middle" fill="#ffffff" font-size="11" font-weight="bold" font-family="Helvetica, Arial, sans-serif">${escapeXml(displayName)}</text>

    <rect x="-22" y="41" width="44" height="4" rx="2" fill="#1e293b"/>
    <rect x="-22" y="41" width="${inPrimary ? 44 : 34}" height="4" rx="2" fill="${fitColor}"/>
  </g>`;
}

/** Renders an FC Mobile-style vertical tactical pitch PNG without rarity clutter. */
export function renderFormationPitchPng(input: FormationPitchInput): Buffer {
  const nodes = input.slots.map(renderPlayerNode).join("\n");
  const tacticDisplay = (input.tacticLabel || input.mentality).slice(0, 26);

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="560" height="740" viewBox="0 0 560 740">
  <defs>
    <linearGradient id="cardBg" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#0d1320"/>
      <stop offset="100%" stop-color="#090d16"/>
    </linearGradient>
    <linearGradient id="pitch" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#14532d"/>
      <stop offset="100%" stop-color="#0f4425"/>
    </linearGradient>
  </defs>

  <rect width="560" height="740" rx="18" fill="url(#cardBg)"/>

  <rect x="16" y="14" width="528" height="68" rx="12" fill="#131c2e" stroke="#1e293b" stroke-width="1.5"/>
  <text x="32" y="41" fill="#ffffff" font-size="19" font-weight="bold" font-family="Helvetica, Arial, sans-serif">${escapeXml(input.teamName.slice(0, 22))}</text>
  <text x="32" y="64" fill="#94a3b8" font-size="13" font-family="Helvetica, Arial, sans-serif">${escapeXml(input.formation)}  •  Familiarity ${input.familiarityPct}%  •  OVR ${input.teamOverall}</text>

  <rect x="316" y="28" width="214" height="32" rx="8" fill="#0b111c" stroke="#334155"/>
  <text x="423" y="49" text-anchor="middle" fill="#22c55e" font-size="12" font-weight="bold" font-family="Helvetica, Arial, sans-serif">${escapeXml(tacticDisplay)}</text>

  <rect x="26" y="96" width="508" height="618" rx="14" fill="url(#pitch)" stroke="#166534" stroke-width="2"/>
  <rect x="26" y="148" width="508" height="52" fill="#ffffff" fill-opacity="0.035"/>
  <rect x="26" y="252" width="508" height="52" fill="#ffffff" fill-opacity="0.035"/>
  <rect x="26" y="356" width="508" height="52" fill="#ffffff" fill-opacity="0.035"/>
  <rect x="26" y="460" width="508" height="52" fill="#ffffff" fill-opacity="0.035"/>
  <rect x="26" y="564" width="508" height="52" fill="#ffffff" fill-opacity="0.035"/>

  <rect x="38" y="108" width="484" height="594" fill="none" stroke="#dcfce7" stroke-width="2" stroke-opacity="0.5"/>
  <line x1="38" y1="405" x2="522" y2="405" stroke="#dcfce7" stroke-width="2" stroke-opacity="0.5"/>
  <circle cx="280" cy="405" r="56" fill="none" stroke="#dcfce7" stroke-width="2" stroke-opacity="0.5"/>
  <circle cx="280" cy="405" r="4" fill="#dcfce7" fill-opacity="0.7"/>

  <rect x="148" y="108" width="264" height="96" fill="none" stroke="#dcfce7" stroke-width="2" stroke-opacity="0.5"/>
  <rect x="214" y="108" width="132" height="36" fill="none" stroke="#dcfce7" stroke-width="2" stroke-opacity="0.5"/>

  <rect x="148" y="606" width="264" height="96" fill="none" stroke="#dcfce7" stroke-width="2" stroke-opacity="0.5"/>
  <rect x="214" y="666" width="132" height="36" fill="none" stroke="#dcfce7" stroke-width="2" stroke-opacity="0.5"/>

  ${nodes}
</svg>`;

  const resvg = new Resvg(svg, {
    font: {
      loadSystemFonts: true,
      defaultFontFamily: "Helvetica",
    },
  });
  return Buffer.from(resvg.render().asPng());
}
