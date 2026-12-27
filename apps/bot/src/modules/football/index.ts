import type { BotModule } from "../../core/types.js";
import { FOOTBALL_UNIVERSE_COMMANDS } from "./universe/commands/index.js";
import {
  handleUniverseButton,
  handleUniverseModal,
  handleUniverseSelect,
  handleUniverseSpawnMessage,
} from "./universe/commands/interactions.js";

/** Fifth category of The Turtle: Football Club Universe (/football, /fsquad, /fmatch, /fshop, /fadmin). */
export const footballModule: BotModule = {
  id: "football",
  name: "⚽ Football Club Universe",
  description:
    "Found your club, collect cards, fill Football Dex, build 11+5 squads, train & rank up, play live H2H & Chance Circuit, trade, and enter tournaments",
  commands: FOOTBALL_UNIVERSE_COMMANDS,
  async onButton(interaction, ctx) {
    return handleUniverseButton(interaction, ctx);
  },
  async onStringSelect(interaction, ctx) {
    return handleUniverseSelect(interaction, ctx);
  },
  async onModal(interaction, ctx) {
    return handleUniverseModal(interaction, ctx);
  },
  async onMessage(message, ctx) {
    await handleUniverseSpawnMessage(message, ctx);
  },
};
