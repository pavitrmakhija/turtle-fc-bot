import axios from "axios";
import { EmbedBuilder, SlashCommandBuilder } from "discord.js";
import type { BotModule, SlashCommand } from "../../core/types.js";
import { handleTfcTutorialButton, tfcCommand } from "./tutorial.js";

const helpCommand: SlashCommand = {
  name: "help",
  description: "Show all active commands in The Turtle",
  moduleId: "core",
  toJSON() {
    return new SlashCommandBuilder()
      .setName(this.name)
      .setDescription(this.description)
      .toJSON();
  },
  async execute(interaction, ctx) {
    const embed = new EmbedBuilder()
      .setTitle("🐢 The Turtle — Command Guide")
      .setColor(0x2ecc71)
      .setDescription("Run `/tfc tutorial` for the interactive guide across Moderation, Music, Economy, FTBL, and Others!");

    for (const mod of ctx.getModules()) {
      if (mod.commands.length === 0) continue;
      const lines = mod.commands.map((c) => `\`/${c.name}\` — ${c.description}`);
      let chunk = "";
      let part = 1;
      for (const line of lines) {
        if (chunk.length + line.length + 1 > 980 && chunk.length > 0) {
          embed.addFields({ name: part === 1 ? mod.name : `${mod.name} (cont.)`, value: chunk });
          chunk = line;
          part++;
        } else {
          chunk = chunk ? `${chunk}\n${line}` : line;
        }
      }
      if (chunk) {
        embed.addFields({ name: part === 1 ? mod.name : `${mod.name} (cont.)`, value: chunk });
      }
    }

    await interaction.reply({ embeds: [embed], ephemeral: true });
  },
};

const pingCommand: SlashCommand = {
  name: "ping",
  description: "Check bot WebSocket and REST latency",
  moduleId: "core",
  toJSON() {
    return new SlashCommandBuilder()
      .setName(this.name)
      .setDescription(this.description)
      .toJSON();
  },
  async execute(interaction, ctx) {
    const t0 = Date.now();
    await interaction.deferReply({ ephemeral: true });
    const apiMs = Date.now() - t0;

    const engStart = Date.now();
    let engineStatus = "Standby";
    try {
      const res = await axios.get(`${ctx.env.matchEngineUrl}/health`, { timeout: 300 });
      if (res.status === 200) engineStatus = `🟢 Ready (${Date.now() - engStart}ms)`;
    } catch {
      engineStatus = "Standby";
    }

    const wsPing = ctx.client.ws.ping >= 0 ? `${ctx.client.ws.ping}ms` : "Warming up";
    await interaction.editReply({
      content: `🐢 **Pong!** API: \`${apiMs}ms\` | WebSocket: \`${wsPing}\` | Engine: ${engineStatus}`,
    });
  },
};

export const coreModule: BotModule = {
  id: "core",
  name: "🐢 Core",
  description: "Bot guide (/tfc tutorial), command list, and latency check",
  commands: [tfcCommand, helpCommand, pingCommand],
  async onButton(interaction) {
    return handleTfcTutorialButton(interaction);
  },
};
