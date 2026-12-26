import { readdir, mkdir, writeFile, link, unlink } from "node:fs/promises";
import path from "node:path";
import { ChannelType, PermissionFlagsBits } from "discord.js";
import { AudioPlayerStatus, VoiceConnectionStatus, createAudioPlayer, createAudioResource, entersState, joinVoiceChannel } from "@discordjs/voice";
import type { BotModule } from "../../core/types.js";

const library = path.resolve(process.env.MUSIC_LIBRARY_DIR || "music-library");
type Session = { channel: string; tracks: string[]; close(): void };
const sessions = new Map<string, Session>();

export const musicModule: BotModule = {
  id: "music", name: "Music", description: "Play tracks with t!play, t!queue and t!stop", commands: [],
  async onMessage(message) {
    const match = /^t!(play|queue|stop|addtrack)(?:\s+([\s\S]*))?$/i.exec(message.content.trim());
    if (!match || !message.guild || message.author.bot) return;
    const guild = message.guild;
    const reply = (content: string) => message.reply({ content: content.slice(0, 1950), allowedMentions: { parse: [], repliedUser: false } });
    const action = match[1]?.toLowerCase();
    const folder = path.join(library, guild.id);
    if (action === "addtrack") {
      if (!message.member?.permissions.has(PermissionFlagsBits.ManageGuild)) { await reply("Manage Server permission is required to add tracks."); return; }
      const file = message.attachments.first();
      const title = match[2]?.trim();
      if (!file || !title || !/^[\p{L}\p{N}][\p{L}\p{N} '()_-]{0,79}$/u.test(title) || !/\.(mp3|ogg|wav|m4a|flac)$/i.test(file.name) || file.size > 16 * 1024 * 1024) {
        await reply("Attach an audio file up to 16 MB with t!addtrack followed by a title of up to 80 characters."); return;
      }
      const temp = path.join(folder, "." + message.id + ".part");
      try {
        await mkdir(folder, {recursive:true});
        const response = await fetch(file.url, {signal: AbortSignal.timeout(30000)});
        if (!response.ok) throw new Error("Attachment unavailable");
        await writeFile(temp, Buffer.from(await response.arrayBuffer()), {flag:"wx"});
        await link(temp, path.join(folder, title + path.extname(file.name).toLowerCase()));
      } catch {
        await reply("Could not save this track. Check for a duplicate title or insufficient storage."); return;
      } finally { await unlink(temp).catch(() => undefined); }
      await reply("Saved. Play it with t!play " + title); return;
    }
    let session = sessions.get(guild.id);
    if (action === "queue") {
      await reply(session ? session.tracks.map((f,i) => (i === 0 ? "Now: " : i + ". ") + path.parse(f).name).join("\n") : "The queue is empty.");
      return;
    }
    const channel = message.member?.voice.channel;
    if (!channel || channel.type !== ChannelType.GuildVoice) { await reply("Join a voice channel first."); return; }
    if (session && session.channel !== channel.id) { await reply("Join the channel where music is playing."); return; }
    if (action === "stop") { session?.close(); await reply(session ? "Stopped and cleared the queue." : "Nothing is playing."); return; }
    const query = match[2]?.trim().toLowerCase();
    if (!query) { await reply("Type t!play followed by a song title."); return; }
    const files = await readdir(library, { withFileTypes: true }).catch(() => []);
    const localFiles = await readdir(folder, {withFileTypes:true}).catch(() => []);
    const localNames = new Set(localFiles.filter(f => f.isFile()).map(f => f.name));
    const tracks = [...localFiles, ...files.filter(f => !localNames.has(f.name))].filter(f => f.isFile() && /\.(mp3|wav|ogg|flac|m4a)$/i.test(f.name)).map(f => f.name);
    const exact = tracks.find(f => path.parse(f).name.toLowerCase() === query);
    const hits = exact ? [exact] : tracks.filter(f => path.parse(f).name.toLowerCase().includes(query));
    const track = hits[0];
    if (!track) { const q = encodeURIComponent(query.slice(0,100));
      const services = [["YouTube","https://www.youtube.com/results?search_query="],["YouTube Music","https://music.youtube.com/search?q="],["Spotify","https://open.spotify.com/search/"],["Deezer","https://www.deezer.com/search/"],["Apple Music","https://music.apple.com/us/search?term="],["SoundCloud","https://soundcloud.com/search?q="]] as const;
      await message.reply({content:"No library match. A server manager can add the audio once with t!addtrack <title>, or you can open a search below.", allowedMentions:{parse:[],repliedUser:false},components:[services.slice(0,3),services.slice(3)].map(group=>({type:1 as const,components:group.map(([label,url])=>({type:2 as const,style:5 as const,label,url:url+q}))}))}); return; }
    if (hits.length > 1) { await reply("Try a more specific title:\n" + hits.slice(0,8).map(f => path.parse(f).name).join("\n")); return; }
    session = sessions.get(guild.id);
    if (session) {
      if (session.channel !== channel.id) { await reply("Music is active in another channel."); return; }
      if (session.tracks.length >= 30) { await reply("The queue is full."); return; }
      const filename = path.join(localNames.has(track) ? folder : library, track); session.tracks.push(filename); await reply("Queued " + path.parse(track).name); return;
    }
    const me = guild.members.me;
    if (!me || !channel.permissionsFor(me).has([PermissionFlagsBits.Connect, PermissionFlagsBits.Speak])) {
      await reply("I need Connect and Speak permissions in that channel."); return;
    }
    const voice = joinVoiceChannel({ channelId: channel.id, guildId: guild.id, adapterCreator: guild.voiceAdapterCreator });
    const player = createAudioPlayer();
    const current: Session = { channel: channel.id, tracks: [path.join(localNames.has(track) ? folder : library, track)], close() {
      if (sessions.get(guild.id) !== current) return;
      sessions.delete(guild.id);
      player.stop(true);
      if (voice.state.status !== VoiceConnectionStatus.Destroyed) voice.destroy();
    }};
    sessions.set(guild.id,current);
    const start = () => {
      if (sessions.get(guild.id) !== current) return;
      const next = current.tracks[0];
      if (!next) { current.close(); return; }
      try { player.play(createAudioResource(next)); }
      catch { current.close(); void reply("Could not decode the track.").catch(() => undefined); }
    };
    player.on(AudioPlayerStatus.Idle, () => { current.tracks.shift(); start(); });
    player.on("error", () => { current.close(); void reply("Playback failed. Check the audio file and FFmpeg.").catch(() => undefined); });
    voice.on("error", current.close);
    voice.once(VoiceConnectionStatus.Disconnected, current.close);
    voice.once(VoiceConnectionStatus.Destroyed, current.close);
    try {
      await entersState(voice,VoiceConnectionStatus.Ready,20_000);
      if (sessions.get(guild.id) !== current) return;
      voice.subscribe(player); start();
      await entersState(player,AudioPlayerStatus.Playing,15_000);
      await reply("Playing " + path.parse(track).name);
    } catch {
      if (sessions.get(guild.id) === current) { current.close(); await reply("Could not start playback in voice."); }
    }
  }
};

