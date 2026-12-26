import axios from "axios";
import { EmbedBuilder, SlashCommandBuilder } from "discord.js";
import type { BotModule, SlashCommand } from "../../core/types.js";
import {
  handleTutorialButton,
  handleTutorialSelect,
  tutorialCommand,
} from "./tutorial.js";

const helpCommand: SlashCommand = {
  name: "help",
  description: "Show all modes and commands available in The Turtle",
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
      .setDescription(
        "Modular Discord football bot with **Turtle Dex**, **Stadium Duels (`1v1`–`5v5`)**, **Turtle Tactics**, and **Pro Clubs**.\nRun `/tutorial` for an interactive walkthrough menu!",
      );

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
  description: "Check bot latency and Go match-engine status",
  moduleId: "core",
  toJSON() {
    return new SlashCommandBuilder()
      .setName(this.name)
      .setDescription(this.description)
      .toJSON();
  },
  async execute(interaction, ctx) {
    const start = Date.now();
    let engineStatus = "🔴 Offline";
    try {
      const res = await axios.get(`${ctx.env.matchEngineUrl}/health`, { timeout: 2000 });
      if (res.status === 200) engineStatus = `🟢 Online (${Date.now() - start}ms)`;
    } catch {
      engineStatus = "🔴 Offline";
    }

    await interaction.reply({
      content: `🐢 **Pong!** WebSocket: \`${ctx.client.ws.ping}ms\` | Match Engine: ${engineStatus}`,
      ephemeral: true,
    });
  },
};

export const coreModule: BotModule = {
  id: "core",
  name: "🐢 Core",
  description: "Bot status, interactive tutorial, and multi-mode command directory",
  commands: [tutorialCommand, helpCommand, pingCommand],
  async onButton(interaction) {
    return handleTutorialButton(interaction);
  },
  async onStringSelect(interaction) {
    return handleTutorialSelect(interaction);
  },
};
