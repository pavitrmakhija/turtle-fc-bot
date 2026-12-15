import type { BotModule } from "../../core/types.js";
import { cardsCommand } from "../football/cards/index.js";
import { completionCommand } from "../football/completion.js";
import {
  handleInventoryButton,
  handleInventorySelect,
  inventoryCommand,
  playerCommand,
} from "../football/inventory.js";
import { dailyCommand, weeklyCommand } from "../football/packs.js";
import {
  balanceCommand,
  buyCommand,
  handleShopButton,
  quicksellCommand,
  shopCommand,
} from "../football/shop.js";
import { handleSpawnButton, handleSpawnMessage, handleSpawnModal } from "../football/spawns.js";
import { handleTasksButton, tasksCommand } from "../football/tasks.js";
import { handleTradeButton, handleTradeSelect, tradeCommand } from "../football/trade.js";

/** Dedicated Turtle Dex mode grouping all card-collecting, pack, shop, spawn, and trading commands. */
export const turtledexModule: BotModule = {
  id: "turtledex",
  name: "🐢 Turtle Dex",
  description: "Catch chat spawns, open packs, upgrade cards, complete the dex, and trade",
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
  ],
  async onButton(interaction, ctx) {
    if (await handleSpawnButton(interaction, ctx)) return true;
    if (await handleInventoryButton(interaction, ctx)) return true;
    if (await handleShopButton(interaction, ctx)) return true;
    if (await handleTasksButton(interaction, ctx)) return true;
    if (await handleTradeButton(interaction, ctx)) return true;
    return false;
  },
  async onStringSelect(interaction, ctx) {
    if (await handleInventorySelect(interaction, ctx)) return true;
    if (await handleTradeSelect(interaction, ctx)) return true;
    return false;
  },
  async onModal(interaction, ctx) {
    return handleSpawnModal(interaction, ctx);
  },
  async onMessage(message, ctx) {
    await handleSpawnMessage(message, ctx);
  },
};
