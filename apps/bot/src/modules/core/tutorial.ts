import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  SlashCommandBuilder,
  type ButtonInteraction,
} from "discord.js";
import type { SlashCommand } from "../../core/types.js";

const TFC_EMOJIS = {
  turtle: { id: "1587259138491027689", name: "tfc_turtle", animated: true },
  mod: { id: "1587259146472915127", name: "tfc_mod", animated: true },
  music: { id: "1587259155616501832", name: "tfc_music", animated: true },
  econ: { id: "1586319478122221661", name: "tuc_coin", animated: true },
  football: { id: "1587259168962646118", name: "tfc_football", animated: true },
  others: { id: "1587259177410101270", name: "tfc_games", animated: true },
} as const;

const emTag = (e: { id: string; name: string; animated: boolean }) => `<a:${e.name}:${e.id}>`;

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
      .setEmoji(TFC_EMOJIS.mod)
      .setStyle(active === "mod" ? ButtonStyle.Success : ButtonStyle.Primary),
    new ButtonBuilder()
      .setCustomId(`core:tfctut:sec:${ownerId}:music`)
      .setLabel("Music")
      .setEmoji(TFC_EMOJIS.music)
      .setStyle(active === "music" ? ButtonStyle.Success : ButtonStyle.Primary),
    new ButtonBuilder()
      .setCustomId(`core:tfctut:top:${ownerId}:econ`)
      .setLabel("Economy")
      .setEmoji(TFC_EMOJIS.econ)
      .setStyle(active === "econ" ? ButtonStyle.Success : ButtonStyle.Primary),
    new ButtonBuilder()
      .setCustomId(`core:tfctut:sec:${ownerId}:ftbl`)
      .setLabel("Football")
      .setEmoji(TFC_EMOJIS.football)
      .setStyle(active === "ftbl" ? ButtonStyle.Success : ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId(`core:tfctut:sec:${ownerId}:others`)
      .setLabel("Mini-Games")
      .setEmoji(TFC_EMOJIS.others)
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
      .setColor(0x22c55e)
      .setDescription(
        `# ${emTag(TFC_EMOJIS.turtle)} Turtle FC | Bot Guide\n` +
          "> **TFC • Command Directory**\n\n" +
          `### ${emTag(TFC_EMOJIS.mod)} Moderation\n` +
          "Moderate your server\n" +
          "> 21 commands · Slash commands & aliases\n\n" +
          `### ${emTag(TFC_EMOJIS.music)} Music\n` +
          "Play, Queue & Listen Songs together with members in VC\n\n" +
          `### ${emTag(TFC_EMOJIS.econ)} Economy\n` +
          "TUC wallet, quests and economy games.\n" +
          "> 6 games available\n\n" +
          `### ${emTag(TFC_EMOJIS.football)} Football\n` +
          "Football Universe\n" +
          "> Player cards · Football Dex · 11+5 squads\n" +
          "> Live H2H · Chance Circuit · Player Market\n\n" +
          `### ${emTag(TFC_EMOJIS.others)} Mini-Games\n` +
          "Quick Mini Games to enjoy with your friends\n" +
          "> 24 games like - Mafia · GeoGuessr · GuesstheCountry · Hide&Seek",
      )
      .setFooter({ text: "Tap a button below to find commands related to their particular categories" }),
    music: new EmbedBuilder()
      .setColor(0x38bdf8)
      .setDescription(
        `## ${emTag(TFC_EMOJIS.music)} | MUSIC\n` +
          "> **Jockie-Style Music System** • Prefix · `t!` | VC Playback\n\n" +
          "**01 · Playback** — `t!play <song/url>` · `t!search <song>` · `t!np` · `t!leave`\n" +
          "**02 · Queue** — `t!queue` · `t!skip` · `t!skipto <#>` · `t!shuffle`\n" +
          "**03 · Controls** — `t!pause` · `t!resume` · `t!volume <0-200>` · `t!speed`\n" +
          "**04 · Modes** — `t!loop [track|queue|off]` · `t!24/7`\n" +
          "**05 · Effects** — `t!bassboost` · `t!8d` · `t!nightcore` · `t!karaoke`\n" +
          "**06 · Lyrics** — `t!lyrics [song]` · `t!searchlyrics <text>`\n" +
          "━━━━━━━━━━━━━━━━━━━━━━━━\n" +
          "-# TURTLE FC • Music System",
      ),
    ftbl: new EmbedBuilder()
      .setColor(0x22c55e)
      .setDescription(
        `## ${emTag(TFC_EMOJIS.football)} Football Universe\n\n` +
          "`/fc` — `start`, `club`, `profile`, `dex`, `collection`, `info`, `catch`, `train`, `rankup`, `circuit`, `rewards`, `events`, `leaderboard`\n" +
          "`/fcsquad` — `view`, `formation`, `optimize`, `edit`, `tactics`, `save`, `roles`\n" +
          "`/fcmatch` — `cpu`, `challenge`, `friendly`, `ranked`, `status`, `tournament`\n" +
          "`/fcshop` — `store`, `pack`, `market`, `sell`, `buy`, `trade`\n" +
          "`/fcadmin` — `spawn_config`, `autospawn`, `drop`, `event_toggle`, `pause`, `logs`",
      ),
    others: new EmbedBuilder()
      .setColor(0xa855f7)
      .setDescription(
        `## ${emTag(TFC_EMOJIS.others)} Mini-Games (24 Games Live!)\n\n` +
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
        sub.setName("tutorial").setDescription("Browse Moderation, Music, Economy, Football, and Mini-Games"),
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

