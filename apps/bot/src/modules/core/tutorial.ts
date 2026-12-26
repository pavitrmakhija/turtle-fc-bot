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
    title: "🪙 Economy (TUC) — Wallet, Daily & Social (1/2)",
    description: "Turtle FC's UwU Currency (**TUC**) — OwO-style wallet, daily streaks, gifts & quests.",
    fields: [
      { name: "/cash [@user]", value: "Inspect your **TUC** balance, daily streak, cookies received & luck points." },
      { name: "/daily", value: "Claim daily **TUC** (`250` base + `+50`/streak day up to `+1,000` bonus!)." },
      { name: "/give @user <amount>", value: "Send **TUC** (`500`, `10k`, `half`, `all`) safely to another user." },
      { name: "/cookie @user", value: "Share a daily cookie (`+50 TUC` you, `+100 TUC` them + cookie tally)." },
      { name: "/pray [@user]  •  /curse @user", value: "Bless (+1 Luck, `+15 TUC`) or playfully curse (-1 Luck) someone every 5m." },
      { name: "/checklist  •  /lb [category]", value: "Track daily OwO-style quests for bonus TUC & browse Top 10 leaderboards." },
    ],
  },
  {
    title: "🪙 Economy (TUC) — OwO Betting Games (2/2)",
    description: "Risk your **TUC** up to `250,000 TUC` per bet! Supports `all`, `half`, `10k`.",
    fields: [
      { name: "/coinflip <amount> [heads|tails]", value: "50/50 double-or-nothing coin flip (**2x** payout + Flip Again button)." },
      { name: "/bj <amount>", value: "Full interactive **Blackjack** (Hit, Stand, Double Down, Natural **2.5x**)." },
      { name: "/slots <amount>", value: "Spin 3 weighted OwO reels — match `🐢 🐢 🐢` for the **10x Jackpot**!" },
      { name: "/highlow <amount>", value: "Guess if the hidden number (`1–100`) is Higher (`1.8x`), Lower (`1.8x`), or Same (**5x**)." },
      { name: "/mines <amount> [bombs]", value: "Interactive 4x4 grid with `3–10` bombs — tap 💎 tiles & Cash Out anytime!" },
      { name: "/lottery [amount]", value: "Enter the daily UTC jackpot pool — winner takes 100% of the pot via DM." },
    ],
  },
];

const MOD_PAGES = [
  {
    title: "🛡️ Moderation — Member Actions (1/3)",
    description: "Manage troublemakers, mutes, bans, nicknames & roles (requires matching Discord permissions).",
    fields: [
      { name: "/kick @user [reason]", value: "Removes a member from the server and logs a case + DM notice." },
      { name: "/ban @user [reason] [delete_days]", value: "Permanently bans a user and optionally wipes 0–7 days of messages." },
      { name: "/softban @user [delete_days] [reason]", value: "Bans and immediately unbans to wipe recent spam without keeping them banned." },
      { name: "/tempban @user <duration> [reason]", value: "Temporarily bans a user (`30m`, `2h`, `1d`, `1w`) and auto-unbans when expired." },
      { name: "/unban <user_id> [reason]", value: "Unbans a user from the server using their Discord User ID." },
      { name: "/timeout @user <duration> [reason]  •  /untimeout @user", value: "Mutes a member for `30s`–`28d` using Discord timeout, or removes an active mute." },
      { name: "/nick @user [nickname]  •  /role <add|remove|toggle> @user @role", value: "Updates/resets nicknames or safely assigns/removes roles with hierarchy checks." },
    ],
  },
  {
    title: "🛡️ Moderation — Warnings & Cases (2/3)",
    description: "Track strikes, inspect user history, and configure automatic audit logs.",
    fields: [
      { name: "/warn @user <reason>", value: "Issues an official warning, saves it to the database, logs a case, and DMs the user." },
      { name: "/warnings @user", value: "Lists all active warnings for a member along with each Warning ID (`#id`)." },
      { name: "/delwarn <warning_id>  •  /clearwarns @user", value: "Deletes a single warning by `#id` or clears all active warnings for a user." },
      { name: "/case <case_id>  •  /modlogs @user", value: "Looks up details for a specific Case ID or shows a member's full moderation history." },
      { name: "/reason <case_id> <new_reason>", value: "Updates the reason text on an already-logged moderation case." },
      { name: "/modlog [#channel]", value: "Sets (or clears) the channel where every moderation action is posted automatically." },
    ],
  },
  {
    title: "🛡️ Moderation — Channel Controls (3/3)",
    description: "Clean up spam and control chat access cleanly during raids or announcements.",
    fields: [
      { name: "/purge <amount> [@user]", value: "Bulk-deletes 1–100 recent messages (<14 days old), optionally filtered to one user." },
      { name: "/slowmode <seconds> [#channel]", value: "Sets slowmode cooldown (`0` to `21600` seconds) in the target channel." },
      { name: "/lock [#channel] [reason]", value: "Prevents `@everyone` from sending messages in the channel." },
      { name: "/unlock [#channel]", value: "Restores `@everyone` message permissions in the channel." },
    ],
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
      new ButtonBuilder()
        .setCustomId(`core:tfctut:sec:${ownerId}:overview`)
        .setLabel("◀ Overview")
        .setStyle(ButtonStyle.Secondary),
      new ButtonBuilder()
        .setCustomId(`core:tfctut:mod:${ownerId}:0`)
        .setLabel("Members (9)")
        .setStyle(pageIdx === 0 ? ButtonStyle.Success : ButtonStyle.Secondary),
      new ButtonBuilder()
        .setCustomId(`core:tfctut:mod:${ownerId}:1`)
        .setLabel("Warns & Logs (8)")
        .setStyle(pageIdx === 1 ? ButtonStyle.Success : ButtonStyle.Secondary),
      new ButtonBuilder()
        .setCustomId(`core:tfctut:mod:${ownerId}:2`)
        .setLabel("Channels (4)")
        .setStyle(pageIdx === 2 ? ButtonStyle.Success : ButtonStyle.Secondary),
    );
    return [row1, row2];
  }

  if (active === "econ") {
    const pageIdx = subPage ?? 0;
    const row2 = new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder()
        .setCustomId(`core:tfctut:sec:${ownerId}:overview`)
        .setLabel("◀ Overview")
        .setStyle(ButtonStyle.Secondary),
      new ButtonBuilder()
        .setCustomId(`core:tfctut:econ:${ownerId}:0`)
        .setLabel("Wallet & Social (8)")
        .setStyle(pageIdx === 0 ? ButtonStyle.Success : ButtonStyle.Secondary),
      new ButtonBuilder()
        .setCustomId(`core:tfctut:econ:${ownerId}:1`)
        .setLabel("Betting & Games (6)")
        .setStyle(pageIdx === 1 ? ButtonStyle.Success : ButtonStyle.Secondary),
    );
    return [row1, row2];
  }

  if (active !== "overview") {
    const backRow = new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder()
        .setCustomId(`core:tfctut:sec:${ownerId}:overview`)
        .setLabel("◀ Back to Overview")
        .setStyle(ButtonStyle.Secondary),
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
      .addFields(...page.fields)
      .setFooter({ text: "Switch Moderation tabs or jump to another section below" });
    return { embed, components: buildSectionRows(ownerId, "mod", safePage) };
  }

  if (viewKey === "econ") {
    const safePage = Math.max(0, Math.min(ECON_PAGES.length - 1, subPage));
    const page = ECON_PAGES[safePage]!;
    const embed = new EmbedBuilder()
      .setTitle(page.title)
      .setColor(0xfacc15)
      .setDescription(page.description)
      .addFields(...page.fields)
      .setFooter({ text: "Turtle FC's UwU Currency (TUC) • Max bet 250,000 TUC" });
    return { embed, components: buildSectionRows(ownerId, "econ", safePage) };
  }

  const embeds: Record<SectionKey, EmbedBuilder> = {
    overview: new EmbedBuilder()
      .setTitle("🐢 Turtle FC (TFC) — Bot Guide")
      .setColor(0x22c55e)
      .setDescription(
        "Welcome to **The Turtle**! Click any section button below to explore its commands:\n\n" +
          "• **🛡️ Moderation** *(Live)* — Complete Dyno-inspired server moderation, warnings, tempbans, roles, locks & audit logs.\n" +
          "• **🎵 Music** *(Live by Shiro)* — Voice channel audio playback (`/music play`, `/music stop`).\n" +
          "• **🪙 Economy (TUC)** *(Live)* — OwO-style **TUC** currency, daily streaks, cookies, quests, coinflip, blackjack, slots, highlow, mines & lottery!\n" +
          "• **⚽ FTBL** *(Coming Soon)* — Complete football section: player cards, packs, squads, duels & league play.\n" +
          "• **🎮 Others** *(Coming Soon)* — Mini-games, community fun & utilities.",
      )
      .setFooter({ text: "Click 🛡️ Moderation, 🎵 Music, or 🪙 Economy below to view commands" }),
    music: new EmbedBuilder()
      .setTitle("🎵 Music Section (By Shiro)")
      .setColor(0x38bdf8)
      .setDescription("Built by **Shiro** — stream audio files directly inside your Discord voice channel:")
      .addFields(
        { name: "/music play <file>", value: "Join your voice channel and play an uploaded MP3, WAV, OGG, FLAC, or M4A attachment." },
        { name: "/music stop", value: "Stop playback and disconnect the bot from the voice channel." },
      ),
    ftbl: new EmbedBuilder()
      .setTitle("⚽ FTBL Section")
      .setColor(0x22c55e)
      .setDescription("A completely football-based section featuring card collecting, packs, Ultimate XI squads, live duels, and league tables — coming when enabled."),
    others: new EmbedBuilder()
      .setTitle("🎮 Others — Mini-Games & Utilities")
      .setColor(0xa855f7)
      .setDescription("Fun chat mini-games (Trivia, Tic-Tac-Toe, RPS, Higher-or-Lower) and extra server utilities will appear here soon."),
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
        sub.setName("tutorial").setDescription("Browse Moderation, Music, Economy, FTBL, and Others sections"),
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
    await interaction.reply({ content: "Run `/tfc tutorial` to open your own interactive guide!", ephemeral: true });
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
