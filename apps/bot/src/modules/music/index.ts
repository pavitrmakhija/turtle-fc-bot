import { SlashCommandBuilder, ChannelType, PermissionFlagsBits } from "discord.js";
import { AudioPlayerStatus, VoiceConnectionStatus, createAudioPlayer, createAudioResource, entersState, joinVoiceChannel, getVoiceConnection } from "@discordjs/voice";
import type { BotModule, SlashCommand } from "../../core/types.js";

const command: SlashCommand = {
  name: "music", moduleId: "music", description: "Play an uploaded audio file in your voice channel",
  toJSON() {
    return new SlashCommandBuilder().setName(this.name).setDescription(this.description)
      .addSubcommand(s => s.setName("play").setDescription("Play a Discord audio attachment")
        .addAttachmentOption(a => a.setName("file").setDescription("MP3, WAV, OGG, FLAC or M4A").setRequired(true)))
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
    const file = i.options.getAttachment("file", true);
    if (!/\.(mp3|wav|ogg|flac|m4a)$/i.test(file.name)) { await i.reply("Choose an MP3, WAV, OGG, FLAC or M4A attachment."); return; }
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
      player.play(createAudioResource(file.url));
      await entersState(player, AudioPlayerStatus.Playing, 15_000);
      await i.editReply({content: "Playing " + file.name, allowedMentions: {parse: []}});
    } catch {
      close();
      if (i.deferred) await i.editReply("Could not start playback. Check the attachment and voice connection.");
    }
  }
};
export const musicModule: BotModule = { id: "music", name: "Music", description: command.description, commands: [command] };
