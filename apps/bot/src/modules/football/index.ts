import type { BotModule } from "../../core/types.js";
import { draftCommand, handleDraftButton, handleDraftSelect, teamCommand } from "./draft.js";
import { duelCommand, handleDuelButton } from "./duel.js";
import { handleDuelJoinMessage, handleDuelLobbyButton } from "./duel-lobby.js";
import { managerCommand } from "./managers.js";
import { handleRealDuelButton } from "./real-duel.js";

export const footballModule: BotModule = {
  id: "football",
  name: "⚽ Ultimate XI & Stadium Duels",
  description: "Build your 11-player Ultimate XI, equip Managers, and battle in 1v1–5v5 Simulation & Real-Duels",
  commands: [
    draftCommand,
    teamCommand,
    managerCommand,
    duelCommand,
  ],
  async onButton(interaction, ctx) {
    if (await handleDraftButton(interaction, ctx)) return true;
    if (await handleDuelLobbyButton(interaction, ctx)) return true;
    if (await handleRealDuelButton(interaction, ctx)) return true;
    if (await handleDuelButton(interaction, ctx)) return true;
    return false;
  },
  async onStringSelect(interaction, ctx) {
    if (await handleDraftSelect(interaction, ctx)) return true;
    return false;
  },
  async onMessage(message, ctx) {
    await handleDuelJoinMessage(message, ctx);
  },
};
