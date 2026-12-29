/**
 * SlashCommandBuilders for Football Club Universe.
 * Split across 5 focused commands so EVERY command stays well below Discord's
 * 4,000-character combined (name + description + value) hard API limit.
 */

import { SlashCommandBuilder } from "discord.js";
import { PACK_CATALOG, STORE_BUNDLES } from "../balance.js";
import { FORMATION_NAMES } from "../squad-service.js";

export function buildFootballCoreCommand() {
  return new SlashCommandBuilder()
    .setName("fc")
    .setDescription("Football Club Universe — club, Dex, info, catching, training & rankings")
    .addSubcommand((s) =>
      s.setName("start").setDescription("Found your club with a randomized 11+5 squad")
        .addStringOption((o) => o.setName("name").setDescription("Club name (2-28 chars)").setMinLength(2).setMaxLength(28))
        .addStringOption((o) => o.setName("badge").setDescription("Emoji crest"))
        .addStringOption((o) => o.setName("abbr").setDescription("2-4 letter tag").setMaxLength(4)),
    )
    .addSubcommand((s) => s.setName("help").setDescription("Show all Football commands"))
    .addSubcommand((s) =>
      s.setName("club").setDescription("Customize club name, badge, or tag")
        .addStringOption((o) => o.setName("name").setDescription("New club name").setMaxLength(28))
        .addStringOption((o) => o.setName("badge").setDescription("New emoji badge"))
        .addStringOption((o) => o.setName("abbr").setDescription("New tag").setMaxLength(4)),
    )
    .addSubcommand((s) =>
      s.setName("profile").setDescription("View a club profile")
        .addUserOption((o) => o.setName("user").setDescription("Manager to inspect")),
    )
    .addSubcommand((s) =>
      s.setName("dex").setDescription("Browse Football Dex discovery book")
        .addStringOption((o) => o.setName("filter").setDescription("View mode").addChoices(
          { name: "All", value: "all" }, { name: "Owned", value: "owned" }, { name: "Missing", value: "missing" },
        ))
        .addStringOption((o) => o.setName("rarity").setDescription("Rarity").addChoices(
          { name: "Common", value: "COMMON" }, { name: "Rare", value: "RARE" }, { name: "Elite", value: "ELITE" },
          { name: "Champion", value: "CHAMPION" }, { name: "World Class", value: "WORLD_CLASS" }, { name: "Legendary", value: "LEGENDARY" },
        ))
        .addStringOption((o) => o.setName("league").setDescription("League filter"))
        .addStringOption((o) => o.setName("position").setDescription("Position filter"))
        .addIntegerOption((o) => o.setName("page").setDescription("Page").setMinValue(1)),
    )
    .addSubcommand((s) =>
      s.setName("collection").setDescription("Browse owned cards")
        .addStringOption((o) => o.setName("position").setDescription("Position filter"))
        .addIntegerOption((o) => o.setName("page").setDescription("Page").setMinValue(1)),
    )
    .addSubcommand((s) =>
      s.setName("info").setDescription("Inspect an owned player card")
        .addStringOption((o) =>
          o.setName("query").setDescription("Owned card name or card ID").setRequired(true).setAutocomplete(true),
        )
        .addUserOption((o) =>
          o.setName("user").setDescription("Manager whose owned card to view (defaults to you)"),
        ),
    )
    .addSubcommand((s) =>
      s.setName("catch").setDescription("Catch a spawned footballer or collect your daily player")
        .addStringOption((o) => o.setName("guess").setDescription("Spawn guess (omit for daily)")),
    )
    .addSubcommand((s) =>
      s.setName("train").setDescription("Train player attributes (preview first)")
        .addStringOption((o) => o.setName("card_id").setDescription("Card ID").setRequired(true))
        .addStringOption((o) => o.setName("focus").setDescription("Focus").setRequired(true).addChoices(
          { name: "Pace", value: "PACE" }, { name: "Shooting", value: "SHOOTING" }, { name: "Passing", value: "PASSING" },
          { name: "Dribbling", value: "DRIBBLING" }, { name: "Defending", value: "DEFENDING" },
          { name: "Physical", value: "PHYSICAL" }, { name: "Goalkeeping", value: "GOALKEEPING" },
        ))
        .addBooleanOption((o) => o.setName("confirm").setDescription("Apply upgrade")),
    )
    .addSubcommand((s) =>
      s.setName("rankup").setDescription("Rank up a card (Guaranteed or Breakthrough)")
        .addStringOption((o) => o.setName("card_id").setDescription("Card ID").setRequired(true))
        .addStringOption((o) => o.setName("mode").setDescription("Mode").addChoices(
          { name: "Preview", value: "preview" },
          { name: "Guaranteed", value: "guaranteed" },
          { name: "Breakthrough (Odds+Pity)", value: "breakthrough" },
        ))
        .addStringOption((o) => o.setName("duplicate_id").setDescription("Duplicate card ID")),
    )
    .addSubcommand((s) =>
      s.setName("circuit").setDescription("Play Chance Circuit (5x2 attacking mode)")
        .addUserOption((o) => o.setName("opponent").setDescription("Challenge another manager in H2H Circuit")),
    )
    .addSubcommand((s) =>
      s.setName("rewards").setDescription("Claim daily, weekly & Dex rewards")
        .addStringOption((o) => o.setName("claim").setDescription("Reward").addChoices(
          { name: "Dex Milestones", value: "dex" },
          { name: "Daily Check-In", value: "daily_training" },
          { name: "First Match", value: "first_match_day" },
          { name: "Weekly Objective", value: "weekly_grind" },
        )),
    )
    .addSubcommand((s) => s.setName("events").setDescription("View seasonal events & PvE circuits"))
    .addSubcommand((s) =>
      s.setName("leaderboard").setDescription("View Football leaderboards")
        .addStringOption((o) => o.setName("category").setDescription("Board").addChoices(
          { name: "MMR", value: "rating" },
          { name: "Stars", value: "stars" },
          { name: "Tournaments", value: "tournaments" },
          { name: "Dex %", value: "collection" },
          { name: "Level", value: "level" },
        )),
    )
    .toJSON();
}

export function buildFootballSquadCommand() {
  return new SlashCommandBuilder()
    .setName("fcsquad")
    .setDescription("Football Squad Builder — 11+5 XI, formations, tactics & presets")
    .addSubcommand((s) => s.setName("view").setDescription("View pitch, XI OVR, Bench OVR & Chemistry"))
    .addSubcommand((s) =>
      s.setName("formation").setDescription("Switch active formation")
        .addStringOption((o) => o.setName("shape").setDescription("Formation").setRequired(true)
          .addChoices(...FORMATION_NAMES.map((f) => ({ name: f, value: f })))),
    )
    .addSubcommand((s) =>
      s.setName("optimize").setDescription("Auto-build 11+5 squad")
        .addStringOption((o) => o.setName("mode").setDescription("Mode").setRequired(true)
          .addChoices({ name: "Tactical Fit", value: "TACTICAL_FIT" }, { name: "Max OVR", value: "OVR" })),
    )
    .addSubcommand((s) =>
      s.setName("edit").setDescription("Place owned card into slot 0-15")
        .addIntegerOption((o) => o.setName("slot").setDescription("0-10 XI, 11-15 Bench").setRequired(true).setMinValue(0).setMaxValue(15))
        .addStringOption((o) => o.setName("card_id").setDescription("Owned card ID").setRequired(true)),
    )
    .addSubcommand((s) =>
      s.setName("tactics").setDescription("Set mentality, build-up, press, width & line")
        .addStringOption((o) => o.setName("mentality").setDescription("Mentality").addChoices(
          { name: "Defensive", value: "DEFENSIVE" }, { name: "Balanced", value: "BALANCED" }, { name: "Attacking", value: "ATTACKING" },
        ))
        .addStringOption((o) => o.setName("buildup").setDescription("Build-up").addChoices(
          { name: "Short Passing", value: "SHORT_PASSING" }, { name: "Direct Passing", value: "DIRECT_PASSING" },
          { name: "Counterattack", value: "COUNTERATTACK" }, { name: "Possession", value: "POSSESSION" },
        ))
        .addStringOption((o) => o.setName("defense").setDescription("Defense").addChoices(
          { name: "Low Block", value: "LOW_BLOCK" }, { name: "Mid Block", value: "MID_BLOCK" }, { name: "High Press", value: "HIGH_PRESS" },
        ))
        .addStringOption((o) => o.setName("width").setDescription("Width").addChoices(
          { name: "Narrow", value: "NARROW" }, { name: "Balanced", value: "BALANCED" }, { name: "Wide", value: "WIDE" },
        ))
        .addStringOption((o) => o.setName("line").setDescription("Line").addChoices(
          { name: "Deep", value: "DEEP" }, { name: "Balanced", value: "BALANCED" }, { name: "High", value: "HIGH" },
        )),
    )
    .addSubcommand((s) =>
      s.setName("save").setDescription("Save or switch squad preset (1-5)")
        .addIntegerOption((o) => o.setName("slot").setDescription("Slot 1-5").setRequired(true).setMinValue(1).setMaxValue(5))
        .addStringOption((o) => o.setName("name").setDescription("Preset name").setMaxLength(24)),
    )
    .addSubcommand((s) =>
      s.setName("roles").setDescription("Assign captain & set-piece takers by card ID")
        .addStringOption((o) => o.setName("captain").setDescription("Captain card ID"))
        .addStringOption((o) => o.setName("penalty").setDescription("Penalty taker card ID"))
        .addStringOption((o) => o.setName("freekick").setDescription("Free-kick taker card ID"))
        .addStringOption((o) => o.setName("corner").setDescription("Corner taker card ID")),
    )
    .toJSON();
}

export function buildFootballMatchCommand() {
  return new SlashCommandBuilder()
    .setName("fcmatch")
    .setDescription("Football Matches — live H2H, CPU clubs, Ranked & Tournaments")
    .addSubcommand((s) =>
      s.setName("cpu").setDescription("Play vs a labeled CPU club")
        .addStringOption((o) => o.setName("tier").setDescription("CPU club").addChoices(
          { name: "Training (62)", value: "training_xi" },
          { name: "Academy (69)", value: "academy_cup" },
          { name: "League (76)", value: "league_tour" },
          { name: "Tactical (82)", value: "tactical_challenge" },
          { name: "Boss (89)", value: "boss_club" },
          { name: "Legends (93)", value: "campaign_champions" },
        )),
    )
    .addSubcommand((s) =>
      s.setName("challenge").setDescription("Challenge a manager to knockout H2H")
        .addUserOption((o) => o.setName("opponent").setDescription("Manager").setRequired(true)),
    )
    .addSubcommand((s) =>
      s.setName("friendly").setDescription("Play a friendly H2H match")
        .addUserOption((o) => o.setName("opponent").setDescription("Manager").setRequired(true)),
    )
    .addSubcommand((s) => s.setName("ranked").setDescription("Join ranked matchmaking queue"))
    .addSubcommand((s) => s.setName("status").setDescription("Resume active match"))
    .addSubcommand((s) =>
      s.setName("tournament").setDescription("Create, join, start, view, or play tournaments")
        .addStringOption((o) => o.setName("action").setDescription("Action").setRequired(true).addChoices(
          { name: "List", value: "list" }, { name: "View Bracket", value: "view" }, { name: "Create", value: "create" },
          { name: "Join", value: "join" }, { name: "Start", value: "start" }, { name: "Play Match", value: "play" },
        ))
        .addStringOption((o) => o.setName("name").setDescription("Name"))
        .addStringOption((o) => o.setName("format").setDescription("Format").addChoices(
          { name: "Single Elim", value: "SINGLE_ELIM" }, { name: "Double Elim", value: "DOUBLE_ELIM" },
          { name: "Round Robin", value: "ROUND_ROBIN" }, { name: "Group+KO", value: "GROUP_KNOCKOUT" },
        ))
        .addStringOption((o) => o.setName("tournament_id").setDescription("Tournament ID"))
        .addIntegerOption((o) => o.setName("max_ovr").setDescription("Max OVR")),
    )
    .toJSON();
}

export function buildFootballShopCommand() {
  return new SlashCommandBuilder()
    .setName("fcshop")
    .setDescription("Football Store, Packs, Player Market & Direct Trading")
    .addSubcommand((s) =>
      s.setName("store").setDescription("View packs, odds & guaranteed bundles")
        .addStringOption((o) => o.setName("buy_item").setDescription("Bundle ID")
          .addChoices(...STORE_BUNDLES.map((b) => ({ name: `${b.name} (${b.cost.amount} ${b.cost.resource})`, value: b.id })))),
    )
    .addSubcommand((s) =>
      s.setName("pack").setDescription("Open an earned-currency pack")
        .addStringOption((o) => o.setName("type").setDescription("Pack").setRequired(true)
          .addChoices(...PACK_CATALOG.map((p) => ({ name: `${p.name} (${p.cost.amount} ${p.cost.resource})`, value: p.id }))))
        .addIntegerOption((o) => o.setName("count").setDescription("1-5 packs").setMinValue(1).setMaxValue(5)),
    )
    .addSubcommand((s) =>
      s.setName("market").setDescription("Browse & filter player market listings")
        .addStringOption((o) => o.setName("template_id").setDescription("Template ID"))
        .addStringOption((o) => o.setName("position").setDescription("Position (e.g. ST, CM, GK)"))
        .addStringOption((o) => o.setName("rarity").setDescription("Rarity").addChoices(
          { name: "Common", value: "COMMON" }, { name: "Rare", value: "RARE" }, { name: "Elite", value: "ELITE" },
          { name: "Champion", value: "CHAMPION" }, { name: "World Class", value: "WORLD_CLASS" }, { name: "Legendary", value: "LEGENDARY" },
        )),
    )
    .addSubcommand((s) =>
      s.setName("sell").setDescription("List a card or cancel listing")
        .addStringOption((o) => o.setName("card_id").setDescription("Card ID"))
        .addIntegerOption((o) => o.setName("price").setDescription("Coins").setMinValue(100).setMaxValue(500000))
        .addStringOption((o) => o.setName("cancel_listing_id").setDescription("Listing ID")),
    )
    .addSubcommand((s) =>
      s.setName("buy").setDescription("Buy a market listing")
        .addStringOption((o) => o.setName("listing_id").setDescription("Listing ID").setRequired(true)),
    )
    .addSubcommand((s) =>
      s.setName("trade").setDescription("Direct card & resource trading")
        .addStringOption((o) => o.setName("action").setDescription("Action").setRequired(true).addChoices(
          { name: "Create", value: "create" }, { name: "Add Card", value: "add_card" },
          { name: "Remove Card", value: "remove_card" }, { name: "Set Coins", value: "set_coins" },
          { name: "Set Tokens", value: "set_tokens" }, { name: "Confirm", value: "confirm" },
          { name: "Cancel", value: "cancel" }, { name: "View", value: "view" },
        ))
        .addUserOption((o) => o.setName("user").setDescription("Partner"))
        .addStringOption((o) => o.setName("trade_id").setDescription("Trade ID"))
        .addStringOption((o) => o.setName("card_id").setDescription("Card ID"))
        .addIntegerOption((o) => o.setName("amount").setDescription("Amount").setMinValue(0)),
    )
    .toJSON();
}

export function buildFootballAdminCommand() {
  return new SlashCommandBuilder()
    .setName("fcadmin")
    .setDescription("Football Universe admin controls (Admins only)")
    .addSubcommand((s) =>
      s.setName("spawn_config").setDescription("Configure spawn channel & rate")
        .addChannelOption((o) => o.setName("channel").setDescription("Channel"))
        .addIntegerOption((o) => o.setName("messages").setDescription("Msgs/spawn").setMinValue(5).setMaxValue(200))
        .addBooleanOption((o) => o.setName("enabled").setDescription("Enabled")),
    )
    .addSubcommand((s) =>
      s.setName("autospawn").setDescription("Set dedicated channel for timed auto-spawns (default 15m)")
        .addChannelOption((o) => o.setName("channel").setDescription("Channel for automatic spawns (defaults to this channel)"))
        .addIntegerOption((o) => o.setName("interval_minutes").setDescription("Minutes between spawns (default 15)").setMinValue(1).setMaxValue(1440))
        .addBooleanOption((o) => o.setName("enabled").setDescription("Enable or disable timed auto-spawns")),
    )
    .addSubcommand((s) =>
      s.setName("drop").setDescription("Force a spawn in this channel")
        .addStringOption((o) => o.setName("kind").setDescription("Kind").addChoices(
          { name: "Standard", value: "STANDARD" }, { name: "Rare", value: "RARE" },
          { name: "Mystery", value: "MYSTERY" }, { name: "Event", value: "EVENT" }, { name: "Legend", value: "LEGEND" },
        )),
    )
    .addSubcommand((s) =>
      s.setName("event_toggle").setDescription("Toggle a seasonal event")
        .addStringOption((o) => o.setName("key").setDescription("Event key").setRequired(true))
        .addBooleanOption((o) => o.setName("enabled").setDescription("Enabled").setRequired(true)),
    )
    .addSubcommand((s) =>
      s.setName("pause").setDescription("Pause or resume a feature")
        .addStringOption((o) => o.setName("feature").setDescription("Feature").setRequired(true))
        .addBooleanOption((o) => o.setName("paused").setDescription("Paused").setRequired(true)),
    )
    .addSubcommand((s) => s.setName("logs").setDescription("View Football admin logs"))
    .toJSON();
}

/** Backwards-compatible alias exporting the core /football builder. */
export const buildFootballSlashCommand = buildFootballCoreCommand;
