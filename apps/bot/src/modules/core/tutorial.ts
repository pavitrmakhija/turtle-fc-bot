import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  SlashCommandBuilder,
  type ButtonInteraction,
} from "discord.js";
import type { SlashCommand } from "../../core/types.js";

type SectionKey = "overview" | "music" | "economy" | "ftbl" | "others";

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

function buildSectionRows(ownerId: string, active: SectionKey | "mod", modPage?: number) {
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
      .setStyle(active === "music" ? ButtonStyle.Success : ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId(`core:tfctut:sec:${ownerId}:economy`)
      .setLabel("Economy")
      .setEmoji("🪙")
      .setStyle(active === "economy" ? ButtonStyle.Success : ButtonStyle.Secondary),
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
    const pageIdx = modPage ?? 0;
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

export function renderTfcTutorialView(ownerId: string, viewKey: SectionKey | "mod", modPage = 0) {
  if (viewKey === "mod") {
    const safePage = Math.max(0, Math.min(MOD_PAGES.length - 1, modPage));
    const page = MOD_PAGES[safePage]!;
    const embed = new EmbedBuilder()
      .setTitle(page.title)
      .setColor(0xef4444)
      .setDescription(page.description)
      .addFields(...page.fields)
      .setFooter({ text: "Switch Moderation tabs or jump to another section below" });
    return { embed, components: buildSectionRows(ownerId, "mod", safePage) };
  }

  const embeds: Record<SectionKey, EmbedBuilder> = {
    overview: new EmbedBuilder()
      .setTitle("🐢 Turtle FC (TFC) — Bot Guide")
      .setColor(0x22c55e)
      .setDescription(
        "Welcome to **The Turtle**! Click any section button below to explore its commands:\n\n" +
          "• **🛡️ Moderation** *(Live)* — Complete Dyno-inspired server moderation, warnings, tempbans, roles, locks & audit logs.\n" +
          "• **🎵 Music** *(In Development by Shiro)* — Voice playback, queues & playlists.\n" +
          "• **🪙 Economy** *(Coming Soon)* — Server currency, shop, daily streaks & progression.\n" +
          "• **⚽ FTBL** *(Coming Soon)* — Complete football section: player cards, packs, squads, duels & league play.\n" +
          "• **🎮 Others** *(Coming Soon)* — Mini-games, community fun & utilities.",
      )
      .setFooter({ text: "Click 🛡️ Moderation below to view all moderation commands" }),
    music: new EmbedBuilder()
      .setTitle("🎵 Music Section")
      .setColor(0x38bdf8)
      .setDescription("Currently being built by **Shiro** — voice channel playback, track queues, skip/pause/loop & playlists will appear here soon!"),
    economy: new EmbedBuilder()
      .setTitle("🪙 Economy Section")
      .setColor(0xfacc15)
      .setDescription("Server wallets, daily/weekly rewards, shops, and progression systems will unlock here in a future update."),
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

  if (kind === "top" && arg === "mod") {
    const view = renderTfcTutorialView(ownerId, "mod", 0);
    await interaction.update({ embeds: [view.embed], components: view.components });
    return true;
  }

  if (kind === "mod") {
    const page = Number.parseInt(arg ?? "0", 10) || 0;
    const view = renderTfcTutorialView(ownerId, "mod", page);
    await interaction.update({ embeds: [view.embed], components: view.components });
    return true;
  }

  const sec = (arg as SectionKey) ?? "overview";
  const view = renderTfcTutorialView(ownerId, sec);
  await interaction.update({ embeds: [view.embed], components: view.components });
  return true;
}
