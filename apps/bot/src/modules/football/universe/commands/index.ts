/**
 * Exports all 5 Football Club Universe slash commands (/football, /fsquad, /fmatch, /fshop, /fadmin).
 * Each command stays cleanly under Discord's 4,000-character API limit.
 */

import type { SlashCommand } from "../../../../core/types.js";
import { ensureFootballUniverseSeeded } from "../prisma-repository.js";
import { handleClubSubcommand } from "./club-handlers.js";
import { handleAdminGroup, handleCompetitiveSubcommand } from "./comp-handlers.js";
import { handleEconomySubcommand } from "./economy-handlers.js";
import { handleCircuitCommand, handleMatchGroup } from "./match-handlers.js";
import {
  buildFootballAdminCommand,
  buildFootballCoreCommand,
  buildFootballMatchCommand,
  buildFootballShopCommand,
  buildFootballSquadCommand,
} from "./schema.js";
import { handleSquadGroup, handleTrainAndRankup } from "./squad-handlers.js";

export const footballUniverseCommand: SlashCommand = {
  name: "football",
  description: "Football Club Universe — club, Dex, players, training, Circuit & rankings",
  moduleId: "football",
  toJSON: buildFootballCoreCommand,
  async execute(interaction, ctx) {
    const repo = await ensureFootballUniverseSeeded(ctx.prisma);
    const sub = interaction.options.getSubcommand(true);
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
};

export const footballSquadCommand: SlashCommand = {
  name: "fsquad",
  description: "Football Squad Builder — 11+5 XI, formations, tactics & presets",
  moduleId: "football",
  toJSON: buildFootballSquadCommand,
  async execute(interaction, ctx) {
    const repo = await ensureFootballUniverseSeeded(ctx.prisma);
    await handleSquadGroup(interaction.options.getSubcommand(true), interaction, repo);
  },
};

export const footballMatchCommand: SlashCommand = {
  name: "fmatch",
  description: "Football Matches — live H2H, CPU clubs, Ranked & Tournaments",
  moduleId: "football",
  toJSON: buildFootballMatchCommand,
  async execute(interaction, ctx) {
    const repo = await ensureFootballUniverseSeeded(ctx.prisma);
    const sub = interaction.options.getSubcommand(true);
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
    const repo = await ensureFootballUniverseSeeded(ctx.prisma);
    await handleEconomySubcommand(interaction.options.getSubcommand(true), interaction, repo);
  },
};

export const footballAdminCommand: SlashCommand = {
  name: "fadmin",
  description: "Football Universe admin controls (Admins only)",
  moduleId: "football",
  toJSON: buildFootballAdminCommand,
  async execute(interaction, ctx) {
    const repo = await ensureFootballUniverseSeeded(ctx.prisma);
    await handleAdminGroup(interaction.options.getSubcommand(true), interaction, repo);
  },
};

export const FOOTBALL_UNIVERSE_COMMANDS: SlashCommand[] = [
  footballUniverseCommand,
  footballSquadCommand,
  footballMatchCommand,
  footballShopCommand,
  footballAdminCommand,
];
