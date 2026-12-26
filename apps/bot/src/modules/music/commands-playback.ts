import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  EmbedBuilder,
  PermissionFlagsBits,
  type Message,
  type VoiceBasedChannel,
} from "discord.js";
import { registerPendingMusicSearch } from "./buttons.js";
import { musicManager } from "./player.js";
import { searchMusicTracks } from "./resolver.js";
import { formatDurationClock, type MusicTrack } from "./types.js";

function replyMsg(message: Message, content: string | { embeds: EmbedBuilder[]; components?: ActionRowBuilder<ButtonBuilder>[] }) {
  const payload = typeof content === "string" ? { content } : content;
  return message.reply({ ...payload, allowedMentions: { parse: [], repliedUser: false } });
}

function getJoinableVoice(message: Message): { ok: false; error: string } | { ok: true; channel: VoiceBasedChannel } {
  if (!message.guild) return { ok: false, error: "❌ Music commands only work inside a server." };
  const channel = message.member?.voice.channel;
  if (!channel || (channel.type !== ChannelType.GuildVoice && channel.type !== ChannelType.GuildStageVoice)) {
    return { ok: false, error: "❌ Join a voice channel first!" };
  }
  const me = message.guild.members.me;
  if (!me || !channel.permissionsFor(me).has([PermissionFlagsBits.Connect, PermissionFlagsBits.Speak])) {
    return { ok: false, error: "❌ I need **Connect** and **Speak** permissions in your voice channel." };
  }
  const existing = musicManager.get(message.guild.id);
  if (existing && existing.voiceChannelId !== channel.id) {
    return { ok: false, error: `❌ I'm already in <#${existing.voiceChannelId}>. Join that voice channel first!` };
  }
  return { ok: true, channel };
}

/** Queues or immediately starts playback of a resolved track cleanly. */
export async function enqueueAndPlay(
  channel: VoiceBasedChannel,
  message: Message,
  track: MusicTrack,
  replyFn: (payload: { content?: string; embeds?: EmbedBuilder[] }) => Promise<unknown>,
) {
  const textCh = message.channel.isTextBased() && !message.channel.isDMBased() ? message.channel : null;
  const session = await musicManager.ensureSession(channel, textCh);

  if (!session.current) {
    await musicManager.startTrack(session, track, 0, true);
    return;
  }

  session.queue.push(track);
  const embed = new EmbedBuilder()
    .setColor(0x38bdf8)
    .setTitle(`➕ Added to Queue (#${session.queue.length})`)
    .setDescription(
      `**${track.title}** — ${track.artist}\n` +
        `⏱️ \`${formatDurationClock(track.durationSec)}\`  •  Source: **${track.source}**`,
    );
  if (track.artworkUrl) embed.setThumbnail(track.artworkUrl);
  await replyFn({ embeds: [embed] });
}

/** Handles `play`, `search`, `join`, `leave`/`stop`, `skip`, `skipto`, `pause`, `resume`, `volume`. */
export async function handlePlaybackCommand(cmd: string, args: string, message: Message): Promise<boolean> {
  if (!message.guild) return false;
  const guildId = message.guild.id;

  if (cmd === "join" || cmd === "connect") {
    const vc = getJoinableVoice(message);
    if (!vc.ok) { await replyMsg(message, vc.error); return true; }
    const textCh = message.channel.isTextBased() && !message.channel.isDMBased() ? message.channel : null;
    await musicManager.ensureSession(vc.channel, textCh);
    await replyMsg(message, `🔊 Joined <#${vc.channel.id}>! Use \`t!play <song>\` to start playing.`);
    return true;
  }

  if (cmd === "leave" || cmd === "dc" || cmd === "disconnect" || cmd === "stop") {
    const session = musicManager.get(guildId);
    if (!session) { await replyMsg(message, "❌ Nothing is playing right now."); return true; }
    const vc = getJoinableVoice(message);
    if (!vc.ok) { await replyMsg(message, vc.error); return true; }
    musicManager.destroy(guildId);
    await replyMsg(message, "⏹️ Stopped playback and disconnected from voice.");
    return true;
  }

  if (cmd === "play" || cmd === "p") {
    const vc = getJoinableVoice(message);
    if (!vc.ok) { await replyMsg(message, vc.error); return true; }

    const attachment = message.attachments.first();
    if (attachment && /\.(mp3|wav|ogg|flac|m4a|aac)$/i.test(attachment.name)) {
      const track: MusicTrack = {
        title: attachment.name.replace(/\.[^.]+$/, ""),
        artist: message.author.username,
        durationSec: 0,
        source: "Upload",
        streamUrl: attachment.url,
        requestedById: message.author.id,
        requestedByTag: message.author.username,
      };
      await enqueueAndPlay(vc.channel, message, track, (p) => message.reply({ ...p, allowedMentions: { repliedUser: false } }));
      return true;
    }

    if (!args.trim()) {
      await replyMsg(message, "❌ Usage: `t!play <song name or Spotify/YouTube/audio URL>`");
      return true;
    }

    const loading = await replyMsg(message, `🔎 Searching for **${args.slice(0, 80)}**...`);
    const hits = await searchMusicTracks(args, message.author.id, message.author.username, 1);
    if (!hits[0]) {
      await loading.edit("❌ No playable match found. Try adding the artist name or another query!").catch(() => undefined);
      return true;
    }
    await loading.delete().catch(() => undefined);
    await enqueueAndPlay(vc.channel, message, hits[0], (p) => message.reply({ ...p, allowedMentions: { repliedUser: false } }));
    return true;
  }

  if (cmd === "search") {
    const vc = getJoinableVoice(message);
    if (!vc.ok) { await replyMsg(message, vc.error); return true; }
    if (!args.trim()) { await replyMsg(message, "❌ Usage: `t!search <song name>`"); return true; }

    const hits = await searchMusicTracks(args, message.author.id, message.author.username, 5);
    if (hits.length === 0) { await replyMsg(message, "❌ No tracks matched your search."); return true; }

    const lines = hits.map((t, i) => `**${i + 1}.** **${t.title}** — ${t.artist} \`[${formatDurationClock(t.durationSec)}]\` *(${t.source})*`);
    const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
      hits.map((_, idx) =>
        new ButtonBuilder()
          .setCustomId(`music:pick:${message.id}:${idx}`)
          .setLabel(String(idx + 1))
          .setStyle(ButtonStyle.Primary),
      ),
    );
    registerPendingMusicSearch(message.id, message.author.id, guildId, hits);

    await replyMsg(message, {
      embeds: [
        new EmbedBuilder()
          .setTitle(`🔎 Top Results for "${args.slice(0, 60)}"`)
          .setColor(0x38bdf8)
          .setDescription(lines.join("\n"))
          .setFooter({ text: "Pick a number below within 2 minutes" }),
      ],
      components: [row],
    });
    return true;
  }

  const session = musicManager.get(guildId);
  if (!session || !session.current) {
    if (["skip", "s", "skipto", "pause", "resume", "volume", "vol"].includes(cmd)) {
      await replyMsg(message, "❌ Nothing is playing right now.");
      return true;
    }
    return false;
  }

  const vcCheck = getJoinableVoice(message);
  if (!vcCheck.ok) { await replyMsg(message, vcCheck.error); return true; }

  if (cmd === "skip" || cmd === "s") {
    const skipped = session.current.title;
    if (session.loop === "track") session.loop = "off";
    session.player.stop(true);
    await replyMsg(message, `⏭️ Skipped **${skipped}**.`);
    return true;
  }

  if (cmd === "skipto") {
    const pos = Number.parseInt(args.trim(), 10);
    if (!Number.isInteger(pos) || pos < 1 || pos > session.queue.length) {
      await replyMsg(message, `❌ Pick a valid queue number between \`1\` and \`${session.queue.length}\`.`);
      return true;
    }
    session.queue.splice(0, pos - 1);
    if (session.loop === "track") session.loop = "off";
    session.player.stop(true);
    await replyMsg(message, `⏭️ Jumped straight to track **#${pos}**!`);
    return true;
  }

  if (cmd === "pause") {
    if (session.paused) { await replyMsg(message, "⏸️ Playback is already paused."); return true; }
    session.player.pause();
    session.paused = true;
    session.pausedAtMs = Date.now();
    await replyMsg(message, "⏸️ Paused playback. Use `t!resume` to continue.");
    return true;
  }

  if (cmd === "resume") {
    if (!session.paused) { await replyMsg(message, "▶️ Playback is already running."); return true; }
    if (session.pausedAtMs) session.totalPausedMs += Date.now() - session.pausedAtMs;
    session.pausedAtMs = null;
    session.paused = false;
    session.player.unpause();
    await replyMsg(message, "▶️ Resumed playback!");
    return true;
  }

  if (cmd === "volume" || cmd === "vol") {
    if (!args.trim()) { await replyMsg(message, `🔊 Current volume: **${session.volume}%**`); return true; }
    const val = Number.parseInt(args.trim(), 10);
    if (!Number.isFinite(val) || val < 0 || val > 200) {
      await replyMsg(message, "❌ Volume must be between `0` and `200`.");
      return true;
    }
    session.volume = val;
    session.resource?.volume?.setVolume(val / 100);
    await replyMsg(message, `🔊 Volume set to **${val}%**!`);
    return true;
  }

  return false;
}
