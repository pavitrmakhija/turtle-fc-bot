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
    title: "🛡️ Moderation — Members (1/3)",
    description:
      "Run via **`/slash`**, **`-m <alias>`**, or **`@Turtle <alias>`**\n\n" +
      "`/kick` · `-m vanish` — Kick a member\n" +
      "`/ban` · `-m execute` — Permanent ban (`0–7d` wipe)\n" +
      "`/softban` · `-m scrub` — Quick ban + unban wipe\n" +
      "`/tempban` · `-m sentence` — Timed ban (`1h`, `1d`, `1w`)\n" +
      "`/unban` · `-m revive` — Unban by User ID\n" +
      "`/timeout` · `-m jail` — Mute member (`30s`–`28d`)\n" +
      "`/untimeout` · `-m bail` — Unmute member\n" +
      "`/nick` · `-m identity` — Set or reset nickname\n" +
      "`/role` · `-m entitle` — Add / remove / toggle role",
  },
  {
    title: "⚖️ Moderation — Warns & Logs (2/3)",
    description:
      "Run via **`/slash`**, **`-m <alias>`**, or **`@Turtle <alias>`**\n\n" +
      "`/warn` · `-m strike` — Warn & DM a member\n" +
      "`/warnings` · `-m crime` — View active strikes\n" +
      "`/delwarn` · `-m waive` — Remove one strike by `#id`\n" +
      "`/clearwarns` · `-m purify` — Clear all strikes\n" +
      "`/case` · `-m verdict` — Inspect a Case `#id`\n" +
      "`/modlogs` · `-m record` — View full case history\n" +
      "`/reason` · `-m revise` — Edit a case reason\n" +
      "`/modlog` · `-m archive` — Set audit log channel",
  },
  {
    title: "🧹 Moderation — Channels (3/3)",
    description:
      "Run via **`/slash`**, **`-m <alias>`**, or **`@Turtle <alias>`**\n\n" +
      "`/purge` · `-m shred` — Bulk delete `1–100` messages\n" +
      "`/slowmode` · `-m throttle` — Set cooldown (`0–21600s`)\n" +
      "`/lock` · `-m lockdown` — Mute `@everyone` in channel\n" +
      "`/unlock` · `-m reopen` — Restore `@everyone` chat",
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
      .setTitle(page.title)
      .setColor(0xef4444)
      .setDescription(page.description)
      .setFooter({ text: "Example: -m execute @user spam  or  @Turtle vanish @user" });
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
        "`/football start` · `/football club` · `/football profile` — Create & customize your club\n" +
          "`/football dex` · `/football collection` · `/football player` · `/football claim` — Collect & Football Dex\n" +
          "`/football squad view|formation|optimize|edit|tactics|save` — 11+5 Builder & Chemistry\n" +
          "`/football train` · `/football rankup` — Specialization, Rank Tokens & Breakthrough\n" +
          "`/football match cpu|challenge|friendly|ranked|status` · `/football circuit` — Live H2H & Chance Circuit\n" +
          "`/football store` · `/football pack` · `/football market` · `/football sell` · `/football buy` · `/football trade`\n" +
          "`/football rewards` · `/football events` · `/football tournament` · `/football leaderboard`",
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

