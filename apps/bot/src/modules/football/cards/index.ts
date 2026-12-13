import { SlashCommandBuilder } from "discord.js";
import type { SlashCommand } from "../../../core/types.js";
import { searchPlayersForAutocomplete } from "../catalog.js";
import {
  handleFdCooldowns,
  handleFdDrop,
  handleFdFavorite,
  handleFdGive,
  handleFdInfo,
  handleFdLast,
  handleFdTransfer,
  handleFdUpgrade,
} from "./fd-actions.js";
import {
  handleFdCollection,
  handleFdCompare,
  handleFdCompletion,
  handleFdCount,
  handleFdDuplicate,
  handleFdRankings,
} from "./fd-collection.js";
import { autocompleteOwnedCards } from "./fd-helpers.js";

const POS_CHOICES = [
  { name: "GK", value: "GK" },
  { name: "DEF", value: "DEF" },
  { name: "MID", value: "MID" },
  { name: "FWD", value: "FWD" },
];

export const cardsCommand: SlashCommand = {
  name: "cards",
  description: "Manage your cards — compare, upgrade, transfer, favorite, drop & more",
  moduleId: "football",
  toJSON() {
    return new SlashCommandBuilder()
      .setName(this.name)
      .setDescription(this.description)
      .addSubcommand((sub) =>
        sub
          .setName("compare")
          .setDescription("Compare your collection with another user")
          .addUserOption((o) => o.setName("user").setDescription("User to compare with").setRequired(true)),
      )
      .addSubcommand((sub) =>
        sub
          .setName("completion")
          .setDescription("Show your current completion of the player catalog")
          .addUserOption((o) => o.setName("user").setDescription("User to check").setRequired(false)),
      )
      .addSubcommand((sub) =>
        sub
          .setName("give")
          .setDescription("Give one of your cards to another user")
          .addUserOption((o) => o.setName("user").setDescription("Recipient").setRequired(true))
          .addStringOption((o) => o.setName("card").setDescription("Card to give").setAutocomplete(true).setRequired(true)),
      )
      .addSubcommand((sub) =>
        sub
          .setName("info")
          .setDescription("Display detailed info for one of your cards")
          .addStringOption((o) => o.setName("card").setDescription("Card to inspect").setAutocomplete(true).setRequired(true)),
      )
      .addSubcommand((sub) =>
        sub
          .setName("last")
          .setDescription("Display info of your (or another user's) last caught card")
          .addUserOption((o) => o.setName("user").setDescription("User to check").setRequired(false)),
      )
      .addSubcommand((sub) =>
        sub
          .setName("rankings")
          .setDescription("List top footballers ranked by Overall rating")
          .addStringOption((o) => o.setName("position").setDescription("Filter by position").addChoices(...POS_CHOICES).setRequired(false))
          .addStringOption((o) => o.setName("club").setDescription("Filter by club").setRequired(false)),
      )
      .addSubcommand((sub) =>
        sub
          .setName("upgrade")
          .setDescription("Upgrade a card's training level (+1 OVR, up to +5) using Coins")
          .addStringOption((o) => o.setName("card").setDescription("Card to upgrade").setAutocomplete(true).setRequired(true)),
      )
      .addSubcommand((sub) =>
        sub
          .setName("transfer")
          .setDescription("Transfer training levels from one card to another")
          .addStringOption((o) => o.setName("from_card").setDescription("Trained source card").setAutocomplete(true).setRequired(true))
          .addStringOption((o) => o.setName("to_card").setDescription("Target card").setAutocomplete(true).setRequired(true)),
      )
      .addSubcommand((sub) =>
        sub
          .setName("duplicate")
          .setDescription("Show your most duplicated players")
          .addUserOption((o) => o.setName("user").setDescription("User to inspect").setRequired(false)),
      )
      .addSubcommand((sub) =>
        sub
          .setName("collection")
          .setDescription("Show all copies owned of a specific player")
          .addStringOption((o) => o.setName("player").setDescription("Player name").setAutocomplete(true).setRequired(true))
          .addUserOption((o) => o.setName("user").setDescription("User to inspect").setRequired(false)),
      )
      .addSubcommand((sub) =>
        sub.setName("cooldowns").setDescription("Check your current cooldowns for packs and tasks"),
      )
      .addSubcommand((sub) =>
        sub
          .setName("count")
          .setDescription("Count how many cards you have")
          .addUserOption((o) => o.setName("user").setDescription("User to inspect").setRequired(false))
          .addStringOption((o) => o.setName("position").setDescription("Filter by position").addChoices(...POS_CHOICES).setRequired(false)),
      )
      .addSubcommand((sub) =>
        sub
          .setName("drop")
          .setDescription("Drop one of your cards in the current channel for others to catch")
          .addStringOption((o) => o.setName("card").setDescription("Card to drop").setAutocomplete(true).setRequired(true)),
      )
      .addSubcommand((sub) =>
        sub
          .setName("favorite")
          .setDescription("Toggle favorite protection on a card")
          .addStringOption((o) => o.setName("card").setDescription("Card to favorite/unfavorite").setAutocomplete(true).setRequired(true)),
      )
      .toJSON();
  },
  async autocomplete(interaction, ctx) {
    const sub = interaction.options.getSubcommand(true);
    const focused = interaction.options.getFocused(true);

    if (sub === "collection" && focused.name === "player") {
      const players = await searchPlayersForAutocomplete(ctx.prisma, focused.value);
      await interaction.respond(
        players.map((p) => ({ name: `${p.name} (${p.overall} ${p.exactPos})`, value: p.slug })),
      );
      return;
    }

    const unslottedOnly = sub === "give" || sub === "drop";
    const minLevel = sub === "transfer" && focused.name === "from_card" ? 1 : undefined;
    const choices = await autocompleteOwnedCards(ctx.prisma, interaction.user.id, focused.value, {
      unslottedOnly,
      ...(minLevel ? { minLevel } : {}),
    });
    await interaction.respond(choices);
  },
  async execute(interaction, ctx) {
    const sub = interaction.options.getSubcommand(true);

    if (sub === "compare") return handleFdCompare(interaction, ctx);
    if (sub === "completion") return handleFdCompletion(interaction, ctx);
    if (sub === "duplicate") return handleFdDuplicate(interaction, ctx);
    if (sub === "collection") return handleFdCollection(interaction, ctx);
    if (sub === "count") return handleFdCount(interaction, ctx);
    if (sub === "rankings") return handleFdRankings(interaction, ctx);
    if (sub === "info") return handleFdInfo(interaction, ctx);
    if (sub === "last") return handleFdLast(interaction, ctx);
    if (sub === "give") return handleFdGive(interaction, ctx);
    if (sub === "upgrade") return handleFdUpgrade(interaction, ctx);
    if (sub === "transfer") return handleFdTransfer(interaction, ctx);
    if (sub === "favorite") return handleFdFavorite(interaction, ctx);
    if (sub === "drop") return handleFdDrop(interaction, ctx);
    if (sub === "cooldowns") return handleFdCooldowns(interaction, ctx);
  },
};
