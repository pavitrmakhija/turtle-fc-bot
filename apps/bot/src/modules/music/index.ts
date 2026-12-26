import { stat, readFile, readdir, mkdir, writeFile, link, unlink } from "node:fs/promises";
import path from "node:path";
import { type Guild, type VoiceChannel, ChannelType, PermissionFlagsBits } from "discord.js";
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
    if (!track) {
      if (!process.env.MUSIC_CATALOG_PATH && !(await stat(path.join(library,"catalog.json")).catch(() => null)) && !(await stat(path.resolve("../../music-library/catalog.json")).catch(() => null))) {
        await reply("I could not find that title in the server music library."); return;
      }
      let choices: Recording[];
      try { choices = await catalogMatches(query); }
      catch {
        await reply("The configured playback catalog could not be read. Check MUSIC_CATALOG_PATH and the catalog JSON on the host.");
        return;
      }
      if (!choices.length) { await reply("No playable recording matches that title in the connected catalog."); return; }
      const buttons = choices.map((item,index) => ({
        type: 2 as const, style: 1 as const, label: (item.provider + " · " + item.title).slice(0,80),
        custom_id: "musicpick:" + message.id + ":" + index
      }));
      pending.set(message.id,{ owner:message.author.id, guild:guild.id, choices });
      setTimeout(() => pending.delete(message.id),120000).unref();
      await message.reply({content:"Choose a recording to play in voice.",components:[buttons.slice(0,5),buttons.slice(5)].filter(row=>row.length).map(components=>({type:1 as const,components}))});
      return;
    }
    if (hits.length > 1) { await reply("Try a more specific title:\n" + hits.slice(0,8).map(f => path.parse(f).name).join("\n")); return; }
    await enqueue(guild, channel, path.join(localNames.has(track) ? folder : library,track), reply);
  },
  async onButton(i) {
    if (!i.customId.startsWith("musicpick:")) return false;
    const [,id,index] = i.customId.split(":");
    const pick = pending.get(id ?? "");
    const item = pick?.choices[Number(index)];
    if (!i.inCachedGuild() || !pick || !item || pick.guild !== i.guildId || pick.owner !== i.user.id) {
      await i.reply({content:"Run t!play to open your own current selection.",ephemeral:true}); return true;
    }
    const channel = i.member.voice.channel;
    if (!channel || channel.type !== ChannelType.GuildVoice) { await i.reply({content:"Join a voice channel first.",ephemeral:true}); return true; }
    pending.delete(id!);
    await i.deferUpdate();
    await i.editReply({components:[],content:"Selected " + item.title,allowedMentions:{parse:[]}});
    await enqueue(i.guild,channel,item.file,content=>i.followUp({content,allowedMentions:{parse:[]}}));
    return true;
  }
};

type Recording = {provider:string; title:string; file:string};
const pending = new Map<string,{owner:string;guild:string;choices:Recording[]}>();
async function catalogMatches(query:string):Promise<Recording[]> {
  // Host-owned index of recordings in an authorized mounted library.
  const defaultIndex = path.join(library,"catalog.json");
  const manifest = process.env.MUSIC_CATALOG_PATH || ((await stat(defaultIndex).catch(() => null)) ? defaultIndex : path.resolve("../../music-library/catalog.json"));
  if (!manifest) return [];
  const rows:unknown = JSON.parse(await readFile(manifest,"utf8"));
  if (!Array.isArray(rows)) throw new Error("Invalid music catalog");
  const providers = ["YouTube","YouTube Music","Spotify","Deezer","Apple Music","SoundCloud"];
  const matches = rows.filter((r):r is Recording => r && providers.includes(r.provider) && typeof r.title === "string" && r.title.toLowerCase().includes(query) && typeof r.file === "string" && path.isAbsolute(r.file) && /\.(mp3|wav|ogg|flac|m4a)$/i.test(r.file));
  matches.sort((a,b) => Number(b.title.toLowerCase() === query) - Number(a.title.toLowerCase() === query));
  const available: Recording[] = [];
  for (const recording of matches) {
    if (await stat(recording.file).then(info => info.isFile()).catch(() => false)) available.push(recording);
    if (available.length === 10) break;
  }
  return available;
}
async function enqueue(guild:Guild,channel:VoiceChannel,filename:string,reply:(content:string)=>Promise<unknown>) {
    const track = path.basename(filename);
    const session = sessions.get(guild.id);
    if (session) {
      if (session.channel !== channel.id) { await reply("Music is active in another channel."); return; }
      if (session.tracks.length >= 30) { await reply("The queue is full."); return; }
      session.tracks.push(filename); await reply("Queued " + path.parse(track).name); return;
    }
    const me = guild.members.me;
    if (!me || !channel.permissionsFor(me).has([PermissionFlagsBits.Connect, PermissionFlagsBits.Speak])) {
      await reply("I need Connect and Speak permissions in that channel."); return;
    }
    const voice = joinVoiceChannel({ channelId: channel.id, guildId: guild.id, adapterCreator: guild.voiceAdapterCreator });
    const player = createAudioPlayer();
    const current: Session = { channel: channel.id, tracks: [filename], close() {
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


