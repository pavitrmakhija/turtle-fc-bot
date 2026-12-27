/**
 * Unified /football SlashCommand router connecting Discord interactions to
 * domain services and PostgreSQL persistence via PrismaFootballRepository.
 */

import type { SlashCommand } from "../../../../core/types.js";
import { ensureFootballUniverseSeeded } from "../prisma-repository.js";
import { handleClubSubcommand } from "./club-handlers.js";
import { handleAdminGroup, handleCompetitiveSubcommand } from "./comp-handlers.js";
import { handleEconomySubcommand } from "./economy-handlers.js";
import { handleCircuitCommand, handleMatchGroup } from "./match-handlers.js";
import { buildFootballSlashCommand } from "./schema.js";
import { handleSquadGroup, handleTrainAndRankup } from "./squad-handlers.js";

export const footballUniverseCommand: SlashCommand = {
  name: "football",
  description: "Football Club Universe — collect, build squads, train, match, trade & compete",
  moduleId: "football",
  toJSON() {
    return buildFootballSlashCommand();
  },
  async execute(interaction, ctx) {
    const repo = await ensureFootballUniverseSeeded(ctx.prisma);
    const group = interaction.options.getSubcommandGroup(false);
    const sub = interaction.options.getSubcommand(true);

    if (group === "squad") {
      await handleSquadGroup(sub, interaction, repo);
      return;
    }
    if (group === "match") {
      await handleMatchGroup(sub, interaction, repo);
      return;
    }
    if (group === "admin") {
      await handleAdminGroup(sub, interaction, repo);
      return;
    }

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
    if (["store", "pack", "rewards", "market", "sell", "buy", "trade"].includes(sub)) {
      await handleEconomySubcommand(sub, interaction, repo);
      return;
    }
    if (["events", "leaderboard", "tournament"].includes(sub)) {
      await handleCompetitiveSubcommand(sub, interaction, repo);
    }
  },
};
