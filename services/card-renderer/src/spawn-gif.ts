import {
  RARITY_COLORS,
  encodeSvgFramesToGif,
  escapeXml,
  type CardPlayerInput,
} from "./gif-encoder.js";

/** Produces a masked name hint (e.g. "Kylian Mbappé" -> "K_____ M_____") to aid spawn guesses. */
export function maskPlayerName(name: string): string {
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

function buildSpawnFrameSvg(
  player: CardPlayerInput,
  stepLabel: string,
  clueTitle: string,
  clueValue: string,
  subText: string,
  glowOpacity: string,
): string {
  const theme = RARITY_COLORS[player.rarity];
  return `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="260" viewBox="0 0 480 260">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#0b1220"/>
      <stop offset="100%" stop-color="${theme.bgDark}"/>
    </linearGradient>
  </defs>
  <rect width="480" height="260" rx="18" fill="url(#bg)"/>
  <rect x="8" y="8" width="464" height="244" rx="14" fill="none" stroke="${theme.primary}" stroke-width="3" stroke-opacity="${glowOpacity}"/>

  <!-- Mystery silhouette crest -->
  <rect x="26" y="30" width="122" height="168" rx="14" fill="#131c2e" stroke="${theme.primary}" stroke-width="2"/>
  <circle cx="87" cy="86" r="24" fill="${theme.primary}" fill-opacity="0.25"/>
  <path d="M51 164 C51 130, 123 130, 123 164 Z" fill="${theme.primary}" fill-opacity="0.25"/>
  <text x="87" y="102" text-anchor="middle" fill="${theme.primary}" font-size="38" font-weight="bold" font-family="Helvetica, Arial, sans-serif">?</text>
  <text x="87" y="185" text-anchor="middle" fill="#ffffff" font-size="18" font-weight="bold" font-family="Helvetica, Arial, sans-serif">${player.overall} ${escapeXml(player.exactPos)}</text>

  <!-- Right clue panel -->
  <rect x="166" y="28" width="140" height="26" rx="13" fill="${theme.primary}" fill-opacity="0.18"/>
  <text x="236" y="46" text-anchor="middle" fill="${theme.primary}" font-size="13" font-weight="bold" font-family="Helvetica, Arial, sans-serif">${escapeXml(stepLabel)}</text>

  <text x="168" y="84" fill="#94a3b8" font-size="14" font-weight="bold" font-family="Helvetica, Arial, sans-serif">${escapeXml(clueTitle)}</text>
  <text x="168" y="122" fill="#ffffff" font-size="28" font-weight="bold" font-family="Helvetica, Arial, sans-serif">${escapeXml(clueValue)}</text>
  <text x="168" y="156" fill="#cbd5e1" font-size="16" font-family="Helvetica, Arial, sans-serif">${escapeXml(subText)}</text>

  <!-- Footer hint bar -->
  <rect x="26" y="212" width="428" height="28" rx="8" fill="#0f172a"/>
  <text x="240" y="231" text-anchor="middle" fill="${theme.primary}" font-size="13" font-weight="bold" font-family="Helvetica, Arial, sans-serif">WILD SPAWN • CLICK "CATCH PLAYER!" TO GUESS</text>
</svg>`;
}

/** Renders an animated 4-frame clue GIF so mystery spawns are visual and easier to guess. */
export function renderSpawnGif(player: CardPlayerInput): Buffer {
  const theme = RARITY_COLORS[player.rarity];
  const hint = maskPlayerName(player.name);

  return encodeSvgFramesToGif([
    {
      delayMs: 1100,
      svg: buildSpawnFrameSvg(
        player,
        "CLUE 1 / 4",
        "NATION & POSITION",
        player.nation,
        `Position: ${player.exactPos} (${player.position}) • ${player.overall} OVR`,
        "0.65",
      ),
    },
    {
      delayMs: 1100,
      svg: buildSpawnFrameSvg(
        player,
        "CLUE 2 / 4",
        "CLUB & TIER",
        player.club,
        `Rarity Tier: ${theme.badge}`,
        "1.0",
      ),
    },
    {
      delayMs: 1200,
      svg: buildSpawnFrameSvg(
        player,
        "CLUE 3 / 4",
        "CORE ATTRIBUTES",
        `PAC ${player.pac} • SHO ${player.sho}`,
        `PAS ${player.pas} | DRI ${player.dri} | DEF ${player.def} | PHY ${player.phy}`,
        "0.75",
      ),
    },
    {
      delayMs: 1600,
      svg: buildSpawnFrameSvg(
        player,
        "CLUE 4 / 4",
        "NAME INITIALS HINT",
        hint,
        `${player.club} • ${player.nation}`,
        "1.0",
      ),
    },
  ]);
}
