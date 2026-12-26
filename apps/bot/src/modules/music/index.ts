import { readdir } from "node:fs/promises";
import path from "node:path";
import { SlashCommandBuilder, ChannelType, PermissionFlagsBits } from "discord.js";
import { AudioPlayerStatus, VoiceConnectionStatus, createAudioPlayer, createAudioResource, entersState, joinVoiceChannel, getVoiceConnection } from "@discordjs/voice";
import type { BotModule, SlashCommand } from "../../core/types.js";

const command: SlashCommand = {
  name: "music", moduleId: "music", description: "Play a song by name in your voice channel",
  toJSON() {
    return new SlashCommandBuilder().setName(this.name).setDescription(this.description)
      .addSubcommand(s => s.setName("play").setDescription("Find a song by name")
        .addStringOption(a => a.setName("name").setDescription("Song title or artist and title").setMaxLength(150).setRequired(true)))
      .addSubcommand(s => s.setName("stop").setDescription("Stop playback and disconnect")).toJSON();
  },
  async execute(i) {
    if (!i.inCachedGuild()) { await i.reply("Use this command in a server."); return; }
    const channel = i.member.voice.channel;
    if (!channel || channel.type !== ChannelType.GuildVoice) { await i.reply("Join a voice channel first."); return; }
    const active = getVoiceConnection(i.guildId);
    if (i.options.getSubcommand() === "stop") {
      if (active?.joinConfig.channelId !== channel.id) { await i.reply("There is no music playing in your channel."); return; }
      active.destroy();
      await i.reply("Playback stopped."); return;
    }
    const title = i.options.getString("name", true).trim();
    if (!title) { await i.reply("Enter a song title."); return; }
    const folder = path.resolve(process.env.MUSIC_LIBRARY_DIR || "music-library");
    const entries = await readdir(folder, {withFileTypes: true}).catch((error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT") return [];
      throw error;
    });
    const tracks = entries.filter(entry => entry.isFile() && /\.(mp3|wav|ogg|flac|m4a)$/i.test(entry.name));
    const normalize = (value: string) => value.normalize("NFKC").toLowerCase().trim();
    const names = tracks.map(track => path.parse(track.name));
    const exact = names.filter(track => normalize(track.name) === normalize(title));
    const matches = exact.length ? exact : names.filter(track => normalize(track.name).includes(normalize(title)));
    if (!matches.length) {
      const q = encodeURIComponent(title);
      await i.reply({content: "No matching track in the server library. Open the song search below.", components: [
        {type: 1, components: [
          {type: 2, style: 5, label: "YouTube", url: "https://www.youtube.com/results?search_query=" + q},
          {type: 2, style: 5, label: "YouTube Music", url: "https://music.youtube.com/search?q=" + q},
          {type: 2, style: 5, label: "Spotify", url: "https://open.spotify.com/search/" + q}
        ]}
      ]});
      return;
    }
    if (matches.length > 1) {
      await i.reply({content: "Several tracks match. Enter a more specific title: " + matches.slice(0,5).map(track => track.name).join(", "), allowedMentions: {parse: []}});
      return;
    }
    const file = matches[0]!;
    if (active) { await i.reply("A track is already playing. Use /music stop in its channel first."); return; }
    const me = i.guild.members.me;
    if (!me || !channel.permissionsFor(me).has([PermissionFlagsBits.Connect, PermissionFlagsBits.Speak])) {
      await i.reply("I need Connect and Speak permissions in your voice channel."); return;
    }
    const voice = joinVoiceChannel({channelId: channel.id, guildId: i.guildId, adapterCreator: i.guild.voiceAdapterCreator});
    const player = createAudioPlayer();
    const close = () => { if (voice.state.status !== VoiceConnectionStatus.Destroyed) voice.destroy(); };
    voice.once(VoiceConnectionStatus.Destroyed, () => player.stop(true));
    voice.once(VoiceConnectionStatus.Disconnected, close);
    voice.on("error", close);
    player.once(AudioPlayerStatus.Idle, close);
    player.on("error", () => { close(); void i.followUp("Playback failed while decoding the attachment.").catch(() => undefined); });
    try {
      await i.deferReply();
      await entersState(voice, VoiceConnectionStatus.Ready, 20_000);
      voice.subscribe(player);
      player.play(createAudioResource(path.join(folder, file.base)));
      await entersState(player, AudioPlayerStatus.Playing, 15_000);
      await i.editReply({content: "Playing " + file.name, allowedMentions: {parse: []}});
    } catch {
      close();
      if (i.deferred) await i.editReply("Could not start playback. Check the attachment and voice connection.");
    }
  }
};
export const musicModule: BotModule = { id: "music", name: "Music", description: command.description, commands: [command] };

