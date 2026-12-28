/**
 * Exports all 5 Football Club Universe slash commands (/football, /fsquad, /fmatch, /fshop, /fadmin).
 * Each command stays cleanly under Discord's 4,000-character API limit.
 */

import { MessageFlags, type AutocompleteInteraction, type ChatInputCommandInteraction } from "discord.js";
import type { SlashCommand } from "../../../../core/types.js";
import { ensureFootballUniverseSeeded, getPrismaFootballRepository } from "../prisma-repository.js";
import { handleClubSubcommand } from "./club-handlers.js";
import { handleAdminGroup, handleCompetitiveSubcommand } from "./comp-handlers.js";
import { handleEconomySubcommand } from "./economy-handlers.js";
import { handleCircuitCommand, handleMatchGroup } from "./match-handlers.js";
import { handlePlayerAutocomplete } from "./player-inspect-handlers.js";
import {
  buildFootballAdminCommand,
  buildFootballCoreCommand,
  buildFootballMatchCommand,
  buildFootballShopCommand,
  buildFootballSquadCommand,
} from "./schema.js";
import { handleSquadGroup, handleTrainAndRankup } from "./squad-handlers.js";

async function deferFast(interaction: ChatInputCommandInteraction, ephemeral: boolean): Promise<void> {
  if (interaction.deferred || interaction.replied) return;
  await interaction.deferReply(ephemeral ? { flags: MessageFlags.Ephemeral } : undefined);
}

const EPHEMERAL_FOOTBALL_SUBS = new Set(["help", "club", "dex", "collection", "train", "rankup", "rewards"]);
const EPHEMERAL_SQUAD_SUBS = new Set(["edit", "tactics", "save", "roles"]);
const EPHEMERAL_MATCH_SUBS = new Set(["status"]);
const EPHEMERAL_SHOP_SUBS = new Set(["store", "sell", "buy"]);

export const footballUniverseCommand: SlashCommand = {
  name: "football",
  description: "Football Club Universe — club, Dex, players, training, Circuit & rankings",
  moduleId: "football",
  toJSON: buildFootballCoreCommand,
  async execute(interaction, ctx) {
    const sub = interaction.options.getSubcommand(true);
    await deferFast(interaction, EPHEMERAL_FOOTBALL_SUBS.has(sub));
    const repo = await ensureFootballUniverseSeeded(ctx.prisma);
    if (["start", "help", "club", "profile", "dex", "collection", "player", "claim"].includes(sub)) {
      await handleClubSubcommand(sub, interaction, repo);
      return;
    }
    if (sub === "train" || sub === "rankup") {
      await handleTrainAndRankup(sub, interaction, repo);
      return;
    }
    if (sub === "circuit") {
      await handleCircuitCommand(interaction, repo);
      return;
    }
    if (sub === "rewards") {
      await handleEconomySubcommand(sub, interaction, repo);
      return;
    }
    if (sub === "events" || sub === "leaderboard") {
      await handleCompetitiveSubcommand(sub, interaction, repo);
    }
  },
  async autocomplete(interaction: AutocompleteInteraction, ctx) {
    const sub = interaction.options.getSubcommand(false);
    if (sub !== "player") return;
    const repo = getPrismaFootballRepository(ctx.prisma);
    await handlePlayerAutocomplete(interaction, repo);
  },
};

export const footballSquadCommand: SlashCommand = {
  name: "fsquad",
  description: "Football Squad Builder — 11+5 XI, formations, tactics & presets",
  moduleId: "football",
  toJSON: buildFootballSquadCommand,
  async execute(interaction, ctx) {
    const sub = interaction.options.getSubcommand(true);
    await deferFast(interaction, EPHEMERAL_SQUAD_SUBS.has(sub));
    const repo = await ensureFootballUniverseSeeded(ctx.prisma);
    await handleSquadGroup(sub, interaction, repo);
  },
};

export const footballMatchCommand: SlashCommand = {
  name: "fmatch",
  description: "Football Matches — live H2H, CPU clubs, Ranked & Tournaments",
  moduleId: "football",
  toJSON: buildFootballMatchCommand,
  async execute(interaction, ctx) {
    const sub = interaction.options.getSubcommand(true);
    await deferFast(interaction, EPHEMERAL_MATCH_SUBS.has(sub));
    const repo = await ensureFootballUniverseSeeded(ctx.prisma);
    if (sub === "tournament") {
      await handleCompetitiveSubcommand(sub, interaction, repo);
      return;
    }
    await handleMatchGroup(sub, interaction, repo);
  },
};

export const footballShopCommand: SlashCommand = {
  name: "fshop",
  description: "Football Store, Packs, Player Market & Direct Trading",
  moduleId: "football",
  toJSON: buildFootballShopCommand,
  async execute(interaction, ctx) {
    const sub = interaction.options.getSubcommand(true);
    await deferFast(interaction, EPHEMERAL_SHOP_SUBS.has(sub));
    const repo = await ensureFootballUniverseSeeded(ctx.prisma);
    await handleEconomySubcommand(sub, interaction, repo);
  },
};

export const footballAdminCommand: SlashCommand = {
  name: "fadmin",
  description: "Football Universe admin controls (Admins only)",
  moduleId: "football",
  toJSON: buildFootballAdminCommand,
  async execute(interaction, ctx) {
    const sub = interaction.options.getSubcommand(true);
    await deferFast(interaction, sub !== "drop");
    const repo = await ensureFootballUniverseSeeded(ctx.prisma);
    await handleAdminGroup(sub, interaction, repo);
  },
};

export const FOOTBALL_UNIVERSE_COMMANDS: SlashCommand[] = [
  footballUniverseCommand,
  footballSquadCommand,
  footballMatchCommand,
  footballShopCommand,
  footballAdminCommand,
];
