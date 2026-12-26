import type { BotModule } from "../../core/types.js";
import {
  banCommand,
  kickCommand,
  softbanCommand,
  tempbanCommand,
  unbanCommand,
} from "./actions.js";
import {
  caseCommand,
  modlogCommand,
  modlogsCommand,
  purgeCommand,
  reasonCommand,
} from "./channels-warnings.js";
import { lockCommand, roleCommand, slowmodeCommand, unlockCommand } from "./channel-roles.js";
import { handleModPrefixMessage } from "./prefix.js";
import { nickCommand, timeoutCommand, untimeoutCommand } from "./timeout-nick.js";
import { clearwarnsCommand, delwarnCommand, warnCommand, warningsCommand } from "./warnings.js";

/** Complete Dyno-inspired server moderation commands with -m / @mention aliases & audit logs. */
export const moderationModule: BotModule = {
  id: "moderation",
  name: "🛡️ Moderation",
  description: "Slash + (-m / @TFC) aliases: kick/vanish, ban/execute, timeout/jail, purge/shred & audit logs",
  commands: [
    kickCommand,
    banCommand,
    softbanCommand,
    tempbanCommand,
    unbanCommand,
    timeoutCommand,
    untimeoutCommand,
    nickCommand,
    roleCommand,
    warnCommand,
    warningsCommand,
    delwarnCommand,
    clearwarnsCommand,
    purgeCommand,
    slowmodeCommand,
    lockCommand,
    unlockCommand,
    caseCommand,
    modlogsCommand,
    reasonCommand,
    modlogCommand,
  ],
  async onMessage(message, ctx) {
    await handleModPrefixMessage(message, ctx);
  },
};
