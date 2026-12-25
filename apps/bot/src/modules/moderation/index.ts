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
import { nickCommand, timeoutCommand, untimeoutCommand } from "./timeout-nick.js";
import { clearwarnsCommand, delwarnCommand, warnCommand, warningsCommand } from "./warnings.js";

/** Complete Dyno-inspired server moderation commands with hierarchy checks & PostgreSQL audit logging. */
export const moderationModule: BotModule = {
  id: "moderation",
  name: "🛡️ Moderation",
  description: "Dyno-style kick, ban, softban, tempban, timeout, warn, purge, roles, slowmode, lock & audit logs",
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
};
