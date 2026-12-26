import { PermissionFlagsBits, type PermissionResolvable } from "discord.js";

export type ModOgCommand =
  | "kick"
  | "ban"
  | "softban"
  | "tempban"
  | "unban"
  | "timeout"
  | "untimeout"
  | "nick"
  | "role"
  | "warn"
  | "warnings"
  | "delwarn"
  | "clearwarns"
  | "case"
  | "modlogs"
  | "reason"
  | "modlog"
  | "purge"
  | "slowmode"
  | "lock"
  | "unlock";

export interface ModCommandMeta {
  og: ModOgCommand;
  alias: string;
  requiredPerm: PermissionResolvable;
  permLabel: string;
  usage: string;
}

export const MOD_ALIAS_TABLE: readonly ModCommandMeta[] = [
  { og: "kick", alias: "vanish", requiredPerm: PermissionFlagsBits.KickMembers, permLabel: "Kick Members", usage: "@user [reason]" },
  { og: "ban", alias: "execute", requiredPerm: PermissionFlagsBits.BanMembers, permLabel: "Ban Members", usage: "@user [reason]" },
  { og: "softban", alias: "scrub", requiredPerm: PermissionFlagsBits.BanMembers, permLabel: "Ban Members", usage: "@user [delete_days] [reason]" },
  { og: "tempban", alias: "sentence", requiredPerm: PermissionFlagsBits.BanMembers, permLabel: "Ban Members", usage: "@user <duration> [reason]" },
  { og: "unban", alias: "revive", requiredPerm: PermissionFlagsBits.BanMembers, permLabel: "Ban Members", usage: "<user_id> [reason]" },
  { og: "timeout", alias: "jail", requiredPerm: PermissionFlagsBits.ModerateMembers, permLabel: "Timeout Members", usage: "@user <duration> [reason]" },
  { og: "untimeout", alias: "bail", requiredPerm: PermissionFlagsBits.ModerateMembers, permLabel: "Timeout Members", usage: "@user [reason]" },
  { og: "nick", alias: "identity", requiredPerm: PermissionFlagsBits.ManageNicknames, permLabel: "Manage Nicknames", usage: "@user [nickname]" },
  { og: "role", alias: "entitle", requiredPerm: PermissionFlagsBits.ManageRoles, permLabel: "Manage Roles", usage: "<add|remove|toggle> @user @role" },

  { og: "warn", alias: "strike", requiredPerm: PermissionFlagsBits.ModerateMembers, permLabel: "Timeout Members", usage: "@user <reason>" },
  { og: "warnings", alias: "crime", requiredPerm: PermissionFlagsBits.ModerateMembers, permLabel: "Timeout Members", usage: "@user" },
  { og: "delwarn", alias: "waive", requiredPerm: PermissionFlagsBits.ModerateMembers, permLabel: "Timeout Members", usage: "<warning_id>" },
  { og: "clearwarns", alias: "purify", requiredPerm: PermissionFlagsBits.ModerateMembers, permLabel: "Timeout Members", usage: "@user" },
  { og: "case", alias: "verdict", requiredPerm: PermissionFlagsBits.ModerateMembers, permLabel: "Timeout Members", usage: "<case_id>" },
  { og: "modlogs", alias: "record", requiredPerm: PermissionFlagsBits.ModerateMembers, permLabel: "Timeout Members", usage: "@user" },
  { og: "reason", alias: "revise", requiredPerm: PermissionFlagsBits.ModerateMembers, permLabel: "Timeout Members", usage: "<case_id> <new_reason>" },
  { og: "modlog", alias: "archive", requiredPerm: PermissionFlagsBits.ManageGuild, permLabel: "Manage Server", usage: "[#channel]" },

  { og: "purge", alias: "shred", requiredPerm: PermissionFlagsBits.ManageMessages, permLabel: "Manage Messages", usage: "<amount> [@user]" },
  { og: "slowmode", alias: "throttle", requiredPerm: PermissionFlagsBits.ManageChannels, permLabel: "Manage Channels", usage: "<seconds> [#channel]" },
  { og: "lock", alias: "lockdown", requiredPerm: PermissionFlagsBits.ManageChannels, permLabel: "Manage Channels", usage: "[#channel] [reason]" },
  { og: "unlock", alias: "reopen", requiredPerm: PermissionFlagsBits.ManageChannels, permLabel: "Manage Channels", usage: "[#channel]" },
];

const LOOKUP = new Map<string, ModCommandMeta>();
for (const entry of MOD_ALIAS_TABLE) {
  LOOKUP.set(entry.og, entry);
  LOOKUP.set(entry.alias, entry);
}

/** Resolves either an OG moderation name or its themed alias to metadata. */
export function resolveModMeta(token: string): ModCommandMeta | null {
  return LOOKUP.get(token.trim().toLowerCase()) ?? null;
}

/** Formats a Discord slash command description including its themed alias within 100 chars. */
export function descWithAlias(og: ModOgCommand, baseDesc: string): string {
  const meta = LOOKUP.get(og);
  if (!meta) return baseDesc.slice(0, 100);
  const full = `${baseDesc} • Alias: ${meta.alias}`;
  return full.length <= 100 ? full : `[${meta.alias}] ${baseDesc}`.slice(0, 100);
}

/** Parses `-m <cmd> ...` or `<@botId> [-m] <cmd> ...` chat invocations. */
export function parseModPrefixInvocation(
  content: string,
  botId?: string,
): { meta: ModCommandMeta; argsText: string } | null {
  const trimmed = content.trim();
  let rest: string | null = null;

  if (/^-m(?:\s+|$)/i.test(trimmed)) {
    rest = trimmed.replace(/^-m\s*/i, "");
  } else if (botId) {
    const mentionRegex = new RegExp(`^<@!?${botId}>(?:\\s+|$)`);
    if (mentionRegex.test(trimmed)) {
      rest = trimmed.replace(mentionRegex, "").replace(/^-m\s+/i, "");
    }
  }

  if (!rest) return null;
  const spaceIdx = rest.search(/\s/);
  const rawCmd = spaceIdx === -1 ? rest : rest.slice(0, spaceIdx);
  const argsText = spaceIdx === -1 ? "" : rest.slice(spaceIdx).trim();

  const meta = resolveModMeta(rawCmd);
  if (!meta) return null;
  return { meta, argsText };
}
