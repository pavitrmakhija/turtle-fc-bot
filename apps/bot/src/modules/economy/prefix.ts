import type { Message, User } from "discord.js";
import type { BotContext } from "../../core/types.js";
import { runBlackjack } from "./blackjack.js";
import { runChecklist } from "./checklist.js";
import { type CoinSide, runCoinflip } from "./coinflip.js";
import { runSlots } from "./gambling.js";
import { econInvFromMessage } from "./helpers.js";
import { runHighLow } from "./highlow.js";
import { runLottery } from "./lottery.js";
import { runMines } from "./mines.js";
import { runCookie, runLeaderboard, runLuckAction } from "./social.js";
import { runAdminAddTuc, runBalance, runDaily, runGive } from "./wallet.js";

const TUC_ALIAS_MAP: Record<string, string> = {
  add: "add",
  balance: "balance",
  bal: "balance",
  cash: "balance",
  cowoncy: "balance",
  money: "balance",
  daily: "daily",
  give: "give",
  send: "give",
  cookie: "cookie",
  pray: "pray",
  curse: "curse",
  checklist: "checklist",
  cl: "checklist",
  quest: "checklist",
  quests: "checklist",
  lb: "lb",
  top: "lb",
  coinflip: "coinflip",
  cf: "coinflip",
  bj: "bj",
  blackjack: "bj",
  slots: "slots",
  slot: "slots",
  s: "slots",
  highlow: "highlow",
  hl: "highlow",
  mines: "mines",
  lottery: "lottery",
  lotto: "lottery",
};

/** Parses `tuc <command>` or `t <command>` prefix invocations cleanly (`t!` stays reserved for Music). */
export function parseTucPrefixInvocation(
  content: string,
): { command: string; args: string[] } | null {
  const trimmed = content.trim();
  let rest: string;
  if (/^tuc(?:\s+|$)/i.test(trimmed)) {
    rest = trimmed.replace(/^tuc\s*/i, "").trim();
    if (!rest) return { command: "balance", args: [] };
  } else if (/^t\s+/i.test(trimmed)) {
    rest = trimmed.replace(/^t\s+/i, "").trim();
    if (!rest) return null;
  } else {
    return null;
  }

  const tokens = rest.split(/\s+/);
  const rawCmd = (tokens[0] ?? "").toLowerCase();
  const mapped = TUC_ALIAS_MAP[rawCmd];
  if (!mapped) return null;
  return { command: mapped, args: tokens.slice(1) };
}

function extractUserId(token?: string): string | null {
  if (!token) return null;
  const match = token.match(/^<@!?(\d{15,22})>$/) ?? token.match(/^(\d{15,22})$/);
  return match?.[1] ?? null;
}

async function resolveUserArg(ctx: BotContext, token?: string): Promise<User | null> {
  const id = extractUserId(token);
  if (!id) return null;
  return ctx.client.users.fetch(id).catch(() => null);
}

/** Handles OwO-style `tuc <cmd>` economy & betting chat commands. */
export async function handleTucPrefixMessage(message: Message, ctx: BotContext): Promise<void> {
  if (!message.guild || message.author.bot) return;
  const parsed = parseTucPrefixInvocation(message.content);
  if (!parsed) return;

  const inv = econInvFromMessage(message);
  const { command, args } = parsed;

  switch (command) {
    case "add": {
      const firstId = extractUserId(args[0]);
      const targetToken = firstId ? args[0] : args[1];
      const amtToken = firstId ? args[1] : args[0];
      const target = await resolveUserArg(ctx, targetToken);
      if (!target || !amtToken) {
        await inv.reply({ content: "❌ Usage: `tuc add @user <amount>`" });
        return;
      }
      await runAdminAddTuc(ctx, inv, target, amtToken);
      return;
    }
    case "balance": {
      const target = (args[0] ? await resolveUserArg(ctx, args[0]) : null) ?? message.author;
      await runBalance(ctx, inv, target);
      return;
    }
    case "daily":
      await runDaily(ctx, inv);
      return;
    case "give": {
      const firstId = extractUserId(args[0]);
      const targetToken = firstId ? args[0] : args[1];
      const amtToken = firstId ? args[1] : args[0];
      const target = await resolveUserArg(ctx, targetToken);
      if (!target || !amtToken) {
        await inv.reply({ content: "❌ Usage: `tuc give @user <amount>`" });
        return;
      }
      await runGive(ctx, inv, target, amtToken);
      return;
    }
    case "cookie": {
      const target = await resolveUserArg(ctx, args[0]);
      if (!target) {
        await inv.reply({ content: "❌ Usage: `tuc cookie @user`" });
        return;
      }
      await runCookie(ctx, inv, target);
      return;
    }
    case "pray":
    case "curse": {
      const target = args[0] ? await resolveUserArg(ctx, args[0]) : command === "pray" ? message.author : null;
      if (!target) {
        await inv.reply({ content: `❌ Usage: \`tuc ${command} @user\`` });
        return;
      }
      await runLuckAction(ctx, inv, target, command);
      return;
    }
    case "checklist":
      await runChecklist(ctx, inv);
      return;
    case "lb": {
      const rawCat = (args[0] ?? "coins").toLowerCase();
      const cat =
        rawCat.startsWith("str") ? "streak"
          : rawCat.startsWith("cook") ? "cookies"
          : rawCat.startsWith("luck") ? "luck"
          : "coins";
      await runLeaderboard(ctx, inv, cat);
      return;
    }
    case "coinflip": {
      if (!args[0]) {
        await inv.reply({ content: "❌ Usage: `tuc cf <amount> [h|t]` (e.g. `tuc cf 500 h`)" });
        return;
      }
      let side: CoinSide = "heads";
      let amt = args[0];
      const a0 = args[0].toLowerCase();
      const a1 = (args[1] ?? "").toLowerCase();
      if (a0 === "t" || a0 === "tails" || a0 === "h" || a0 === "heads") {
        side = a0.startsWith("t") ? "tails" : "heads";
        amt = args[1] ?? "";
      } else if (a1 === "t" || a1 === "tails" || a1 === "h" || a1 === "heads") {
        side = a1.startsWith("t") ? "tails" : "heads";
      }
      if (!amt) {
        await inv.reply({ content: "❌ Usage: `tuc cf <amount> [h|t]` (e.g. `tuc cf 500 h`)" });
        return;
      }
      await runCoinflip(ctx, inv, amt, side);
      return;
    }
    case "bj":
      if (!args[0]) { await inv.reply({ content: "❌ Usage: `tuc bj <amount>`" }); return; }
      await runBlackjack(ctx, inv, args[0]);
      return;
    case "slots":
      if (!args[0]) { await inv.reply({ content: "❌ Usage: `tuc slots <amount>`" }); return; }
      await runSlots(ctx, inv, args[0]);
      return;
    case "highlow":
      if (!args[0]) { await inv.reply({ content: "❌ Usage: `tuc hl <amount>`" }); return; }
      await runHighLow(ctx, inv, args[0]);
      return;
    case "mines": {
      if (!args[0]) { await inv.reply({ content: "❌ Usage: `tuc mines <amount> [bombs]`" }); return; }
      const bombs = args[1] ? Number.parseInt(args[1], 10) : 4;
      await runMines(ctx, inv, args[0], Number.isFinite(bombs) ? bombs : 4);
      return;
    }
    case "lottery":
      await runLottery(ctx, inv, args[0] ?? null);
  }
}
