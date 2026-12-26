import type { BotModule } from "../../core/types.js";
import { bjCommand, handleBjButton } from "./blackjack.js";
import { checklistCommand, handleChecklistButton } from "./checklist.js";
import { coinflipCommand, handleCoinflipButton } from "./coinflip.js";
import { handleSlotsButton, slotsCommand } from "./gambling.js";
import { handleHighLowButton, highlowCommand } from "./highlow.js";
import { lotteryCommand } from "./lottery.js";
import { handleMinesButton, minesCommand } from "./mines.js";
import { handleTucPrefixMessage } from "./prefix.js";
import { cookieCommand, curseCommand, lbCommand, prayCommand } from "./social.js";
import { balanceCommand, dailyCommand, giveCommand } from "./wallet.js";

/** Complete OwO-replicated Economy & Betting module powered by TUC (`tuc` prefix & slash). */
export const economyModule: BotModule = {
  id: "economy",
  name: "🪙 Economy (TUC)",
  description: "OwO-style `tuc` wallet, daily streaks, cookies, quests, coinflip, blackjack, slots, mines & lottery",
  commands: [
    balanceCommand,
    dailyCommand,
    giveCommand,
    cookieCommand,
    prayCommand,
    curseCommand,
    checklistCommand,
    lbCommand,
    coinflipCommand,
    bjCommand,
    slotsCommand,
    lotteryCommand,
    highlowCommand,
    minesCommand,
  ],
  async onButton(interaction, ctx) {
    if (await handleChecklistButton(interaction, ctx)) return true;
    if (await handleCoinflipButton(interaction, ctx)) return true;
    if (await handleSlotsButton(interaction, ctx)) return true;
    if (await handleHighLowButton(interaction, ctx)) return true;
    if (await handleBjButton(interaction, ctx)) return true;
    if (await handleMinesButton(interaction, ctx)) return true;
    return false;
  },
  async onMessage(message, ctx) {
    await handleTucPrefixMessage(message, ctx);
  },
};
