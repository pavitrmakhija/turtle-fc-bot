import { CLUBS_1_PLAYERS } from "./catalog/clubs-1.js";
import { CLUBS_2_PLAYERS } from "./catalog/clubs-2.js";
import { CLUBS_3_PLAYERS } from "./catalog/clubs-3.js";
import { HERO_PLAYERS } from "./catalog/heroes.js";
import { ICON_PLAYERS } from "./catalog/icons.js";
import type { SeedManager, SeedPlayer } from "./catalog/helpers.js";
import { SEED_MANAGERS } from "./catalog/managers.js";

export type { SeedManager, SeedPlayer };
export { SEED_MANAGERS };

export const SEED_PLAYERS: SeedPlayer[] = [
  ...ICON_PLAYERS,
  ...HERO_PLAYERS,
  ...CLUBS_1_PLAYERS,
  ...CLUBS_2_PLAYERS,
  ...CLUBS_3_PLAYERS,
];
