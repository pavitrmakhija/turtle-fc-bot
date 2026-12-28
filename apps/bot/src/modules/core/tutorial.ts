import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  SlashCommandBuilder,
  type ButtonInteraction,
} from "discord.js";
import type { SlashCommand } from "../../core/types.js";

type SectionKey = "overview" | "music" | "ftbl" | "others";

const ECON_PAGES = [
  {
    title: "🪙 Economy (TUC) — Wallet & Social (1/2)",
    description:
      "Turtle FC's UwU Currency (**TUC**) · Prefix: **`tuc`** or **`t `**\n\n" +
      "`/balance [@user]` · `t bal` — Balance, streak, cookies & luck\n" +
      "`/daily` · `t daily` — Daily **TUC** (`250` + streak bonus)\n" +
      "`/give @user <amt>` · `t give` — Transfer **TUC** (`10k`, `half`, `all`)\n" +
      "`/cookie @user` · `t cookie` — Cookie (`+50` you / `+100` them)\n" +
      "`/pray` / `/curse` · `t pray` — `+1` / `-1` Lucky Points (`5m`)\n" +
      "`/checklist` · `t cl` · `t lb` — Quests & Top 10 rankings",
  },
  {
    title: "🎲 Economy (TUC) — Betting & Games (2/2)",
    description:
      "Prefix: **`tuc`** or **`t `** · Cap `250k TUC` (`all`, `half`, `10k`)\n\n" +
      "`/coinflip` · `t cf 500 h` — 50/50 spinning coinflip (**2x**)\n" +
      "`/bj` · `t bj 1k` — Blackjack vs Dealer (Natural **2.5x**)\n" +
      "`/slots` · `t slots 500` — 3-reel spinning slots (**10x**)\n" +
      "`/highlow` · `t hl 500` — Higher/Lower (`1.8x`) or Same (**5x**)\n" +
      "`/mines` · `t mines 500 4` — 4x4 gem board with Cash Out\n" +
      "`/lottery` · `t lottery 100` — Daily UTC jackpot at `00:00`",
  },
];

const MOD_PAGES = [
  {
    description:
      "## 🛡️ Moderation · Members\n" +
      "> **Category 01** • Page 1/3\n\n" +
      "Manage your server members with powerful moderation tools.\n\n" +
      "### ⌨️ Command Prefixes\n" +
      "`/command` • `-m <alias>` • `@Turtle <alias>`\n\n" +
      "### 🔨 Member Actions\n" +
      "> `/kick` · `-m vanish`\n" +
      "> Kick a member from the server.\n\n" +
      "> `/ban` · `-m execute`\n" +
      "> Permanently ban a member. Optional message deletion of 0–7 days.\n\n" +
      "> `/softban` · `-m scrub`\n" +
      "> Ban and immediately unban a member to clear their messages.\n\n" +
      "> `/tempban` · `-m sentence`\n" +
      "> Temporarily ban a member. Supports `1h`, `1d`, `1w`.\n\n" +
      "> `/unban` · `-m revive`\n" +
      "> Unban a user using their User ID.\n\n" +
      "### ⏳ Timeouts\n" +
      "> `/timeout` · `-m jail`\n" +
      "> Timeout a member for 30 seconds to 28 days.\n\n" +
      "> `/untimeout` · `-m bail`\n" +
      "> Remove a member's active timeout.\n\n" +
      "### 🎭 Member Management\n" +
      "> `/nick` · `-m identity`\n" +
      "> Set or reset a member's nickname.\n\n" +
      "> `/role` · `-m entitle`\n" +
      "> Add, remove, or toggle a member's role.\n\n" +
      "### 💡 Usage Examples\n" +
      "`-m execute @user spam`\n" +
      "`@Turtle vanish @user`\n\n" +
      "-# Turtle • Moderation System",
  },
  {
    description:
      "## ⚖️ Moderation · Warns & Logs\n" +
      "> **Category 02** • Page 2/3\n\n" +
      "Track strikes, inspect moderation cases, and manage audit logs.\n\n" +
      "### ⌨️ Command Prefixes\n" +
      "`/command` • `-m <alias>` • `@Turtle <alias>`\n\n" +
      "### ⚠️ Warnings\n" +
      "> `/warn` · `-m strike`\n" +
      "> Warn a member and send a DM notice.\n\n" +
      "> `/warnings` · `-m crime`\n" +
      "> View all active strikes for a member.\n\n" +
      "> `/delwarn` · `-m waive`\n" +
      "> Remove a single warning by `#id`.\n\n" +
      "> `/clearwarns` · `-m purify`\n" +
      "> Clear every active warning for a member.\n\n" +
      "### 📋 Case Files & Audit Log\n" +
      "> `/case` · `-m verdict`\n" +
      "> Inspect full details of a moderation Case `#id`.\n\n" +
      "> `/modlogs` · `-m record`\n" +
      "> View a member's full moderation history.\n\n" +
      "> `/reason` · `-m revise`\n" +
      "> Update the reason on an existing Case `#id`.\n\n" +
      "> `/modlog` · `-m archive`\n" +
      "> Set the server audit log channel.\n\n" +
      "### 💡 Usage Examples\n" +
      "`-m strike @user flooding chat`\n" +
      "`@Turtle verdict 42`\n\n" +
      "-# Turtle • Moderation System",
  },
  {
    description:
      "## 🧹 Moderation · Channels\n" +
      "> **Category 03** • Page 3/3\n\n" +
      "Control chat speed, clean spam, and lock down channels instantly.\n\n" +
      "### ⌨️ Command Prefixes\n" +
      "`/command` • `-m <alias>` • `@Turtle <alias>`\n\n" +
      "### 🛠️ Channel Controls\n" +
      "> `/purge` · `-m shred`\n" +
      "> Bulk delete 1–100 recent messages.\n\n" +
      "> `/slowmode` · `-m throttle`\n" +
      "> Set channel message cooldown (0–21600 seconds).\n\n" +
      "> `/lock` · `-m lockdown`\n" +
      "> Mute `@everyone` from sending messages in this channel.\n\n" +
      "> `/unlock` · `-m reopen`\n" +
      "> Restore `@everyone` messaging permissions.\n\n" +
      "### 💡 Usage Examples\n" +
      "`-m shred 50`\n" +
      "`@Turtle lockdown raid cleanup`\n\n" +
      "-# Turtle • Moderation System",
  },
];

function buildSectionRows(ownerId: string, active: SectionKey | "mod" | "econ", subPage?: number) {
  const row1 = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId(`core:tfctut:top:${ownerId}:mod`)
      .setLabel("Moderation")
      .setEmoji("🛡️")
      .setStyle(active === "mod" ? ButtonStyle.Success : ButtonStyle.Primary),
    new ButtonBuilder()
      .setCustomId(`core:tfctut:sec:${ownerId}:music`)
      .setLabel("Music")
      .setEmoji("🎵")
      .setStyle(active === "music" ? ButtonStyle.Success : ButtonStyle.Primary),
    new ButtonBuilder()
      .setCustomId(`core:tfctut:top:${ownerId}:econ`)
      .setLabel("Economy")
      .setEmoji("🪙")
      .setStyle(active === "econ" ? ButtonStyle.Success : ButtonStyle.Primary),
    new ButtonBuilder()
      .setCustomId(`core:tfctut:sec:${ownerId}:ftbl`)
      .setLabel("FTBL")
      .setEmoji("⚽")
      .setStyle(active === "ftbl" ? ButtonStyle.Success : ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId(`core:tfctut:sec:${ownerId}:others`)
      .setLabel("Others")
      .setEmoji("🎮")
      .setStyle(active === "others" ? ButtonStyle.Success : ButtonStyle.Secondary),
  );

  if (active === "mod") {
    const pageIdx = subPage ?? 0;
    const row2 = new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder().setCustomId(`core:tfctut:sec:${ownerId}:overview`).setLabel("◀ Home").setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId(`core:tfctut:mod:${ownerId}:0`).setLabel("Members (9)").setStyle(pageIdx === 0 ? ButtonStyle.Success : ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId(`core:tfctut:mod:${ownerId}:1`).setLabel("Warns & Logs (8)").setStyle(pageIdx === 1 ? ButtonStyle.Success : ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId(`core:tfctut:mod:${ownerId}:2`).setLabel("Channels (4)").setStyle(pageIdx === 2 ? ButtonStyle.Success : ButtonStyle.Secondary),
    );
    return [row1, row2];
  }

  if (active === "econ") {
    const pageIdx = subPage ?? 0;
    const row2 = new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder().setCustomId(`core:tfctut:sec:${ownerId}:overview`).setLabel("◀ Home").setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId(`core:tfctut:econ:${ownerId}:0`).setLabel("Wallet & Social (8)").setStyle(pageIdx === 0 ? ButtonStyle.Success : ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId(`core:tfctut:econ:${ownerId}:1`).setLabel("Betting (6)").setStyle(pageIdx === 1 ? ButtonStyle.Success : ButtonStyle.Secondary),
    );
    return [row1, row2];
  }

  if (active !== "overview") {
    const backRow = new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder().setCustomId(`core:tfctut:sec:${ownerId}:overview`).setLabel("◀ Back").setStyle(ButtonStyle.Secondary),
    );
    return [row1, backRow];
  }

  return [row1];
}

export function renderTfcTutorialView(ownerId: string, viewKey: SectionKey | "mod" | "econ", subPage = 0) {
  if (viewKey === "mod") {
    const safePage = Math.max(0, Math.min(MOD_PAGES.length - 1, subPage));
    const page = MOD_PAGES[safePage]!;
    const embed = new EmbedBuilder()
      .setColor(0xef4444)
      .setDescription(page.description);
    return { embed, components: buildSectionRows(ownerId, "mod", safePage) };
  }

  if (viewKey === "econ") {
    const safePage = Math.max(0, Math.min(ECON_PAGES.length - 1, subPage));
    const page = ECON_PAGES[safePage]!;
    const embed = new EmbedBuilder()
      .setTitle(page.title)
      .setColor(0xfacc15)
      .setDescription(page.description)
      .setFooter({ text: "Turtle FC's UwU Currency (TUC) • Max bet 250,000 TUC" });
    return { embed, components: buildSectionRows(ownerId, "econ", safePage) };
  }

  const embeds: Record<SectionKey, EmbedBuilder> = {
    overview: new EmbedBuilder()
      .setTitle("🐢 Turtle FC (TFC) — Bot Guide")
      .setColor(0x22c55e)
      .setDescription(
        "Pick a section below to jump straight into commands:\n\n" +
          "🛡️ **Moderation** *(Live)* — 21 commands + `-m` / `@Bot` aliases\n" +
          "🎵 **Music** *(Live by Shiro)* — Voice playback & lookups\n" +
          "🪙 **Economy (TUC)** *(Live)* — OwO-style wallet, quests & 6 games\n" +
          "⚽ **FTBL** *(Live)* — Football Club Universe: cards, Dex, 11+5 squads, live H2H, Chance Circuit & market\n" +
          "🎮 **Others** *(Live)* — 24 Fizbo server & quick mini-games (`Mafia`, `GeoGuessr`, `Fast Click`)",
      )
      .setFooter({ text: "Tap a button below • Moderation supports /cmd, -m alias, & @Turtle alias" }),
    music: new EmbedBuilder()
      .setTitle("🎵 Music (Jockie-Style • `t!` Prefix)")
      .setColor(0x38bdf8)
      .setDescription(
        "`t!play <song/url>` · `t!search <song>` — Stream in VC\n" +
          "`t!queue` · `t!np` · `t!skip` · `t!skipto <#>` — Queue controls\n" +
          "`t!pause` · `t!resume` · `t!volume <0-200>` — Player controls\n" +
          "`t!loop [track|queue|off]` · `t!shuffle` · `t!24/7` — Modes\n" +
          "`t!bassboost` · `t!8d` · `t!nightcore` · `t!karaoke` · `t!speed`\n" +
          "`t!lyrics [song]` · `t!searchlyrics <text>` · `t!leave`",
      ),
    ftbl: new EmbedBuilder()
      .setTitle("⚽ FTBL — Football Club Universe (Live!)")
      .setColor(0x22c55e)
      .setDescription(
        "`/football` — `start`, `club`, `profile`, `dex`, `collection`, `player`, `claim`, `train`, `rankup`, `circuit`, `rewards`, `events`, `leaderboard`\n" +
          "`/fsquad` — `view`, `formation`, `optimize`, `edit`, `tactics`, `save`\n" +
          "`/fmatch` — `cpu`, `challenge`, `friendly`, `ranked`, `status`, `tournament`\n" +
          "`/fshop` — `store`, `pack`, `market`, `sell`, `buy`, `trade`\n" +
          "`/fadmin` — `spawn_config`, `drop`, `event_toggle`, `pause`, `logs`",
      ),
    others: new EmbedBuilder()
      .setTitle("🎮 Others — Fizbo Mini-Games (24 Games Live!)")
      .setColor(0xa855f7)
      .setDescription(
        "`/games` or `-games` — Browse all 13 Server Games + 11 Quick Mini-Games\n" +
          "`/play <game>` · `-play <game>` · `f!<game>` — Start any game\n" +
          "`/vote` · `/event start` · `/stopgame` (`-stop`) — Server polls & events\n\n" +
          "**Server Games:** `Mafia`, `Guess The Country` *(GeoGuessr)*, `Guess The Draw`, `Guess The Word`, `Roulette`, `XO`, `Hot XO`, `Chairs`, `RPS`, `Dice`, `Death Wheel`, `Hide & Seek`, `Replica`\n" +
          "**Mini-Games:** `Fast Click`, `Find Emoji`, `Fast Type`, `Guess Flag`, `Guess Color`, `Text Split`, `Merge Text`, `Text Reverse`, `Find Letter`, `Correct Letter`, `Sort Numbers`",
      ),
  };

  return { embed: embeds[viewKey], components: buildSectionRows(ownerId, viewKey) };
}

export const tfcCommand: SlashCommand = {
  name: "tfc",
  description: "Open the Turtle FC multi-mode bot guide (/tfc tutorial)",
  moduleId: "core",
  toJSON() {
    return new SlashCommandBuilder()
      .setName(this.name)
      .setDescription(this.description)
      .addSubcommand((sub) =>
        sub.setName("tutorial").setDescription("Browse Moderation, Music, Economy, FTBL, and Others"),
      )
      .toJSON();
  },
  async execute(interaction) {
    const view = renderTfcTutorialView(interaction.user.id, "overview");
    await interaction.reply({ embeds: [view.embed], components: view.components });
  },
};

export async function handleTfcTutorialButton(interaction: ButtonInteraction): Promise<boolean> {
  if (!interaction.customId.startsWith("core:tfctut:")) return false;
  const [, , kind, ownerId, arg] = interaction.customId.split(":");
  if (ownerId !== interaction.user.id) {
    await interaction.reply({ content: "Run `/tfc tutorial` to open your own guide!", ephemeral: true });
    return true;
  }

  if (kind === "top" && (arg === "mod" || arg === "econ")) {
    const view = renderTfcTutorialView(ownerId, arg, 0);
    await interaction.update({ embeds: [view.embed], components: view.components });
    return true;
  }

  if (kind === "mod" || kind === "econ") {
    const page = Number.parseInt(arg ?? "0", 10) || 0;
    const view = renderTfcTutorialView(ownerId, kind, page);
    await interaction.update({ embeds: [view.embed], components: view.components });
    return true;
  }

  const sec = (arg as SectionKey) ?? "overview";
  const view = renderTfcTutorialView(ownerId, sec);
  await interaction.update({ embeds: [view.embed], components: view.components });
  return true;
}

