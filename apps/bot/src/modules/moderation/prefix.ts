import type { Message, TextChannel, User } from "discord.js";
import type { BotContext } from "../../core/types.js";
import { runBan, runKick, runSoftban, runTempban, runUnban } from "./actions.js";
import { parseModPrefixInvocation } from "./aliases.js";
import { runLock, runRole, runSlowmode, runUnlock } from "./channel-roles.js";
import { runCase, runModlog, runModlogs, runPurge, runReason } from "./channels-warnings.js";
import { modInvFromMessage } from "./helpers.js";
import { runNick, runTimeout, runUntimeout } from "./timeout-nick.js";
import { runClearwarns, runDelwarn, runWarn, runWarnings } from "./warnings.js";

function extractId(token?: string): string | null {
  if (!token) return null;
  const match = token.match(/^<@[!&]?(\d{15,22})>$/) ?? token.match(/^<#(\d{15,22})>$/) ?? token.match(/^(\d{15,22})$/);
  return match?.[1] ?? null;
}

async function resolveUserArg(ctx: BotContext, token?: string): Promise<User | null> {
  const id = extractId(token);
  if (!id) return null;
  return ctx.client.users.fetch(id).catch(() => null);
}

/** Handles `-m <cmd/alias> ...` and `@TheTurtle <cmd/alias> ...` moderation messages. */
export async function handleModPrefixMessage(message: Message, ctx: BotContext): Promise<void> {
  if (!message.guild || message.author.bot) return;
  const parsed = parseModPrefixInvocation(message.content, ctx.client.user?.id);
  if (!parsed) return;

  const inv = modInvFromMessage(message);
  if (!inv) return;

  const moderator =
    message.member ?? (await message.guild.members.fetch(message.author.id).catch(() => null));
  if (!moderator || !moderator.permissions.has(parsed.meta.requiredPerm)) {
    await inv.reply({ content: `❌ You need the **${parsed.meta.permLabel}** permission to use \`${parsed.meta.og}\` / \`${parsed.meta.alias}\`.` });
    return;
  }

  const tokens = parsed.argsText ? parsed.argsText.split(/\s+/) : [];
  const restFrom = (idx: number) => tokens.slice(idx).join(" ").trim() || undefined;
  const usageHint = `❌ Usage: \`-m ${parsed.meta.alias} ${parsed.meta.usage}\` *(or \`/${parsed.meta.og}\`)*`;

  switch (parsed.meta.og) {
    case "kick": {
      const user = await resolveUserArg(ctx, tokens[0]);
      if (!user) { await inv.reply({ content: usageHint }); return; }
      await runKick(ctx, inv, user, restFrom(1));
      return;
    }
    case "ban": {
      const user = await resolveUserArg(ctx, tokens[0]);
      if (!user) { await inv.reply({ content: usageHint }); return; }
      await runBan(ctx, inv, user, restFrom(1));
      return;
    }
    case "softban": {
      const user = await resolveUserArg(ctx, tokens[0]);
      if (!user) { await inv.reply({ content: usageHint }); return; }
      const maybeDays = Number.parseInt(tokens[1] ?? "", 10);
      const hasDays = Number.isInteger(maybeDays) && maybeDays >= 1 && maybeDays <= 7;
      await runSoftban(ctx, inv, user, hasDays ? maybeDays : 7, restFrom(hasDays ? 2 : 1));
      return;
    }
    case "tempban": {
      const user = await resolveUserArg(ctx, tokens[0]);
      if (!user || !tokens[1]) { await inv.reply({ content: usageHint }); return; }
      await runTempban(ctx, inv, user, tokens[1], restFrom(2));
      return;
    }
    case "unban": {
      const id = extractId(tokens[0]);
      if (!id) { await inv.reply({ content: usageHint }); return; }
      await runUnban(ctx, inv, id, restFrom(1));
      return;
    }
    case "timeout": {
      const user = await resolveUserArg(ctx, tokens[0]);
      if (!user || !tokens[1]) { await inv.reply({ content: usageHint }); return; }
      await runTimeout(ctx, inv, user, tokens[1], restFrom(2));
      return;
    }
    case "untimeout": {
      const user = await resolveUserArg(ctx, tokens[0]);
      if (!user) { await inv.reply({ content: usageHint }); return; }
      await runUntimeout(ctx, inv, user, restFrom(1));
      return;
    }
    case "nick": {
      const user = await resolveUserArg(ctx, tokens[0]);
      if (!user) { await inv.reply({ content: usageHint }); return; }
      await runNick(ctx, inv, user, restFrom(1));
      return;
    }
    case "role": {
      const action = (tokens[0] ?? "").toLowerCase();
      const user = await resolveUserArg(ctx, tokens[1]);
      const roleId = extractId(tokens[2]);
      const role = roleId ? await message.guild.roles.fetch(roleId).catch(() => null) : null;
      if ((action !== "add" && action !== "remove" && action !== "toggle") || !user || !role) {
        await inv.reply({ content: usageHint });
        return;
      }
      await runRole(inv, action, user, role);
      return;
    }
    case "warn": {
      const user = await resolveUserArg(ctx, tokens[0]);
      const reason = restFrom(1);
      if (!user || !reason) { await inv.reply({ content: usageHint }); return; }
      await runWarn(ctx, inv, user, reason);
      return;
    }
    case "warnings": {
      const user = await resolveUserArg(ctx, tokens[0]);
      if (!user) { await inv.reply({ content: usageHint }); return; }
      await runWarnings(ctx, inv, user);
      return;
    }
    case "delwarn": {
      const id = Number.parseInt(tokens[0] ?? "", 10);
      if (!Number.isInteger(id)) { await inv.reply({ content: usageHint }); return; }
      await runDelwarn(ctx, inv, id);
      return;
    }
    case "clearwarns": {
      const user = await resolveUserArg(ctx, tokens[0]);
      if (!user) { await inv.reply({ content: usageHint }); return; }
      await runClearwarns(ctx, inv, user);
      return;
    }
    case "case": {
      const id = Number.parseInt(tokens[0] ?? "", 10);
      if (!Number.isInteger(id)) { await inv.reply({ content: usageHint }); return; }
      await runCase(ctx, inv, id);
      return;
    }
    case "modlogs": {
      const user = await resolveUserArg(ctx, tokens[0]);
      if (!user) { await inv.reply({ content: usageHint }); return; }
      await runModlogs(ctx, inv, user);
      return;
    }
    case "reason": {
      const id = Number.parseInt(tokens[0] ?? "", 10);
      const reason = restFrom(1);
      if (!Number.isInteger(id) || !reason) { await inv.reply({ content: usageHint }); return; }
      await runReason(ctx, inv, id, reason);
      return;
    }
    case "modlog": {
      const chId = extractId(tokens[0]);
      await runModlog(ctx, inv, chId);
      return;
    }
    case "purge": {
      const amt = Number.parseInt(tokens[0] ?? "", 10);
      if (!Number.isInteger(amt)) { await inv.reply({ content: usageHint }); return; }
      const filterUser = tokens[1] ? await resolveUserArg(ctx, tokens[1]) : null;
      await runPurge(ctx, inv, amt, filterUser);
      return;
    }
    case "slowmode": {
      const sec = Number.parseInt(tokens[0] ?? "", 10);
      if (!Number.isInteger(sec)) { await inv.reply({ content: usageHint }); return; }
      const chId = extractId(tokens[1]);
      const ch = chId ? (await message.guild.channels.fetch(chId).catch(() => null)) as TextChannel | null : null;
      await runSlowmode(inv, sec, ch);
      return;
    }
    case "lock": {
      const chId = extractId(tokens[0]);
      const ch = chId ? (await message.guild.channels.fetch(chId).catch(() => null)) as TextChannel | null : null;
      await runLock(inv, ch, restFrom(chId ? 1 : 0));
      return;
    }
    case "unlock": {
      const chId = extractId(tokens[0]);
      const ch = chId ? (await message.guild.channels.fetch(chId).catch(() => null)) as TextChannel | null : null;
      await runUnlock(inv, ch);
    }
  }
}
