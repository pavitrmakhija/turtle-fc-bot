import { CLUBS_1_PLAYERS } from "./catalog/clubs-1.js";
import { CLUBS_2_PLAYERS } from "./catalog/clubs-2.js";
import { CLUBS_3_PLAYERS } from "./catalog/clubs-3.js";
import { HERO_PLAYERS } from "./catalog/heroes.js";
import { ICON_PLAYERS } from "./catalog/icons.js";
import { RENDERZ_ENRICHMENT } from "./catalog/renderz-data.js";
import type { SeedManager, SeedPlayer } from "./catalog/helpers.js";
import { SEED_MANAGERS } from "./catalog/managers.js";

export type { SeedManager, SeedPlayer };
export { SEED_MANAGERS };

const BASE_PLAYERS: SeedPlayer[] = [
  ...ICON_PLAYERS,
  ...HERO_PLAYERS,
  ...CLUBS_1_PLAYERS,
  ...CLUBS_2_PLAYERS,
  ...CLUBS_3_PLAYERS,
];

export const SEED_PLAYERS: SeedPlayer[] = BASE_PLAYERS.map((player) => {
  const rz = RENDERZ_ENRICHMENT[player.id];
  if (!rz) return player;
  return {
    ...player,
    cardImageUrl: rz.cardImageUrl,
    ...(rz.playStyle ? { playStyle: rz.playStyle } : {}),
    ...(rz.trait ? { trait: rz.trait } : {}),
    ...(rz.altPositions && player.position !== "GK" ? { altPositions: rz.altPositions } : {}),
    ...(rz.pac !== undefined ? { pac: rz.pac } : {}),
    ...(rz.sho !== undefined ? { sho: rz.sho } : {}),
    ...(rz.pas !== undefined ? { pas: rz.pas } : {}),
    ...(rz.dri !== undefined ? { dri: rz.dri } : {}),
    ...(rz.def !== undefined ? { def: rz.def } : {}),
    ...(rz.phy !== undefined ? { phy: rz.phy } : {}),
  };
});
