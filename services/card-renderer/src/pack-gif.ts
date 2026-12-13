import {
  RARITY_COLORS,
  encodeSvgFramesToGif,
  escapeXml,
  type CardPlayerInput,
} from "./gif-encoder.js";

function buildClosedPackSvg(title: string, username: string, tilt: number, primary: string, bgDark: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="500" height="280" viewBox="0 0 500 280">
  <rect width="500" height="280" rx="18" fill="${bgDark}"/>
  <rect x="8" y="8" width="484" height="264" rx="14" fill="none" stroke="${primary}" stroke-width="3" stroke-opacity="0.6"/>
  <g transform="translate(250 132) rotate(${tilt}) translate(-250 -132)">
    <rect x="175" y="34" width="150" height="196" rx="16" fill="#131c2e" stroke="${primary}" stroke-width="4"/>
    <text x="250" y="108" text-anchor="middle" fill="${primary}" font-size="22" font-weight="bold" font-family="Helvetica, Arial, sans-serif">TURTLE</text>
    <text x="250" y="138" text-anchor="middle" fill="#ffffff" font-size="16" font-weight="bold" font-family="Helvetica, Arial, sans-serif">FC PACK</text>
    <text x="250" y="182" text-anchor="middle" fill="#94a3b8" font-size="13" font-family="Helvetica, Arial, sans-serif">OPENING...</text>
  </g>
  <text x="250" y="256" text-anchor="middle" fill="#cbd5e1" font-size="14" font-family="Helvetica, Arial, sans-serif">${escapeXml(title)} • ${escapeXml(username)}</text>
</svg>`;
}

function buildWalkoutTeaseSvg(star: CardPlayerInput): string {
  const theme = RARITY_COLORS[star.rarity];
  return `<svg xmlns="http://www.w3.org/2000/svg" width="500" height="280" viewBox="0 0 500 280">
  <rect width="500" height="280" rx="18" fill="${theme.bgDark}"/>
  <rect x="8" y="8" width="484" height="264" rx="14" fill="none" stroke="${theme.primary}" stroke-width="4"/>
  <text x="250" y="64" text-anchor="middle" fill="${theme.primary}" font-size="18" font-weight="bold" font-family="Helvetica, Arial, sans-serif">WALKOUT FLARE • ${theme.badge}</text>
  <text x="250" y="134" text-anchor="middle" fill="#ffffff" font-size="38" font-weight="bold" font-family="Helvetica, Arial, sans-serif">${escapeXml(star.nation.toUpperCase())}</text>
  <text x="250" y="184" text-anchor="middle" fill="#cbd5e1" font-size="24" font-weight="bold" font-family="Helvetica, Arial, sans-serif">${escapeXml(star.exactPos)} • ${escapeXml(star.club)}</text>
  <text x="250" y="236" text-anchor="middle" fill="${theme.primary}" font-size="16" font-family="Helvetica, Arial, sans-serif">Rating Loading...</text>
</svg>`;
}

function buildStarRevealSvg(star: CardPlayerInput): string {
  const theme = RARITY_COLORS[star.rarity];
  return `<svg xmlns="http://www.w3.org/2000/svg" width="500" height="280" viewBox="0 0 500 280">
  <rect width="500" height="280" rx="18" fill="#0b1220"/>
  <rect x="8" y="8" width="484" height="264" rx="14" fill="none" stroke="${theme.primary}" stroke-width="4"/>
  <rect x="28" y="28" width="124" height="224" rx="14" fill="${theme.bgDark}" stroke="${theme.primary}" stroke-width="3"/>
  <text x="90" y="95" text-anchor="middle" fill="${theme.primary}" font-size="44" font-weight="bold" font-family="Helvetica, Arial, sans-serif">${star.overall}</text>
  <text x="90" y="130" text-anchor="middle" fill="#ffffff" font-size="22" font-weight="bold" font-family="Helvetica, Arial, sans-serif">${escapeXml(star.exactPos)}</text>
  <text x="90" y="182" text-anchor="middle" fill="${theme.primary}" font-size="15" font-weight="bold" font-family="Helvetica, Arial, sans-serif">${theme.badge}</text>
  <text x="90" y="216" text-anchor="middle" fill="#cbd5e1" font-size="13" font-family="Helvetica, Arial, sans-serif">${escapeXml(star.nation)}</text>

  <text x="176" y="76" fill="${theme.primary}" font-size="14" font-weight="bold" font-family="Helvetica, Arial, sans-serif">TOP PACK PULL</text>
  <text x="176" y="122" fill="#ffffff" font-size="30" font-weight="bold" font-family="Helvetica, Arial, sans-serif">${escapeXml(star.name)}</text>
  <text x="176" y="154" fill="#cbd5e1" font-size="18" font-family="Helvetica, Arial, sans-serif">${escapeXml(star.club)}</text>
  <text x="176" y="204" fill="#ffffff" font-size="16" font-weight="bold" font-family="Helvetica, Arial, sans-serif">PAC ${star.pac}   SHO ${star.sho}   PAS ${star.pas}</text>
  <text x="176" y="232" fill="#ffffff" font-size="16" font-weight="bold" font-family="Helvetica, Arial, sans-serif">DRI ${star.dri}   DEF ${star.def}   PHY ${star.phy}</text>
</svg>`;
}

function buildLineupSummarySvg(title: string, players: CardPlayerInput[]): string {
  const star = [...players].sort((a, b) => b.overall - a.overall)[0]!;
  const theme = RARITY_COLORS[star.rarity];
  const rows = players
    .map((p, idx) => {
      const c = RARITY_COLORS[p.rarity];
      const y = 66 + idx * 38;
      return `<rect x="26" y="${y}" width="448" height="32" rx="8" fill="#131c2e" stroke="${c.primary}" stroke-width="1.5"/>
  <text x="42" y="${y + 21}" fill="${c.primary}" font-size="14" font-weight="bold" font-family="Helvetica, Arial, sans-serif">${p.overall} ${escapeXml(p.exactPos)}</text>
  <text x="122" y="${y + 21}" fill="#ffffff" font-size="15" font-weight="bold" font-family="Helvetica, Arial, sans-serif">${escapeXml(p.name)}</text>
  <text x="458" y="${y + 21}" text-anchor="end" fill="#94a3b8" font-size="13" font-family="Helvetica, Arial, sans-serif">${escapeXml(p.club)} • ${c.badge}</text>`;
    })
    .join("\n");

  return `<svg xmlns="http://www.w3.org/2000/svg" width="500" height="280" viewBox="0 0 500 280">
  <rect width="500" height="280" rx="18" fill="#0b1220"/>
  <rect x="8" y="8" width="484" height="264" rx="14" fill="none" stroke="${theme.primary}" stroke-width="3"/>
  <text x="250" y="42" text-anchor="middle" fill="${theme.primary}" font-size="18" font-weight="bold" font-family="Helvetica, Arial, sans-serif">${escapeXml(title.toUpperCase())}</text>
  ${rows}
</svg>`;
}

/** Renders an animated 5-frame pack walkout & lineup reveal GIF. */
export function renderPackGif(
  title: string,
  username: string,
  players: CardPlayerInput[],
): Buffer {
  const star = [...players].sort((a, b) => b.overall - a.overall)[0]!;
  const theme = RARITY_COLORS[star.rarity];

  return encodeSvgFramesToGif([
    { delayMs: 450, svg: buildClosedPackSvg(title, username, -4, theme.primary, theme.bgDark) },
    { delayMs: 450, svg: buildClosedPackSvg(title, username, 4, theme.primary, theme.bgDark) },
    { delayMs: 950, svg: buildWalkoutTeaseSvg(star) },
    { delayMs: 1300, svg: buildStarRevealSvg(star) },
    { delayMs: 2400, svg: buildLineupSummarySvg(title, players.slice(0, 5)) },
  ]);
}
