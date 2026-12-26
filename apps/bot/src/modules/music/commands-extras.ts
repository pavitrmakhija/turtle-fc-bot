import { EmbedBuilder, type Message } from "discord.js";
import { shuffleSessionQueue } from "./buttons.js";
import { buildNowPlayingPayload, musicManager } from "./player.js";
import { fetchLyrics } from "./resolver.js";
import { defaultFilters, formatDurationClock, listActiveFilters } from "./types.js";

function replyMsg(message: Message, payload: string | { embeds: EmbedBuilder[] }) {
  const body = typeof payload === "string" ? { content: payload } : payload;
  return message.reply({ ...body, allowedMentions: { parse: [], repliedUser: false } });
}

/** Parses Jockie-style speed values (`1.25`, `125`, `125%`, `reset`). */
export function parseSpeedValue(raw: string): number | null {
  const clean = raw.trim().toLowerCase().replace(/%$/, "");
  if (clean === "reset" || clean === "off" || clean === "normal") return 1;
  const num = Number.parseFloat(clean);
  if (!Number.isFinite(num) || num <= 0) return null;
  const factor = num > 10 ? num / 100 : num;
  if (factor < 0.5 || factor > 2.0) return null;
  return factor;
}

/** Parses bassboost levels (`off`, `low`, `medium`, `high`, or `1–20`). */
export function parseBassboostLevel(raw: string): number | null {
  const clean = raw.trim().toLowerCase();
  if (clean === "off" || clean === "0" || clean === "disable") return 0;
  if (clean === "low") return 5;
  if (clean === "medium" || clean === "med") return 10;
  if (clean === "high") return 16;
  const n = Number.parseInt(clean, 10);
  return Number.isFinite(n) && n >= 1 && n <= 20 ? n : null;
}

/** Handles queue, np, clear, remove, shuffle, loop, 24/7, audio filters, and lyrics. */
export async function handleExtrasCommand(cmd: string, args: string, message: Message): Promise<boolean> {
  if (!message.guild) return false;
  const guildId = message.guild.id;

  if (cmd === "help" || cmd === "music") {
    const embed = new EmbedBuilder()
      .setTitle("🎵 Turtle Music — Jockie-Style (`t!`) Guide")
      .setColor(0x38bdf8)
      .setDescription(
        "**Playback:** `t!play <song/url>` (`t!p`), `t!search <song>`, `t!join`, `t!leave`, `t!stop`\n" +
          "**Controls:** `t!skip`, `t!skipto <#>`, `t!pause`, `t!resume`, `t!volume <0-200>`\n" +
          "**Queue:** `t!queue` (`t!q`), `t!np`, `t!shuffle`, `t!clear`, `t!remove <#>`, `t!loop [track|queue|off]`, `t!24/7`\n" +
          "**Filters:** `t!bassboost [low|med|high]`, `t!8d`, `t!karaoke`, `t!nightcore`, `t!speed <0.5-2.0>`, `t!filters`, `t!clearfilters`\n" +
          "**Lyrics:** `t!lyrics [song]`, `t!searchlyrics <snippet>`",
      );
    await replyMsg(message, { embeds: [embed] });
    return true;
  }

  if (cmd === "lyrics" || cmd === "ly" || cmd === "searchlyrics") {
    const session = musicManager.get(guildId);
    const query =
      args.trim() || (session?.current ? `${session.current.title} ${session.current.artist}` : "");
    if (!query) {
      await replyMsg(message, "❌ Play a song first or provide a query: `t!lyrics <song name>`");
      return true;
    }

    const hit = await fetchLyrics(query);
    if (!hit) {
      await replyMsg(message, `❌ No lyrics found for **${query.slice(0, 80)}**.`);
      return true;
    }
    const text = hit.lyrics.length > 3800 ? `${hit.lyrics.slice(0, 3800)}...` : hit.lyrics;
    await replyMsg(message, {
      embeds: [
        new EmbedBuilder()
          .setTitle(`🎤 ${hit.title} — ${hit.artist}`)
          .setColor(0xa855f7)
          .setDescription(text),
      ],
    });
    return true;
  }

  const session = musicManager.get(guildId);
  if (!session) {
    await replyMsg(message, "❌ No active music session! Start with `t!play <song>`.");
    return true;
  }

  if (cmd === "np" || cmd === "nowplaying") {
    await message.reply({ ...buildNowPlayingPayload(session), allowedMentions: { parse: [], repliedUser: false } });
    return true;
  }

  if (cmd === "queue" || cmd === "q") {
    const page = Math.max(1, Number.parseInt(args.trim(), 10) || 1);
    const perPage = 10;
    const totalPages = Math.max(1, Math.ceil(session.queue.length / perPage));
    const safePage = Math.min(page, totalPages);
    const slice = session.queue.slice((safePage - 1) * perPage, safePage * perPage);

    const queueLines = slice.map(
      (t, i) => `**${(safePage - 1) * perPage + i + 1}.** **${t.title}** — ${t.artist} \`[${formatDurationClock(t.durationSec)}]\``,
    );
    const nowText = session.current
      ? `**Now Playing:** **${session.current.title}** — ${session.current.artist} \`[${formatDurationClock(session.current.durationSec)}]\`\n\n`
      : "";

    await replyMsg(message, {
      embeds: [
        new EmbedBuilder()
          .setTitle(`🎶 Server Queue (Page ${safePage}/${totalPages})`)
          .setColor(0x38bdf8)
          .setDescription(nowText + (queueLines.join("\n") || "*Queue is empty — add tracks with `t!play <song>`!*"))
          .setFooter({
            text: `Loop: ${session.loop} • 24/7: ${session.stay247 ? "ON" : "OFF"} • ${session.queue.length} queued`,
          }),
      ],
    });
    return true;
  }

  if (message.member?.voice.channelId !== session.voiceChannelId) {
    await replyMsg(message, `❌ Join <#${session.voiceChannelId}> to change queue or audio settings!`);
    return true;
  }

  if (cmd === "clear" || cmd === "clearqueue") {
    if (args.trim().toLowerCase() === "filters") {
      session.filters = defaultFilters();
      await musicManager.refreshFilters(session);
      await replyMsg(message, "🎛️ Cleared all audio filters!");
      return true;
    }
    const count = session.queue.length;
    session.queue = [];
    await replyMsg(message, `🧹 Cleared **${count}** upcoming track(s) from the queue.`);
    return true;
  }

  if (cmd === "remove" || cmd === "rm") {
    const pos = Number.parseInt(args.trim(), 10);
    if (!Number.isInteger(pos) || pos < 1 || pos > session.queue.length) {
      await replyMsg(message, `❌ Specify a position from \`1\` to \`${session.queue.length}\`.`);
      return true;
    }
    const [removed] = session.queue.splice(pos - 1, 1);
    await replyMsg(message, `🗑️ Removed **#${pos} — ${removed?.title}** from the queue.`);
    return true;
  }

  if (cmd === "shuffle") {
    shuffleSessionQueue(session);
    await replyMsg(message, `🔀 Shuffled **${session.queue.length}** tracks in the queue!`);
    return true;
  }

  if (cmd === "loop") {
    const arg = args.trim().toLowerCase();
    if (!arg) {
      session.loop = session.loop === "off" ? "track" : session.loop === "track" ? "queue" : "off";
    } else if (arg === "track" || arg === "song") {
      session.loop = "track";
    } else if (arg === "queue" || arg === "all") {
      session.loop = "queue";
    } else if (arg === "off" || arg === "disable") {
      session.loop = "off";
    } else {
      await replyMsg(message, "❌ Use `t!loop track`, `t!loop queue`, or `t!loop off`.");
      return true;
    }
    await replyMsg(message, `🔁 Loop mode set to **${session.loop.toUpperCase()}**.`);
    return true;
  }

  if (cmd === "24/7" || cmd === "24-7" || cmd === "247") {
    session.stay247 = !session.stay247;
    await replyMsg(message, session.stay247 ? "🌙 **24/7 mode ON** — I will stay in voice even when the queue ends." : "☀️ **24/7 mode OFF**.");
    return true;
  }

  if (cmd === "filters") {
    const active = listActiveFilters(session.filters);
    await replyMsg(message, active.length > 0 ? `🎛️ **Active Filters:** ${active.join(", ")}` : "🎛️ No active filters (`flat`).");
    return true;
  }

  if (cmd === "clearfilters") {
    session.filters = defaultFilters();
    await musicManager.refreshFilters(session);
    await replyMsg(message, "🎛️ All audio filters cleared!");
    return true;
  }

  if (cmd === "bassboost" || cmd === "bb" || cmd === "bass") {
    const lvl = args.trim() ? parseBassboostLevel(args) : session.filters.bassboost > 0 ? 0 : 10;
    if (lvl === null) { await replyMsg(message, "❌ Use `t!bassboost off|low|medium|high|<1-20>`."); return true; }
    session.filters.bassboost = lvl;
    await musicManager.refreshFilters(session);
    await replyMsg(message, lvl > 0 ? `🔊 Bassboost set to **+${lvl} dB**!` : "🔊 Bassboost turned **OFF**.");
    return true;
  }

  if (cmd === "8d") {
    session.filters.eightD = !session.filters.eightD;
    await musicManager.refreshFilters(session);
    await replyMsg(message, `🎧 8D audio **${session.filters.eightD ? "ON" : "OFF"}**!`);
    return true;
  }

  if (cmd === "karaoke") {
    session.filters.karaoke = !session.filters.karaoke;
    await musicManager.refreshFilters(session);
    await replyMsg(message, `🎤 Karaoke filter **${session.filters.karaoke ? "ON" : "OFF"}**!`);
    return true;
  }

  if (cmd === "nightcore") {
    session.filters.nightcore = !session.filters.nightcore;
    await musicManager.refreshFilters(session);
    await replyMsg(message, `⚡ Nightcore filter **${session.filters.nightcore ? "ON" : "OFF"}**!`);
    return true;
  }

  if (cmd === "speed") {
    const spd = parseSpeedValue(args);
    if (spd === null) { await replyMsg(message, "❌ Use `t!speed 0.5–2.0` (e.g. `1.25` or `125%`) or `t!speed reset`."); return true; }
    session.filters.speed = spd;
    await musicManager.refreshFilters(session);
    await replyMsg(message, `⏩ Playback speed set to **${spd.toFixed(2)}x**!`);
    return true;
  }

  return false;
}
