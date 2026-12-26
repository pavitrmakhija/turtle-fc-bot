import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  SlashCommandBuilder,
  StringSelectMenuBuilder,
  type ButtonInteraction,
  type StringSelectMenuInteraction,
} from "discord.js";
import type { SlashCommand } from "../../core/types.js";

interface TutorialPage {
  key: string;
  label: string;
  emoji: string;
  title: string;
  color: number;
  description: string;
  fields: Array<{ name: string; value: string; inline?: boolean }>;
}

const TUTORIAL_PAGES: TutorialPage[] = [
  {
    key: "moderation",
    label: "1. Moderation",
    emoji: "🛡️",
    title: "🛡️ Moderation Commands",
    color: 0xef4444,
    description:
      "Full Dyno-style server moderation with role-hierarchy protection & audit logging.",
    fields: [
      {
        name: "Member Actions",
        value:
          "• `/kick`, `/ban`, `/unban` — Kick, ban (0–7d cleanup), or unban by ID\n" +
          "• `/timeout`, `/untimeout` — Mute members (`10m`, `2h`, `1d`) or remove timeout\n" +
          "• `/nick` — Change or reset a member's server nickname",
      },
      {
        name: "Warnings, Channels & Logs",
        value:
          "• `/warn`, `/warnings`, `/clearwarns` — Track & clear member warnings\n" +
          "• `/purge`, `/slowmode`, `/lock`, `/unlock` — Clean messages & control channels\n" +
          "• `/modlog` — Set a channel for automatic audit case logs",
      },
    ],
  },
  {
    key: "overview",
    label: "2. Getting Started",
    emoji: "🐢",
    title: "New to Turtle FC Bot?",
    color: 0x22c55e,
    description:
      "Here is an interactive guide for you!\n\n" +
      "**Basic Commands:**\n" +
      "• `/daily` — Open your **Daily Pack** (24h reset) + Coins\n" +
      "• `/weekly` — Open your **Weekly Pack** (7d reset) + Coins & Manager\n" +
      "• **Ultimate XI** (`/draft`, `/team`, `/manager`) — Build your Ultimate XI + 1 Manager, with the Tactics Board, OVR, Team Name, and Tactics Mode!\n\n" +
      "*Use the menu below to jump into **Turtle Dex**, **Duel Mode**, **Turtle Tactics**, or **Pro Clubs**!*",
    fields: [
      {
        name: "Quick Modes Overview",
        value:
          "• **🛡️ Moderation** — Full server moderation & audit logs\n" +
          "• **🐢 Turtle Dex** — Catch spawns, packs, cards, upgrades & trading\n" +
          "• **🏟️ Stadium Duels (`1v1`–`5v5`)** — Live team draft, Simulation & Real-Duel\n" +
          "• **⚡ Turtle Tactics** — Turn-based EA FC 26 pitch battles\n" +
          "• **🏆 Pro Clubs** — Found a club & climb the League Table",
      },
    ],
  },
  {
    key: "customization",
    label: "3. Customization",
    emoji: "🎨",
    title: "🎨 Server Customization",
    color: 0xa78bfa,
    description: "Server managers can tune chat spawns to fit their community.",
    fields: [{ name: "Manage server settings", value: "• `/settings view` — See this server's spawn settings\n• `/settings spawns enabled:true` — Toggle player chat spawns\n• `/settings channel` — Restrict spawns to selected text channels or allow all channels\n\nThese settings require **Manage Server** permission." }],
  },
  {
    key: "minigames",
    label: "4. Mini-Games",
    emoji: "🎮",
    title: "🎮 Quick Mini-Games",
    color: 0xf472b6,
    description: "Take a short break between matches and earn a few Turtle Coins.",
    fields: [{ name: "Play", value: "• `/minigame trivia` — First correct answer in chat wins 40 Coins\n• `/minigame higher-lower guess:<higher|lower>` — Guess the next rating for 20 Coins\n• `/minigame rps pick:<rock|paper|scissors>` — Beat the bot for 25 Coins" }],
  },
  {
    key: "turtledex",
    label: "5. Turtle Dex (Cards, Packs & Trading)",
    emoji: "🎒",
    title: "🐢 Turtle Dex Mode",
    color: 0x38bdf8,
    description:
      "Collect all **427 footballers & 30 managers** with RenderZ card art, upgrade cards, and trade with friends.",
    fields: [
      {
        name: "Catching, Packs & Economy",
        value:
          "• **Chat Spawns** — Guess spawned footballers via GIF hints to claim\n" +
          "• `/daily` & `/weekly` — Free pack drops + Coins\n" +
          "• `/shop`, `/buy`, `/balance`, `/quicksell` & `/tasks` — Buy packs & earn Coins",
      },
      {
        name: "Dex, Trading & `/cards`",
        value:
          "• `/inventory`, `/player <name>`, `/completion`, `/trade @user`\n" +
          "• `/cards compare`, `/cards rankings`, `/cards upgrade`, `/cards transfer`, `/cards info`, `/cards last`, `/cards favorite`, `/cards drop`, `/cards duplicate`, `/cards collection`, `/cards count`, `/cards give`, `/cards cooldowns`",
      },
    ],
  },
  {
    key: "duel_mode",
    label: "6. Stadium Duel Mode (1v1–5v5)",
    emoji: "🏟️",
    title: "Jump Into The Stadium — Duel Mode",
    color: 0xf97316,
    description:
      "Duel Mode offers **1v1, 2v2, 3v3, 4v4, and 5v5** team battles in two ways:\n\n" +
      "• **`/duel draft`** — Minute-by-minute **Simulation** after live 10s green-tick drafting (`-j` or **Join**).\n" +
      "• **`/duel real-duel`** — **Manual Rock-Paper-Scissors Key Moments**! Attack (`Dribble`, `Pass Run`, `Skill Move`, `Pace Abuse`, plus Midfield & Defender moves) vs Defense counters, plus **Visual Penalty & Free Kick Corner Grids** picked secretly right in chat (`Only you can see this`)!",
    fields: [
      {
        name: "🪙 Win Rewards by Mode",
        value:
          "• **1v1:** `50 Coins`\n" +
          "• **2v2:** `75 Coins` each\n" +
          "• **3v3:** `100 Coins` each\n" +
          "• **4v4:** `125 Coins` each\n" +
          "• **5v5:** `150 Coins` each",
        inline: true,
      },
      {
        name: "Ultimate XI 1v1",
        value: "Want to use your own saved squad instead? Run `/duel squad @opponent`!",
        inline: true,
      },
    ],
  },
  {
    key: "tactics",
    label: "7. Turtle Tactics Mode",
    emoji: "⚡",
    title: "Turtle Tactics — EA FC 26 Simulation",
    color: 0x1abc9c,
    description: "Live turn-based pitch battles with **Finesse**, **Chip**, **Power**, **Trivela**, and **Low Driven** shots + real football GIFs.",
    fields: [
      {
        name: "Commands",
        value:
          "• `/tactics play [@opponent]` — Challenge a friend or play solo vs **Shell AI FC**\n" +
          "• `/tactics club <name>` — Set your custom club name\n" +
          "• `/tactics profile` & `/tactics leaderboard` — ELO rating & badges",
      },
    ],
  },
  {
    key: "proclubs",
    label: "8. Pro Clubs & League Table",
    emoji: "🏆",
    title: "Pro Clubs & Server League Table",
    color: 0xf1c40f,
    description: "Create a club with friends, upgrade your Virtual Pro, and climb from Division 10 to Elite Division!",
    fields: [
      {
        name: "Commands",
        value:
          "• `/proclub create`, `/proclub join`, `/proclub pro <pos> <playstyle>`\n" +
          "• `/proclub match [opponent_tag]` — Play 90-min league matches\n" +
          "• `/proclub table` — View live Standings & Golden Boot leaders",
      },
    ],
  },
];

function renderTutorialView(userId: string, pageIndex: number) {
  const safeIndex = Math.max(0, Math.min(TUTORIAL_PAGES.length - 1, pageIndex));
  const page = TUTORIAL_PAGES[safeIndex]!;

  const embed = new EmbedBuilder()
    .setTitle(page.title)
    .setColor(page.color)
    .setDescription(page.description)
    .addFields(...page.fields)
    .setFooter({ text: `Page ${safeIndex + 1} / ${TUTORIAL_PAGES.length} • Use the menu below` });

  const selectRow = new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
    new StringSelectMenuBuilder()
      .setCustomId(`core:tutorial:select:${userId}`)
      .setPlaceholder("Jump to a section...")
      .addOptions(
        TUTORIAL_PAGES.map((p, idx) => ({
          label: p.label,
          value: String(idx),
          emoji: p.emoji,
          default: idx === safeIndex,
        })),
      ),
  );

  const buttonRow = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId(`core:tutorial:page:${userId}:${safeIndex - 1}`)
      .setLabel("◀ Prev")
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(safeIndex === 0),
    new ButtonBuilder()
      .setCustomId(`core:tutorial:page:${userId}:${safeIndex + 1}`)
      .setLabel("Next ▶")
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(safeIndex === TUTORIAL_PAGES.length - 1),
  );

  return { embed, components: [selectRow, buttonRow] };
}

export const tutorialCommand: SlashCommand = {
  name: "tutorial",
  description: "New to Turtle FC Bot? Open an interactive guide for all modes",
  moduleId: "core",
  toJSON() {
    return new SlashCommandBuilder()
      .setName(this.name)
      .setDescription(this.description)
      .toJSON();
  },
  async execute(interaction) {
    const view = renderTutorialView(interaction.user.id, 0);
    await interaction.reply({ embeds: [view.embed], components: view.components });
  },
};

export async function handleTutorialButton(interaction: ButtonInteraction): Promise<boolean> {
  if (!interaction.customId.startsWith("core:tutorial:page:")) return false;
  const [, , , ownerId, pageStr] = interaction.customId.split(":");
  if (ownerId !== interaction.user.id) {
    await interaction.reply({ content: "Run `/tutorial` to open your own guide menu!", ephemeral: true });
    return true;
  }
  const index = Number.parseInt(pageStr ?? "0", 10) || 0;
  const view = renderTutorialView(ownerId, index);
  await interaction.update({ embeds: [view.embed], components: view.components });
  return true;
}

export async function handleTutorialSelect(
  interaction: StringSelectMenuInteraction,
): Promise<boolean> {
  if (!interaction.customId.startsWith("core:tutorial:select:")) return false;
  const [, , , ownerId] = interaction.customId.split(":");
  if (ownerId !== interaction.user.id) {
    await interaction.reply({ content: "Run `/tutorial` to open your own guide menu!", ephemeral: true });
    return true;
  }
  const index = Number.parseInt(interaction.values[0] ?? "0", 10) || 0;
  const view = renderTutorialView(ownerId, index);
  await interaction.update({ embeds: [view.embed], components: view.components });
  return true;
}
