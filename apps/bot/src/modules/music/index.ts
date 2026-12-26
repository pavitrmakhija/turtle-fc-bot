import type { BotModule } from "../../core/types.js";
import { handleMusicButton } from "./buttons.js";
import { handleExtrasCommand } from "./commands-extras.js";
import { handlePlaybackCommand } from "./commands-playback.js";

/** Parses `t!<command> [args...]` Jockie-style music commands cleanly. */
export function parseMusicPrefixCommand(content: string): { cmd: string; args: string } | null {
  const trimmed = content.trim();
  const match = /^t!([a-z0-9/-]+)(?:\s+([\s\S]*))?$/i.exec(trimmed);
  if (!match) return null;
  let cmd = (match[1] ?? "").toLowerCase();
  let args = (match[2] ?? "").trim();

  // Support Jockie spaced variants: `t!bass boost high`, `t!clear queue`, `t!clear filters`
  if (cmd === "bass" && /^boost(?:\s+|$)/i.test(args)) {
    cmd = "bassboost";
    args = args.replace(/^boost\s*/i, "").trim();
  } else if (cmd === "clear" && /^queue$/i.test(args)) {
    args = "";
  } else if (cmd === "clear" && /^filters$/i.test(args)) {
    cmd = "clearfilters";
    args = "";
  }
  return { cmd, args };
}

/** Complete Jockie-Music-inspired voice module (`t!` prefix & live FFmpeg audio filters). */
export const musicModule: BotModule = {
  id: "music",
  name: "🎵 Music",
  description: "Jockie-style VC player (`t!play`, `t!queue`, `t!loop`, `t!bassboost`, `t!lyrics`, `t!24/7`)",
  commands: [],
  async onMessage(message) {
    if (!message.guild || message.author.bot) return;
    const parsed = parseMusicPrefixCommand(message.content);
    if (!parsed) return;
    console.log("[music:cmd]", message.guild.id, message.author.username, `t!${parsed.cmd}`, parsed.args);

    if (await handlePlaybackCommand(parsed.cmd, parsed.args, message)) return;
    await handleExtrasCommand(parsed.cmd, parsed.args, message);
  },
  async onButton(interaction) {
    return handleMusicButton(interaction);
  },
};
