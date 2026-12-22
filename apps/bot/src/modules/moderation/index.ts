import type { BotModule } from "../../core/types.js";
import {
  banCommand,
  kickCommand,
  nickCommand,
  timeoutCommand,
  unbanCommand,
  untimeoutCommand,
} from "./actions.js";
import {
  clearwarnsCommand,
  lockCommand,
  modlogCommand,
  purgeCommand,
  slowmodeCommand,
  unlockCommand,
  warnCommand,
  warningsCommand,
} from "./channels-warnings.js";

/** Dyno-style server moderation commands with role-hierarchy enforcement and PostgreSQL audit logs. */
export const moderationModule: BotModule = {
  id: "moderation",
  name: "🛡️ Moderation",
  description: "Kick, ban, timeout, warn, purge, slowmode, lock, and audit logging",
  commands: [
    kickCommand,
    banCommand,
    unbanCommand,
    timeoutCommand,
    untimeoutCommand,
    nickCommand,
    purgeCommand,
    warnCommand,
    warningsCommand,
    clearwarnsCommand,
    modlogCommand,
    slowmodeCommand,
    lockCommand,
    unlockCommand,
  ],
};
