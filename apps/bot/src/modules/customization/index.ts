import { ChannelType, EmbedBuilder, PermissionFlagsBits, SlashCommandBuilder } from "discord.js";
import type { BotModule, SlashCommand } from "../../core/types.js";
import { ensureGuildConfig } from "../../core/user-service.js";

const settingsCommand: SlashCommand = {
  name: "settings",
  description: "View or customize this server's Turtle FC settings",
  moduleId: "customization",
  toJSON() {
    return new SlashCommandBuilder().setName(this.name).setDescription(this.description)
      .addSubcommand(s => s.setName("welcome").setDescription("Publish a Turtle FC welcome guide in this channel"))
      .addSubcommand(s => s.setName("view").setDescription("View server settings"))
      .addSubcommand(s => s.setName("spawns").setDescription("Enable or disable player chat spawns")
        .addBooleanOption(o => o.setName("enabled").setDescription("Allow chat spawns").setRequired(true)))
      .addSubcommand(s => s.setName("channel").setDescription("Allow spawns in one or all channels")
        .addStringOption(o => o.setName("action").setDescription("Add this channel or clear the channel list")
          .addChoices({name:"Add channel",value:"add"},{name:"Allow all channels",value:"all"}).setRequired(true))
        .addChannelOption(o => o.setName("channel").setDescription("Text channel to allow").addChannelTypes(ChannelType.GuildText).setRequired(false)))
      .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild).toJSON();
  },
  async execute(interaction, ctx) {
    if (!interaction.guild) { await interaction.reply({content:"Use server settings inside a server.",ephemeral:true}); return; }
    const config = await ensureGuildConfig(ctx.prisma, interaction.guild.id);
    const sub = interaction.options.getSubcommand();
    if (sub === "welcome") {
      const guide = new EmbedBuilder()
        .setColor(0x22c55e)
        .setTitle("Welcome to Turtle FC")
        .setDescription("Open your first pack, pick a squad, and meet your next opponent.")
        .addFields(
          { name: "Collect your first cards", value: "Run `/daily` and browse your pulls with `/inventory`." },
          { name: "Take the pitch", value: "Build your XI with `/draft` or join a Stadium lobby with `/duel draft`." },
          { name: "Explore the club", value: "Open `/tutorial` for trading, mini-games, and Pro Clubs." }
        );
      await interaction.reply({ embeds: [guide] });
      return;
    }
    if (sub === "view") {
      await interaction.reply({ embeds:[new EmbedBuilder().setColor(0x38bdf8).setTitle(`⚙️ ${interaction.guild.name} Settings`)
        .addFields({name:"Chat spawns",value:config.spawnsEnabled?"Enabled":"Disabled",inline:true},
          {name:"Spawn channels",value:config.spawnChannelIds.length?config.spawnChannelIds.map(id=>`<#${id}>`).join(", "):"All text channels",inline:true})] }); return;
    }
    if (sub === "spawns") {
      const enabled = interaction.options.getBoolean("enabled",true);
      await ctx.prisma.guildConfig.update({where:{guildId:interaction.guild.id},data:{spawnsEnabled:enabled}});
      await interaction.reply(`✅ Chat spawns are now **${enabled?"enabled":"disabled"}**.`); return;
    }
    const action = interaction.options.getString("action",true);
    const channel = interaction.options.getChannel("channel");
    if (action === "add" && !channel) { await interaction.reply({content:"Choose a text channel to add.",ephemeral:true}); return; }
    if (action === "all") {
      await ctx.prisma.guildConfig.update({where:{guildId:interaction.guild.id},data:{spawnChannelIds:[]}});
      await interaction.reply("✅ Chat spawns can now appear in every text channel."); return;
    }
    const ids = [...new Set([...config.spawnChannelIds, channel!.id])];
    await ctx.prisma.guildConfig.update({where:{guildId:interaction.guild.id},data:{spawnChannelIds:ids}});
    await interaction.reply(`✅ Chat spawns are allowed in <#${channel!.id}>. Use `/settings channel action:Allow all channels` to clear the restriction.`);
  },
};

export const customizationModule: BotModule = { id:"customization", name:"🎨 Customization", description:"Server onboarding and per-server Turtle settings", commands:[settingsCommand] };

