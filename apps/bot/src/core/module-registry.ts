import type { Interaction, Message } from "discord.js";
import type { BotContext, BotModule, SlashCommand } from "./types.js";

/** Central registry for pluggable bot modes/features (Football, Moderation, Admin, etc.). */
export class ModuleRegistry {
  private readonly modules: BotModule[] = [];
  private readonly commands = new Map<string, SlashCommand>();

  register(mod: BotModule): void {
    this.modules.push(mod);
    for (const cmd of mod.commands) {
      if (this.commands.has(cmd.name)) {
        throw new Error(`Duplicate slash command registered: /${cmd.name}`);
      }
      this.commands.set(cmd.name, cmd);
    }
  }

  getModules(): readonly BotModule[] {
    return this.modules;
  }

  getCommandJSON() {
    return Array.from(this.commands.values()).map((c) => c.toJSON());
  }

  async handleInteraction(interaction: Interaction, ctx: BotContext): Promise<void> {
    try {
      if (interaction.isChatInputCommand()) {
        const cmd = this.commands.get(interaction.commandName);
        if (!cmd) return;
        await cmd.execute(interaction, ctx);
        return;
      }

      if (interaction.isAutocomplete()) {
        const cmd = this.commands.get(interaction.commandName);
        if (cmd?.autocomplete) {
          await cmd.autocomplete(interaction, ctx);
        }
        return;
      }

      if (interaction.isButton()) {
        for (const mod of this.modules) {
          if (mod.onButton && (await mod.onButton(interaction, ctx))) return;
        }
        return;
      }

      if (interaction.isStringSelectMenu()) {
        for (const mod of this.modules) {
          if (mod.onStringSelect && (await mod.onStringSelect(interaction, ctx))) return;
        }
        return;
      }

      if (interaction.isUserSelectMenu()) {
        for (const mod of this.modules) {
          if (mod.onUserSelect && (await mod.onUserSelect(interaction, ctx))) return;
        }
        return;
      }

      if (interaction.isModalSubmit()) {
        for (const mod of this.modules) {
          if (mod.onModal && (await mod.onModal(interaction, ctx))) return;
        }
      }
    } catch (err) {
      console.error("[interaction-error]", err);
      if (interaction.isRepliable()) {
        const content = "❌ Something went wrong while processing that action.";
        if (interaction.deferred || interaction.replied) {
          await interaction.followUp({ content, ephemeral: true }).catch(() => undefined);
        } else {
          await interaction.reply({ content, ephemeral: true }).catch(() => undefined);
        }
      }
    }
  }

  async handleMessage(message: Message, ctx: BotContext): Promise<void> {
    if (message.author.bot || !message.guild) return;
    for (const mod of this.modules) {
      if (mod.onMessage) {
        await mod.onMessage(message, ctx).catch((err) => {
          console.error(`[module:${mod.id}:onMessage]`, err);
        });
      }
    }
  }
}
