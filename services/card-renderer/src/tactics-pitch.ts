import { Resvg } from "@resvg/resvg-js";
import { escapeXml } from "./gif-encoder.js";

export interface TacticsPitchInput {
  homeClub: string;
  awayClub: string;
  homeScore: number;
  awayScore: number;
  minute: number;
  phase: "BUILD_UP" | "ATTACK_BOX" | "FINISHED";
  possession: "HOME" | "AWAY";
  homeXG: number;
  awayXG: number;
  homePossession: number;
  homeStamina: number;
  awayStamina: number;
  homeMomentum: number;
  awayMomentum: number;
  attackerLabel: string;
  attackerTrait: string;
  defenderLabel: string;
  defenderTrait: string;
  bannerText: string;
}

/** Renders an EA FC 26 broadcast HUD + 2D tactical pitch PNG for live Discord embeds. */
export function renderTacticsPitchPng(input: TacticsPitchInput): Buffer {
  const halfLabel =
    input.phase === "FINISHED"
      ? "FULL TIME"
      : input.minute <= 45
        ? "1ST HALF"
        : "2ND HALF";

  // Ball X coordinate moves toward defending goal based on phase & possession.
  let ballX = 280;
  if (input.phase === "BUILD_UP") {
    ballX = input.possession === "HOME" ? 315 : 245;
  } else if (input.phase === "ATTACK_BOX") {
    ballX = input.possession === "HOME" ? 452 : 108;
  }
  const ballY = 148;
  const atkArrow = input.possession === "HOME" ? "▶▶" : "◀◀";
  const accent = input.phase === "ATTACK_BOX" ? "#f97316" : "#22c55e";

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="560" height="310" viewBox="0 0 560 310">
  <defs>
    <linearGradient id="hud" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#090d16"/>
      <stop offset="50%" stop-color="#111827"/>
      <stop offset="100%" stop-color="#090d16"/>
    </linearGradient>
    <linearGradient id="turf" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#0f5132"/>
      <stop offset="100%" stop-color="#0a3622"/>
    </linearGradient>
  </defs>

  <rect width="560" height="310" rx="16" fill="#070b12"/>

  <!-- Top Broadcast Scoreboard -->
  <rect x="12" y="10" width="536" height="44" rx="10" fill="url(#hud)" stroke="#1e293b" stroke-width="1.5"/>
  <rect x="238" y="14" width="84" height="36" rx="8" fill="#16a34a"/>
  <text x="280" y="39" text-anchor="middle" fill="#ffffff" font-size="22" font-weight="bold" font-family="Helvetica, Arial, sans-serif">${input.homeScore}  :  ${input.awayScore}</text>

  <text x="226" y="37" text-anchor="end" fill="#f8fafc" font-size="15" font-weight="bold" font-family="Helvetica, Arial, sans-serif">${escapeXml(input.homeClub.slice(0, 16))}</text>
  <text x="334" y="37" text-anchor="start" fill="#f8fafc" font-size="15" font-weight="bold" font-family="Helvetica, Arial, sans-serif">${escapeXml(input.awayClub.slice(0, 16))}</text>

  <rect x="18" y="18" width="66" height="28" rx="6" fill="#0f172a" stroke="#334155"/>
  <text x="51" y="37" text-anchor="middle" fill="#38bdf8" font-size="14" font-weight="bold" font-family="Helvetica, Arial, sans-serif">${input.minute}&apos;</text>

  <rect x="464" y="18" width="78" height="28" rx="6" fill="#0f172a" stroke="#334155"/>
  <text x="503" y="36" text-anchor="middle" fill="#cbd5e1" font-size="11" font-weight="bold" font-family="Helvetica, Arial, sans-serif">${halfLabel}</text>

  <!-- 2D Pitch Surface -->
  <rect x="20" y="64" width="520" height="172" rx="12" fill="url(#turf)" stroke="#34d399" stroke-width="2" stroke-opacity="0.55"/>
  <!-- Mow stripes -->
  <rect x="72" y="65" width="52" height="170" fill="#ffffff" fill-opacity="0.03"/>
  <rect x="176" y="65" width="52" height="170" fill="#ffffff" fill-opacity="0.03"/>
  <rect x="280" y="65" width="52" height="170" fill="#ffffff" fill-opacity="0.03"/>
  <rect x="384" y="65" width="52" height="170" fill="#ffffff" fill-opacity="0.03"/>
  <rect x="488" y="65" width="51" height="170" fill="#ffffff" fill-opacity="0.03"/>

  <!-- Pitch markings -->
  <line x1="280" y1="64" x2="280" y2="236" stroke="#ecfdf5" stroke-width="1.5" stroke-opacity="0.5"/>
  <circle cx="280" cy="150" r="32" fill="none" stroke="#ecfdf5" stroke-width="1.5" stroke-opacity="0.5"/>
  <circle cx="280" cy="150" r="3" fill="#ecfdf5" fill-opacity="0.7"/>
  <!-- Penalty Boxes -->
  <rect x="20" y="102" width="66" height="96" fill="none" stroke="#ecfdf5" stroke-width="1.5" stroke-opacity="0.5"/>
  <rect x="474" y="102" width="66" height="96" fill="none" stroke="#ecfdf5" stroke-width="1.5" stroke-opacity="0.5"/>
  <rect x="20" y="126" width="22" height="48" fill="none" stroke="#ecfdf5" stroke-width="1.5" stroke-opacity="0.5"/>
  <rect x="518" y="126" width="22" height="48" fill="none" stroke="#ecfdf5" stroke-width="1.5" stroke-opacity="0.5"/>

  <!-- Zone Highlight & Ball -->
  <circle cx="${ballX}" cy="${ballY}" r="24" fill="${accent}" fill-opacity="0.22" stroke="${accent}" stroke-width="2" stroke-dasharray="4 3"/>
  <circle cx="${ballX}" cy="${ballY}" r="9" fill="#ffffff" stroke="#0f172a" stroke-width="2"/>
  <text x="${ballX}" y="${ballY - 30}" text-anchor="middle" fill="#ffffff" font-size="12" font-weight="bold" font-family="Helvetica, Arial, sans-serif">${atkArrow}</text>

  <!-- Active Duel Matchup Overlay Banner -->
  <rect x="34" y="182" width="492" height="44" rx="9" fill="#090d16" fill-opacity="0.90" stroke="${accent}" stroke-width="1.5"/>
  <text x="48" y="201" fill="#38bdf8" font-size="12" font-weight="bold" font-family="Helvetica, Arial, sans-serif">⚔️ ${escapeXml(input.attackerLabel)}</text>
  <text x="48" y="218" fill="#94a3b8" font-size="11" font-family="Helvetica, Arial, sans-serif">${escapeXml(input.attackerTrait)}</text>

  <text x="280" y="209" text-anchor="middle" fill="#facc15" font-size="12" font-weight="bold" font-family="Helvetica, Arial, sans-serif">VS</text>

  <text x="512" y="201" text-anchor="end" fill="#fb7185" font-size="12" font-weight="bold" font-family="Helvetica, Arial, sans-serif">${escapeXml(input.defenderLabel)} 🛡️</text>
  <text x="512" y="218" text-anchor="end" fill="#94a3b8" font-size="11" font-family="Helvetica, Arial, sans-serif">${escapeXml(input.defenderTrait)}</text>

  <!-- Top Pitch Status Pill -->
  <rect x="148" y="72" width="264" height="22" rx="11" fill="#090d16" fill-opacity="0.86" stroke="#334155"/>
  <text x="280" y="87" text-anchor="middle" fill="#f8fafc" font-size="11" font-weight="bold" font-family="Helvetica, Arial, sans-serif">${escapeXml(input.bannerText)}</text>

  <!-- Bottom EA FC Telemetry Strip -->
  <rect x="12" y="246" width="536" height="52" rx="10" fill="#0f172a" stroke="#1e293b"/>
  <text x="26" y="267" fill="#cbd5e1" font-size="12" font-weight="bold" font-family="Helvetica, Arial, sans-serif">POSS ${input.homePossession}% — ${100 - input.homePossession}%</text>
  <text x="280" y="267" text-anchor="middle" fill="#facc15" font-size="12" font-weight="bold" font-family="Helvetica, Arial, sans-serif">xG ${input.homeXG.toFixed(2)} — ${input.awayXG.toFixed(2)}</text>
  <text x="534" y="267" text-anchor="end" fill="#38bdf8" font-size="12" font-weight="bold" font-family="Helvetica, Arial, sans-serif">MOMENTUM ${input.homeMomentum}/3 — ${input.awayMomentum}/3</text>

  <!-- Stamina bars -->
  <text x="26" y="287" fill="#94a3b8" font-size="11" font-family="Helvetica, Arial, sans-serif">STAMINA ${input.homeStamina}%</text>
  <rect x="108" y="278" width="120" height="8" rx="4" fill="#1e293b"/>
  <rect x="108" y="278" width="${Math.round(1.2 * Math.max(0, Math.min(100, input.homeStamina)))}" height="8" rx="4" fill="#22c55e"/>

  <rect x="332" y="278" width="120" height="8" rx="4" fill="#1e293b"/>
  <rect x="332" y="278" width="${Math.round(1.2 * Math.max(0, Math.min(100, input.awayStamina)))}" height="8" rx="4" fill="#38bdf8"/>
  <text x="534" y="287" text-anchor="end" fill="#94a3b8" font-size="11" font-family="Helvetica, Arial, sans-serif">${input.awayStamina}% STAMINA</text>
</svg>`;

  const resvg = new Resvg(svg, {
    font: {
      loadSystemFonts: true,
      defaultFontFamily: "Helvetica",
    },
  });
  return Buffer.from(resvg.render().asPng());
}
