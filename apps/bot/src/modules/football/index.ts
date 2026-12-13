import type { BotModule } from "../../core/types.js";
import { cardsCommand } from "./cards/index.js";
import { completionCommand } from "./completion.js";
import { draftCommand, handleDraftButton, handleDraftSelect, teamCommand } from "./draft.js";
import { duelCommand, handleDuelButton } from "./duel.js";
import { handleDuelJoinMessage, handleDuelLobbyButton } from "./duel-lobby.js";
import { handleRealDuelButton } from "./real-duel.js";
import {
  handleInventoryButton,
  handleInventorySelect,
  inventoryCommand,
  playerCommand,
} from "./inventory.js";
import { managerCommand } from "./managers.js";
import { dailyCommand, weeklyCommand } from "./packs.js";
import {
  balanceCommand,
  buyCommand,
  handleShopButton,
  quicksellCommand,
  shopCommand,
} from "./shop.js";
import { handleSpawnButton, handleSpawnMessage, handleSpawnModal } from "./spawns.js";
import { handleTasksButton, tasksCommand } from "./tasks.js";
import { handleTradeButton, handleTradeSelect, tradeCommand } from "./trade.js";

export const footballModule: BotModule = {
  id: "football",
  name: "⚽ Football (DraftDex Mode)",
  description: "Spawns, Daily/Weekly packs, trading, 11-player Draft Squads, and 1v1 Duels",
  commands: [
    dailyCommand,
    weeklyCommand,
    shopCommand,
    buyCommand,
    balanceCommand,
    quicksellCommand,
    tasksCommand,
    inventoryCommand,
    completionCommand,
    cardsCommand,
    playerCommand,
    tradeCommand,
    draftCommand,
    teamCommand,
    managerCommand,
    duelCommand,
  ],
  async onButton(interaction, ctx) {
    if (await handleSpawnButton(interaction, ctx)) return true;
    if (await handleInventoryButton(interaction, ctx)) return true;
    if (await handleShopButton(interaction, ctx)) return true;
    if (await handleTasksButton(interaction, ctx)) return true;
    if (await handleTradeButton(interaction, ctx)) return true;
    if (await handleDraftButton(interaction, ctx)) return true;
    if (await handleDuelLobbyButton(interaction, ctx)) return true;
    if (await handleRealDuelButton(interaction, ctx)) return true;
    if (await handleDuelButton(interaction, ctx)) return true;
    return false;
  },
  async onStringSelect(interaction, ctx) {
    if (await handleInventorySelect(interaction, ctx)) return true;
    if (await handleTradeSelect(interaction, ctx)) return true;
    if (await handleDraftSelect(interaction, ctx)) return true;
    return false;
  },
  async onModal(interaction, ctx) {
    return handleSpawnModal(interaction, ctx);
  },
  async onMessage(message, ctx) {
    await handleDuelJoinMessage(message, ctx);
    await handleSpawnMessage(message, ctx);
  },
};
