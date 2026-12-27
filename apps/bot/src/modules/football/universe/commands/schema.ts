/**
 * Unified /football SlashCommandBuilder (24 top-level options, strictly <= Discord's 25 limit).
 * Groups every command from the Football Club Universe spec cleanly.
 */

import { SlashCommandBuilder } from "discord.js";
import { PACK_CATALOG, STORE_BUNDLES } from "../balance.js";
import { FORMATION_NAMES } from "../squad-service.js";

export function buildFootballSlashCommand() {
  return new SlashCommandBuilder()
    .setName("football")
    .setDescription("Football Club Universe — collect, build squads, train, match, trade & compete")
    .addSubcommand((s) =>
      s.setName("start").setDescription("Found your football club with a randomized 11+5 beginner squad")
        .addStringOption((o) => o.setName("name").setDescription("Club name (2-28 chars)").setMinLength(2).setMaxLength(28))
        .addStringOption((o) => o.setName("badge").setDescription("Emoji crest (e.g. 🦁, 🐢)"))
        .addStringOption((o) => o.setName("abbr").setDescription("2-4 letter tag").setMaxLength(4)),
    )
    .addSubcommand((s) => s.setName("help").setDescription("Interactive Football Club Universe guide"))
    .addSubcommand((s) =>
      s.setName("club").setDescription("Customize your club name, badge, or abbreviation")
        .addStringOption((o) => o.setName("name").setDescription("New club name").setMaxLength(28))
        .addStringOption((o) => o.setName("badge").setDescription("New emoji badge"))
        .addStringOption((o) => o.setName("abbr").setDescription("New abbreviation").setMaxLength(4)),
    )
    .addSubcommand((s) =>
      s.setName("profile").setDescription("View a manager's Football Club profile")
        .addUserOption((o) => o.setName("user").setDescription("Manager to inspect")),
    )
    .addSubcommand((s) =>
      s.setName("dex").setDescription("Browse the Football Dex collection book")
        .addStringOption((o) => o.setName("filter").setDescription("View mode").addChoices(
          { name: "All", value: "all" }, { name: "Owned", value: "owned" }, { name: "Missing", value: "missing" },
        ))
        .addStringOption((o) => o.setName("rarity").setDescription("Filter rarity").addChoices(
          { name: "Common", value: "COMMON" }, { name: "Rare", value: "RARE" }, { name: "Elite", value: "ELITE" },
          { name: "Champion", value: "CHAMPION" }, { name: "World Class", value: "WORLD_CLASS" }, { name: "Legendary", value: "LEGENDARY" },
        ))
        .addStringOption((o) => o.setName("league").setDescription("Filter by league"))
        .addStringOption((o) => o.setName("position").setDescription("Filter by position (e.g. ST, CB, GK)"))
        .addIntegerOption((o) => o.setName("page").setDescription("Page number").setMinValue(1)),
    )
    .addSubcommand((s) =>
      s.setName("collection").setDescription("Browse your owned card instances")
        .addStringOption((o) => o.setName("position").setDescription("Filter by position"))
        .addIntegerOption((o) => o.setName("page").setDescription("Page number").setMinValue(1)),
    )
    .addSubcommand((s) =>
      s.setName("player").setDescription("Inspect a player template or owned card by ID/name")
        .addStringOption((o) => o.setName("query").setDescription("Card ID or player name").setRequired(true)),
    )
    .addSubcommand((s) =>
      s.setName("claim").setDescription("Claim an active channel spawn or your daily guaranteed player")
        .addStringOption((o) => o.setName("guess").setDescription("Guess the spawned player's name (omit for daily player)")),
    )
    .addSubcommandGroup((g) =>
      g.setName("squad").setDescription("Manage your 11+5 squad, formations, tactics, and presets")
        .addSubcommand((s) => s.setName("view").setDescription("View your active squad pitch, OVR, Bench OVR & Chemistry"))
        .addSubcommand((s) =>
          s.setName("formation").setDescription("Switch your active formation")
            .addStringOption((o) => o.setName("shape").setDescription("Formation").setRequired(true)
              .addChoices(...FORMATION_NAMES.map((f) => ({ name: f, value: f })))),
        )
        .addSubcommand((s) =>
          s.setName("optimize").setDescription("Auto-build your 11+5 squad")
            .addStringOption((o) => o.setName("mode").setDescription("Optimization mode").setRequired(true)
              .addChoices({ name: "Tactical Fit (Chemistry + Position)", value: "TACTICAL_FIT" }, { name: "Max OVR", value: "OVR" })),
        )
        .addSubcommand((s) =>
          s.setName("edit").setDescription("Assign an owned card to slot 0-10 (XI) or 11-15 (Bench)")
            .addIntegerOption((o) => o.setName("slot").setDescription("Slot index (0-10 XI, 11-15 Bench)").setRequired(true).setMinValue(0).setMaxValue(15))
            .addStringOption((o) => o.setName("card_id").setDescription("Owned card ID").setRequired(true)),
        )
        .addSubcommand((s) =>
          s.setName("tactics").setDescription("Configure team mentality, build-up, press, width & line")
            .addStringOption((o) => o.setName("mentality").setDescription("Mentality").addChoices(
              { name: "Defensive", value: "DEFENSIVE" }, { name: "Balanced", value: "BALANCED" }, { name: "Attacking", value: "ATTACKING" },
            ))
            .addStringOption((o) => o.setName("buildup").setDescription("Build-up style").addChoices(
              { name: "Short Passing", value: "SHORT_PASSING" }, { name: "Direct Passing", value: "DIRECT_PASSING" },
              { name: "Counterattack", value: "COUNTERATTACK" }, { name: "Possession", value: "POSSESSION" },
            ))
            .addStringOption((o) => o.setName("defense").setDescription("Defensive approach").addChoices(
              { name: "Low Block", value: "LOW_BLOCK" }, { name: "Mid Block", value: "MID_BLOCK" }, { name: "High Press", value: "HIGH_PRESS" },
            ))
            .addStringOption((o) => o.setName("width").setDescription("Attacking width").addChoices(
              { name: "Narrow", value: "NARROW" }, { name: "Balanced", value: "BALANCED" }, { name: "Wide", value: "WIDE" },
            ))
            .addStringOption((o) => o.setName("line").setDescription("Defensive line").addChoices(
              { name: "Deep", value: "DEEP" }, { name: "Balanced", value: "BALANCED" }, { name: "High", value: "HIGH" },
            )),
        )
        .addSubcommand((s) =>
          s.setName("save").setDescription("Save or load a squad preset slot (1-5)")
            .addIntegerOption((o) => o.setName("slot").setDescription("Preset slot 1-5").setRequired(true).setMinValue(1).setMaxValue(5))
            .addStringOption((o) => o.setName("name").setDescription("Preset name").setMaxLength(24)),
        ),
    )
    .addSubcommand((s) =>
      s.setName("train").setDescription("Train a player card's specific attributes (with preview)")
        .addStringOption((o) => o.setName("card_id").setDescription("Owned card ID").setRequired(true))
        .addStringOption((o) => o.setName("focus").setDescription("Attribute focus").setRequired(true).addChoices(
          { name: "Pace", value: "PACE" }, { name: "Shooting", value: "SHOOTING" }, { name: "Passing", value: "PASSING" },
          { name: "Dribbling", value: "DRIBBLING" }, { name: "Defending", value: "DEFENDING" },
          { name: "Physical", value: "PHYSICAL" }, { name: "Goalkeeping", value: "GOALKEEPING" },
        ))
        .addBooleanOption((o) => o.setName("confirm").setDescription("Set true to apply (false previews before/after)")),
    )
    .addSubcommand((s) =>
      s.setName("rankup").setDescription("Rank up a card (Guaranteed or non-destructive Breakthrough)")
        .addStringOption((o) => o.setName("card_id").setDescription("Owned card ID").setRequired(true))
        .addStringOption((o) => o.setName("mode").setDescription("Upgrade mode").addChoices(
          { name: "Preview Costs & Odds", value: "preview" },
          { name: "Guaranteed Upgrade", value: "guaranteed" },
          { name: "Breakthrough Training (Odds + Pity)", value: "breakthrough" },
        ))
        .addStringOption((o) => o.setName("duplicate_id").setDescription("Optional duplicate card ID to halve guaranteed cost")),
    )
    .addSubcommandGroup((g) =>
      g.setName("match").setDescription("Interactive 90-min H2H & CPU matches with Manager Decisions")
        .addSubcommand((s) =>
          s.setName("cpu").setDescription("Play an interactive PvE match vs a labeled CPU club")
            .addStringOption((o) => o.setName("tier").setDescription("CPU club").addChoices(
              { name: "Training Academy (62 OVR)", value: "training_xi" },
              { name: "Academy Cup (69 OVR)", value: "academy_cup" },
              { name: "League Tour (76 OVR)", value: "league_tour" },
              { name: "Tactical Challenge (82 OVR)", value: "tactical_challenge" },
              { name: "Boss Club (89 OVR)", value: "boss_club" },
              { name: "Eternal Legends (93 OVR)", value: "campaign_champions" },
            )),
        )
        .addSubcommand((s) =>
          s.setName("challenge").setDescription("Challenge a manager to an interactive H2H match")
            .addUserOption((o) => o.setName("opponent").setDescription("Manager to challenge").setRequired(true)),
        )
        .addSubcommand((s) =>
          s.setName("friendly").setDescription("Play a friendly H2H match (limited rewards)")
            .addUserOption((o) => o.setName("opponent").setDescription("Manager to play").setRequired(true)),
        )
        .addSubcommand((s) => s.setName("ranked").setDescription("Join ranked matchmaking queue (expanding MMR bands)"))
        .addSubcommand((s) => s.setName("status").setDescription("Resume or inspect your active matches")),
    )
    .addSubcommand((s) => s.setName("circuit").setDescription("Launch Chance Circuit (5×2 rapid attacking scenarios)"))
    .addSubcommand((s) =>
      s.setName("market").setDescription("Browse active fixed-price player market listings")
        .addStringOption((o) => o.setName("template_id").setDescription("Optional template ID to check median price")),
    )
    .addSubcommand((s) =>
      s.setName("sell").setDescription("List a card on the market or cancel a listing")
        .addStringOption((o) => o.setName("card_id").setDescription("Owned card ID to list"))
        .addIntegerOption((o) => o.setName("price").setDescription("Fixed price in coins").setMinValue(100).setMaxValue(500000))
        .addStringOption((o) => o.setName("cancel_listing_id").setDescription("Listing ID to cancel")),
    )
    .addSubcommand((s) =>
      s.setName("buy").setDescription("Buy a fixed-price listing atomically")
        .addStringOption((o) => o.setName("listing_id").setDescription("Market listing ID").setRequired(true)),
    )
    .addSubcommand((s) =>
      s.setName("trade").setDescription("Secure direct card & resource trading")
        .addStringOption((o) => o.setName("action").setDescription("Trade action").setRequired(true).addChoices(
          { name: "Create", value: "create" }, { name: "Add Card", value: "add_card" },
          { name: "Remove Card", value: "remove_card" }, { name: "Set Coins", value: "set_coins" },
          { name: "Set Tokens", value: "set_tokens" }, { name: "Confirm", value: "confirm" },
          { name: "Cancel", value: "cancel" }, { name: "View", value: "view" },
        ))
        .addUserOption((o) => o.setName("user").setDescription("Target manager (for create)"))
        .addStringOption((o) => o.setName("trade_id").setDescription("Trade ID"))
        .addStringOption((o) => o.setName("card_id").setDescription("Card ID"))
        .addIntegerOption((o) => o.setName("amount").setDescription("Coins or Rank Tokens amount").setMinValue(0)),
    )
    .addSubcommand((s) =>
      s.setName("store").setDescription("Browse Football Store packs, odds & guaranteed bundles")
        .addStringOption((o) => o.setName("buy_item").setDescription("Purchase a non-random bundle by ID")
          .addChoices(...STORE_BUNDLES.map((b) => ({ name: `${b.name} (${b.cost.amount} ${b.cost.resource})`, value: b.id })))),
    )
    .addSubcommand((s) =>
      s.setName("pack").setDescription("Open an earned-currency pack (exact odds disclosed in /football store)")
        .addStringOption((o) => o.setName("type").setDescription("Pack type").setRequired(true)
          .addChoices(...PACK_CATALOG.map((p) => ({ name: `${p.name} (${p.cost.amount} ${p.cost.resource})`, value: p.id }))))
        .addIntegerOption((o) => o.setName("count").setDescription("How many to open (1-5)").setMinValue(1).setMaxValue(5)),
    )
    .addSubcommand((s) =>
      s.setName("rewards").setDescription("Claim daily, weekly, first-match, or Dex milestone rewards")
        .addStringOption((o) => o.setName("claim").setDescription("Reward to claim").addChoices(
          { name: "All Dex Milestones", value: "dex" },
          { name: "Daily Coach Check-In", value: "daily_training" },
          { name: "First Match of the Day", value: "first_match_day" },
          { name: "Weekly Club Objective", value: "weekly_grind" },
        )),
    )
    .addSubcommand((s) => s.setName("events").setDescription("View active configurable football events & PvE circuits"))
    .addSubcommand((s) =>
      s.setName("tournament").setDescription("Create, join, start, or inspect server tournaments")
        .addStringOption((o) => o.setName("action").setDescription("Action").setRequired(true).addChoices(
          { name: "List / Brackets", value: "list" }, { name: "Create", value: "create" },
          { name: "Join", value: "join" }, { name: "Start", value: "start" },
        ))
        .addStringOption((o) => o.setName("name").setDescription("Tournament name (for create)"))
        .addStringOption((o) => o.setName("format").setDescription("Format").addChoices(
          { name: "Single Elimination", value: "SINGLE_ELIM" }, { name: "Double Elimination", value: "DOUBLE_ELIM" },
          { name: "Round Robin", value: "ROUND_ROBIN" }, { name: "Group + Knockout", value: "GROUP_KNOCKOUT" },
        ))
        .addStringOption((o) => o.setName("tournament_id").setDescription("Tournament ID"))
        .addIntegerOption((o) => o.setName("max_ovr").setDescription("Optional squad OVR cap (e.g. 85)")),
    )
    .addSubcommand((s) =>
      s.setName("leaderboard").setDescription("View separated competitive & collection leaderboards")
        .addStringOption((o) => o.setName("category").setDescription("Ranking board").addChoices(
          { name: "Ranked Rating (MMR)", value: "rating" },
          { name: "Seasonal Stars", value: "stars" },
          { name: "Tournament Wins", value: "tournaments" },
          { name: "Dex Collection %", value: "collection" },
          { name: "Club Level", value: "level" },
        )),
    )
    .addSubcommandGroup((g) =>
      g.setName("admin").setDescription("Football administration controls (Administrator only)")
        .addSubcommand((s) =>
          s.setName("spawn_config").setDescription("Configure spawn channel & frequency")
            .addChannelOption((o) => o.setName("channel").setDescription("Allow spawns in this channel"))
            .addIntegerOption((o) => o.setName("messages").setDescription("Messages per spawn (5-200)").setMinValue(5).setMaxValue(200))
            .addBooleanOption((o) => o.setName("enabled").setDescription("Enable or disable spawns")),
        )
        .addSubcommand((s) =>
          s.setName("drop").setDescription("Force a spawn right now in this channel")
            .addStringOption((o) => o.setName("kind").setDescription("Spawn kind").addChoices(
              { name: "Standard", value: "STANDARD" }, { name: "Rare", value: "RARE" },
              { name: "Mystery", value: "MYSTERY" }, { name: "Event", value: "EVENT" }, { name: "Legend", value: "LEGEND" },
            )),
        )
        .addSubcommand((s) =>
          s.setName("event_toggle").setDescription("Enable or disable a seasonal football event")
            .addStringOption((o) => o.setName("key").setDescription("Event key").setRequired(true))
            .addBooleanOption((o) => o.setName("enabled").setDescription("Enabled state").setRequired(true)),
        )
        .addSubcommand((s) =>
          s.setName("pause").setDescription("Pause or resume a football feature during faults")
            .addStringOption((o) => o.setName("feature").setDescription("Feature name (market/trade/spawns/matches)").setRequired(true))
            .addBooleanOption((o) => o.setName("paused").setDescription("True to pause, false to resume").setRequired(true)),
        )
        .addSubcommand((s) => s.setName("logs").setDescription("View recent Football admin audit log entries")),
    )
    .toJSON();
}
