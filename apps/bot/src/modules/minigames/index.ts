import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ComponentType,
  EmbedBuilder,
  PermissionFlagsBits,
  SlashCommandBuilder,
} from "discord.js";
import type { BotContext, BotModule, SlashCommand } from "../../core/types.js";
import { runChairsGame, runDeathWheelGame, runHideSeekGame, runRouletteGame } from "./games/elimination.js";
import { runGuessCountryGame } from "./games/geo.js";
import { runMafiaGame } from "./games/mafia.js";
import { runRpsTournamentGame, runTeamDiceGame, runXoTournamentGame } from "./games/party-boards.js";
import { runQuickMiniGame } from "./games/quick.js";
import { runGuessDrawGame, runGuessWordGame, runReplicaGame } from "./games/word-party.js";
import {
  FIZBO_GAMES,
  findGameByInput,
  getActiveGame,
  type FizboGameMeta,
  type GameLaunchEnv,
} from "./types.js";

/** Parses `-play <game>`, `t play <game>`, `f!<game>`, `-stop`, or `f!stop`. */
export function parseGamePrefixCommand(content: string): { action: "play" | "games" | "stop" | "vote"; arg: string } | null {
  const trimmed = content.trim();
  const stopMatch = /^(?:-stop|f!stop|t\s+stopgame)$/i.exec(trimmed);
  if (stopMatch) return { action: "stop", arg: "" };

  const gamesMatch = /^(?:-games|f!games|t\s+games)$/i.exec(trimmed);
  if (gamesMatch) return { action: "games", arg: "" };

  const voteMatch = /^(?:-vote|f!vote|t\s+vote)(?:\s+([\s\S]*))?$/i.exec(trimmed);
  if (voteMatch) return { action: "vote", arg: (voteMatch[1] ?? "").trim() };

  const playMatch = /^(?:-play|f!play|t\s+play)\s+([\s\S]+)$/i.exec(trimmed);
  if (playMatch?.[1]) return { action: "play", arg: playMatch[1].trim() };

  const directFizz = /^f!([a-z0-9-]+)$/i.exec(trimmed);
  if (directFizz?.[1]) return { action: "play", arg: directFizz[1].trim() };
  return null;
}

/** Dispatches any of the 24 Fizbo Server Games or Quick Mini-Games cleanly. */
export async function launchFizboGame(env: GameLaunchEnv, game: FizboGameMeta): Promise<void> {
  if (getActiveGame(env.channel.id)) {
    const busyMsg = "❌ A game is already running in this channel! Finish it or use `/stopgame` (`-stop`).";
    if (env.interaction) await env.interaction.editReply(busyMsg);
    else if (env.message) await env.message.reply({ content: busyMsg, allowedMentions: { repliedUser: false } });
    return;
  }

  switch (game.key) {
    case "mafia": return runMafiaGame(env, game);
    case "country": return runGuessCountryGame(env, game);
    case "draw": return runGuessDrawGame(env, game);
    case "word": return runGuessWordGame(env, game);
    case "replica": return runReplicaGame(env, game);
    case "roulette": return runRouletteGame(env, game);
    case "chairs": return runChairsGame(env, game);
    case "death-wheel": return runDeathWheelGame(env, game);
    case "hide-seek": return runHideSeekGame(env, game);
    case "xo": return runXoTournamentGame(env, game, false);
    case "hot-xo": return runXoTournamentGame(env, game, true);
    case "rps": return runRpsTournamentGame(env, game);
    case "dice": return runTeamDiceGame(env, game);
    default: return runQuickMiniGame(env, game);
  }
}

function buildGamesCatalog(cat: "server" | "mini") {
  const list = FIZBO_GAMES.filter((g) => g.category === cat);
  const lines = list.map((g) => `${g.emoji} **${g.name}** (\`${g.key}\`) — ${g.description}`).join("\n");
  const embed = new EmbedBuilder()
    .setColor(cat === "server" ? 0x6366f1 : 0x22c55e)
    .setTitle(cat === "server" ? "🏟️ Fizbo Server Games (13)" : "⚡ Fizbo Quick Mini-Games (11)")
    .setDescription(`${lines}\n\nStart any game: \`/play <game>\`, \`-play <game>\`, or \`f!<game>\``)
    .setFooter({ text: "Includes Fizbo AI fillers & TUC rewards • /vote to poll • /event for playlists" });

  const tabRow = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId("mg:cat:server").setLabel("🏟️ Server Games (13)").setStyle(cat === "server" ? ButtonStyle.Primary : ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("mg:cat:mini").setLabel("⚡ Mini-Games (11)").setStyle(cat === "mini" ? ButtonStyle.Primary : ButtonStyle.Secondary),
  );
  const quickRow = new ActionRowBuilder<ButtonBuilder>().addComponents(
    list.slice(0, 4).map((g) =>
      new ButtonBuilder().setCustomId(`mg:quicklaunch:${g.key}`).setEmoji(g.emoji).setLabel(g.name.slice(0, 18)).setStyle(ButtonStyle.Success),
    ),
  );
  return { embeds: [embed], components: [tabRow, quickRow] };
}

const gamesCmd: SlashCommand = {
  name: "games",
  description: "Browse all 24 Fizbo-style Server Games & Quick Mini-Games",
  moduleId: "minigames",
  toJSON() {
    return new SlashCommandBuilder().setName(this.name).setDescription(this.description).toJSON();
  },
  async execute(interaction) {
    await interaction.reply(buildGamesCatalog("server"));
  },
};

const playCmd: SlashCommand = {
  name: "play",
  description: "Launch any of the 24 Fizbo mini-games (Mafia, Guess The Country, Fast Click, etc.)",
  moduleId: "minigames",
  toJSON() {
    return new SlashCommandBuilder()
      .setName(this.name)
      .setDescription(this.description)
      .addStringOption((o) => o.setName("game").setDescription("Game name (e.g. mafia, country, hot-xo, fast-click)").setAutocomplete(true).setRequired(true))
      .toJSON();
  },
  async autocomplete(interaction) {
    const q = interaction.options.getFocused().toLowerCase();
    const matches = FIZBO_GAMES.filter((g) => g.name.toLowerCase().includes(q) || g.key.includes(q) || g.aliases.some((a) => a.includes(q))).slice(0, 25);
    await interaction.respond(matches.map((g) => ({ name: `${g.emoji} ${g.name} (${g.category})`, value: g.key })));
  },
  async execute(interaction, ctx) {
    await interaction.deferReply();
    const raw = interaction.options.getString("game", true);
    const game = findGameByInput(raw);
    const ch = interaction.channel;
    if (!game) {
      await interaction.editReply(`❌ Unknown game \`${raw}\`. Use \`/games\` to see all 24 games!`);
      return;
    }
    if (!interaction.guildId || !ch?.isTextBased() || !("awaitMessages" in ch)) {
      await interaction.editReply("❌ Games can only run inside a server text channel.");
      return;
    }
    await launchFizboGame(
      { ctx, guildId: interaction.guildId, channel: ch as never, starterId: interaction.user.id, starterTag: interaction.user.username, interaction },
      game,
    );
  },
};

const stopGameCmd: SlashCommand = {
  name: "stopgame",
  description: "Stop the currently running Fizbo game in this channel",
  moduleId: "minigames",
  toJSON() {
    return new SlashCommandBuilder().setName(this.name).setDescription(this.description).toJSON();
  },
  async execute(interaction) {
    const active = getActiveGame(interaction.channelId);
    if (!active) {
      await interaction.reply({ content: "❌ No active game is running in this channel.", ephemeral: true });
      return;
    }
    const isMod = interaction.memberPermissions?.has(PermissionFlagsBits.ManageMessages) ?? false;
    if (interaction.user.id !== active.hostId && !isMod) {
      await interaction.reply({ content: "❌ Only the game host or a moderator can stop this game.", ephemeral: true });
      return;
    }
    active.aborted = true;
    active.onStop?.();
    await interaction.reply("🛑 Stopped the current game.");
  },
};

const voteCmd: SlashCommand = {
  name: "vote",
  description: "Vote as a server to pick the next Fizbo game to play",
  moduleId: "minigames",
  toJSON() {
    return new SlashCommandBuilder().setName(this.name).setDescription(this.description).toJSON();
  },
  async execute(interaction, ctx) {
    await interaction.deferReply();
    const candidates = [...FIZBO_GAMES].sort(() => Math.random() - 0.5).slice(0, 4);
    const votes = new Map<string, number>();
    const buildPoll = (closed = false) => {
      const counts = candidates.map((_, idx) => Array.from(votes.values()).filter((v) => v === idx).length);
      return {
        embeds: [
          new EmbedBuilder()
            .setColor(0xa855f7)
            .setTitle(closed ? "🗳️ Game Vote Ended" : "🗳️ Vote for the Next Game! (20s)")
            .setDescription(candidates.map((g, i) => `${i + 1}️⃣ ${g.emoji} **${g.name}** — **${counts[i]}** votes`).join("\n")),
        ],
        components: closed
          ? []
          : [
              new ActionRowBuilder<ButtonBuilder>().addComponents(
                candidates.map((g, i) => new ButtonBuilder().setCustomId(`mg:poll:${i}`).setEmoji(g.emoji).setLabel(g.name.slice(0, 18)).setStyle(ButtonStyle.Primary)),
              ),
            ],
      };
    };
    const msg = await interaction.editReply(buildPoll(false));
    const col = msg.createMessageComponentCollector({ componentType: ComponentType.Button, time: 20_000 });
    col.on("collect", async (btn) => {
      votes.set(btn.user.id, Number(btn.customId.split(":")[2]));
      await btn.update(buildPoll(false));
    });
    col.on("end", async () => {
      const counts = candidates.map((_, i) => Array.from(votes.values()).filter((v) => v === i).length);
      const bestIdx = counts.reduce((best, cur, i) => (cur > counts[best]! ? i : best), 0);
      const winner = candidates[bestIdx]!;
      await interaction.editReply(buildPoll(true)).catch(() => undefined);
      const ch = interaction.channel;
      if (interaction.guildId && ch?.isTextBased() && "awaitMessages" in ch) {
        await ch.send(`🎉 **${winner.emoji} ${winner.name}** won the vote — launching!`);
        await launchFizboGame({ ctx, guildId: interaction.guildId, channel: ch as never, starterId: interaction.user.id, starterTag: interaction.user.username }, winner);
      }
    });
  },
};

const eventCmd: SlashCommand = {
  name: "event",
  description: "Run a multi-game Fizbo playlist back-to-back (e.g. mafia,country,fast-click)",
  moduleId: "minigames",
  toJSON() {
    return new SlashCommandBuilder()
      .setName(this.name)
      .setDescription(this.description)
      .addSubcommand((s) =>
        s.setName("start")
          .setDescription("Start a sequence of Fizbo games")
          .addStringOption((o) => o.setName("games").setDescription("Comma-separated game names (e.g. roulette,country,fast-click)").setRequired(true)),
      )
      .toJSON();
  },
  async execute(interaction, ctx) {
    await interaction.deferReply();
    const rawList = interaction.options.getString("games", true).split(",").map(findGameByInput).filter((g): g is FizboGameMeta => g !== null).slice(0, 5);
    const ch = interaction.channel;
    if (rawList.length === 0 || !interaction.guildId || !ch?.isTextBased() || !("awaitMessages" in ch)) {
      await interaction.editReply("❌ Pass 1–5 valid game names separated by commas (e.g. `roulette,country,fast-click`).");
      return;
    }
    await interaction.editReply(`🎪 **Fizbo Event Started!** Queue: ${rawList.map((g) => `${g.emoji} ${g.name}`).join(" → ")}`);
    for (let i = 0; i < rawList.length; i++) {
      await ch.send(`📣 **Event Game ${i + 1}/${rawList.length}:** ${rawList[i]!.emoji} **${rawList[i]!.name}**!`);
      await launchFizboGame({ ctx, guildId: interaction.guildId, channel: ch as never, starterId: interaction.user.id, starterTag: interaction.user.username }, rawList[i]!);
    }
    await ch.send("🏁 **Fizbo Event Complete!**");
  },
};

export const minigamesModule: BotModule = {
  id: "minigames",
  name: "🎮 Mini-Games",
  description: "All 24 Fizbo Server Games & Mini-Games (Mafia, Guess The Country, Draw, Hot XO, Fast Click & more)",
  commands: [gamesCmd, playCmd, voteCmd, eventCmd, stopGameCmd],
  async onMessage(message, ctx) {
    if (!message.guild || message.author.bot) return;
    const parsed = parseGamePrefixCommand(message.content);
    if (!parsed) return;
    const ch = message.channel;
    if (!ch.isTextBased() || ch.isDMBased() || !("awaitMessages" in ch)) return;

    if (parsed.action === "games") {
      await message.reply({ ...buildGamesCatalog("server"), allowedMentions: { repliedUser: false } });
      return;
    }
    if (parsed.action === "stop") {
      const active = getActiveGame(message.channelId);
      if (!active) { await message.reply("❌ No active game running here."); return; }
      const isMod = message.member?.permissions.has(PermissionFlagsBits.ManageMessages) ?? false;
      if (message.author.id !== active.hostId && !isMod) { await message.reply("❌ Only the host or a mod can stop this game."); return; }
      active.aborted = true;
      active.onStop?.();
      await message.reply("🛑 Stopped the current game.");
      return;
    }
    if (parsed.action === "vote") {
      await message.reply("🗳️ Use `/vote` to launch an interactive server game poll!");
      return;
    }
    const game = findGameByInput(parsed.arg);
    if (!game) {
      await message.reply(`❌ Unknown game \`${parsed.arg}\`. Try \`-games\` or \`/games\` to see all 24 Fizbo games!`);
      return;
    }
    await launchFizboGame({ ctx, guildId: message.guild.id, channel: ch as never, starterId: message.author.id, starterTag: message.author.username, message }, game);
  },
  async onButton(interaction, ctx) {
    if (interaction.customId === "mg:cat:server" || interaction.customId === "mg:cat:mini") {
      const cat = interaction.customId.endsWith("mini") ? "mini" : "server";
      await interaction.update(buildGamesCatalog(cat));
      return true;
    }
    if (interaction.customId.startsWith("mg:quicklaunch:")) {
      const key = interaction.customId.split(":")[2] ?? "";
      const game = findGameByInput(key);
      const ch = interaction.channel;
      if (!game || !interaction.guildId || !ch?.isTextBased() || !("awaitMessages" in ch)) return true;
      await interaction.reply({ content: `🚀 Launching **${game.emoji} ${game.name}**!`, ephemeral: true });
      void launchFizboGame({ ctx, guildId: interaction.guildId, channel: ch as never, starterId: interaction.user.id, starterTag: interaction.user.username }, game);
      return true;
    }
    return false;
  },
};
