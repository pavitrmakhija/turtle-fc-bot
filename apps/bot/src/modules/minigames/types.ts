import type { ChatInputCommandInteraction, GuildTextBasedChannel, Message } from "discord.js";
import type { BotContext } from "../../core/types.js";

export type GameCategory = "server" | "mini";

export type GameKey =
  | "mafia"
  | "country"
  | "draw"
  | "word"
  | "roulette"
  | "xo"
  | "hot-xo"
  | "chairs"
  | "rps"
  | "dice"
  | "death-wheel"
  | "hide-seek"
  | "replica"
  | "fast-click"
  | "find-emoji"
  | "fast-type"
  | "guess-flag"
  | "guess-color"
  | "text-split"
  | "merge-text"
  | "text-reverse"
  | "find-letter"
  | "correct-letter"
  | "sort-numbers";

export interface FizboGameMeta {
  key: GameKey;
  name: string;
  category: GameCategory;
  emoji: string;
  minPlayers: number;
  maxPlayers: number;
  rewardTuc: number;
  aliases: string[];
  description: string;
}

export const FIZBO_GAMES: FizboGameMeta[] = [
  // ── 13 Server Games ──
  { key: "mafia", name: "Mafia", category: "server", emoji: "🕵️", minPlayers: 4, maxPlayers: 12, rewardTuc: 450, aliases: ["maf"], description: "Social deduction: Mafia kill at night, Doctor saves, Detective investigates, Town votes by day" },
  { key: "country", name: "Guess The Country", category: "server", emoji: "🌍", minPlayers: 1, maxPlayers: 20, rewardTuc: 300, aliases: ["geoguessr", "geo", "gtc", "guess-country"], description: "GeoGuessr photo challenge: identify the country from real street & landmark photos (closest km scores!)" },
  { key: "draw", name: "Guess The Draw", category: "server", emoji: "🎨", minPlayers: 1, maxPlayers: 20, rewardTuc: 250, aliases: ["gtd", "drawing", "sketch"], description: "Progressive vector drawing reveals stage-by-stage; first player to guess in chat wins" },
  { key: "word", name: "Guess The Word", category: "server", emoji: "🧠", minPlayers: 1, maxPlayers: 20, rewardTuc: 250, aliases: ["gtw", "semantle", "hotcold"], description: "Guess the secret word with live heat/closeness percentages every guess" },
  { key: "roulette", name: "Roulette", category: "server", emoji: "🔫", minPlayers: 3, maxPlayers: 12, rewardTuc: 350, aliases: ["rr", "elim"], description: "Each round selects one player to eliminate another until one champion survives" },
  { key: "xo", name: "XO", category: "server", emoji: "❌", minPlayers: 2, maxPlayers: 8, rewardTuc: 220, aliases: ["ttt", "tictactoe"], description: "Classic Tic-Tac-Toe knockout showdown with smart AI support" },
  { key: "hot-xo", name: "Hot XO", category: "server", emoji: "🔥", minPlayers: 2, maxPlayers: 8, rewardTuc: 280, aliases: ["hotxo", "hxo"], description: "Tic-Tac-Toe twist where your oldest mark vanishes on every 4th move (no draws!)" },
  { key: "chairs", name: "Chairs", category: "server", emoji: "🪑", minPlayers: 3, maxPlayers: 12, rewardTuc: 300, aliases: ["musicalchairs"], description: "Race for an open chair when the music stops — watch out for trap chairs!" },
  { key: "rps", name: "Rock Paper Scissors", category: "server", emoji: "✊", minPlayers: 2, maxPlayers: 12, rewardTuc: 220, aliases: ["rockpaperscissors"], description: "Knockout RPS bracket showdown against players or AI" },
  { key: "dice", name: "Dice", category: "server", emoji: "🎲", minPlayers: 2, maxPlayers: 10, rewardTuc: 260, aliases: ["teamdice"], description: "Red vs Blue team battle across 3 rounds — highest combined rolls wins" },
  { key: "death-wheel", name: "Death Wheel", category: "server", emoji: "🎡", minPlayers: 3, maxPlayers: 12, rewardTuc: 350, aliases: ["deathwheel", "wheel"], description: "The wheel picks a victim who must choose 1 of 4 mystery boxes to survive" },
  { key: "hide-seek", name: "Hide and Seek", category: "server", emoji: "🙈", minPlayers: 3, maxPlayers: 12, rewardTuc: 320, aliases: ["hideandseek", "hns", "hide"], description: "1 Seeker hunts while Hiders pick secret spots each round to survive" },
  { key: "replica", name: "Replica", category: "server", emoji: "📝", minPlayers: 1, maxPlayers: 20, rewardTuc: 240, aliases: ["scattergories", "cat"], description: "Fast category answers starting with the exact target letter across 4 rounds" },

  // ── 11 Quick Mini Games ──
  { key: "fast-click", name: "Fast Click", category: "mini", emoji: "🟢", minPlayers: 1, maxPlayers: 20, rewardTuc: 120, aliases: ["fastclick", "fc", "click"], description: "16 grey buttons — hit the one that turns green first (measures exact ms)" },
  { key: "find-emoji", name: "Find the Emoji", category: "mini", emoji: "😎", minPlayers: 1, maxPlayers: 20, rewardTuc: 100, aliases: ["findemoji", "emoji"], description: "Match and send the exact shown emoji in chat first" },
  { key: "fast-type", name: "Fast Type", category: "mini", emoji: "⌨️", minPlayers: 1, maxPlayers: 20, rewardTuc: 120, aliases: ["fasttype", "type"], description: "Speed-type the exact displayed sentence cleanly in chat" },
  { key: "guess-flag", name: "Guess the Flag", category: "mini", emoji: "🏳️", minPlayers: 1, maxPlayers: 20, rewardTuc: 140, aliases: ["flag", "flags"], description: "Identify high-res world flags across 3 fast rounds" },
  { key: "guess-color", name: "Guess the Color", category: "mini", emoji: "🌈", minPlayers: 1, maxPlayers: 20, rewardTuc: 110, aliases: ["color", "colour"], description: "Pick the exact matching shade name for the rendered color card" },
  { key: "text-split", name: "Text Split", category: "mini", emoji: "✂️", minPlayers: 1, maxPlayers: 20, rewardTuc: 110, aliases: ["textsplit", "split"], description: "Separate the glued-together sentence with spaces correctly" },
  { key: "merge-text", name: "Merge Text", category: "mini", emoji: "🧩", minPlayers: 1, maxPlayers: 20, rewardTuc: 110, aliases: ["mergetext", "merge"], description: "Combine the split word tiles into the target word first" },
  { key: "text-reverse", name: "Text Reverse", category: "mini", emoji: "🔄", minPlayers: 1, maxPlayers: 20, rewardTuc: 110, aliases: ["textreverse", "reverse"], description: "Unreverse the backwards word or phrase before anyone else" },
  { key: "find-letter", name: "Find Letter", category: "mini", emoji: "🔍", minPlayers: 1, maxPlayers: 20, rewardTuc: 110, aliases: ["findletter", "letter"], description: "Spot the odd-one-out character hidden in the lookalike grid" },
  { key: "correct-letter", name: "Correct Letter", category: "mini", emoji: "🅰️", minPlayers: 1, maxPlayers: 20, rewardTuc: 110, aliases: ["correctletter", "fillword"], description: "Complete the gapped word cleanly first" },
  { key: "sort-numbers", name: "Sort Numbers", category: "mini", emoji: "🔢", minPlayers: 1, maxPlayers: 20, rewardTuc: 120, aliases: ["sortnumbers", "sort"], description: "Type the shuffled numbers sorted from smallest to largest" },
];

export interface ActiveGameSession {
  channelId: string;
  guildId: string;
  gameKey: GameKey;
  hostId: string;
  aborted: boolean;
  onStop?: () => void;
}

export interface GameLaunchEnv {
  ctx: BotContext;
  guildId: string;
  channel: GuildTextBasedChannel;
  starterId: string;
  starterTag: string;
  interaction?: ChatInputCommandInteraction;
  message?: Message;
}

export interface GamePlayer {
  id: string;
  name: string;
  isAi: boolean;
}

const activeSessions = new Map<string, ActiveGameSession>();

/** Finds a Fizbo game definition by exact key, name, or alias. */
export function findGameByInput(raw: string): FizboGameMeta | null {
  const clean = raw.trim().toLowerCase().replace(/[\s_]+/g, "-");
  const stripped = raw.trim().toLowerCase().replace(/[\s_-]+/g, "");
  return (
    FIZBO_GAMES.find(
      (g) =>
        g.key === clean ||
        g.name.toLowerCase() === raw.trim().toLowerCase() ||
        g.name.toLowerCase().replace(/\s+/g, "") === stripped ||
        g.aliases.some((a) => a === clean || a.replace(/[-_]/g, "") === stripped),
    ) ?? null
  );
}

/** Registers a channel-scoped game session so `/stopgame` cleanly aborts it. */
export function registerActiveGame(channelId: string, guildId: string, gameKey: GameKey, hostId: string): ActiveGameSession {
  const session: ActiveGameSession = { channelId, guildId, gameKey, hostId, aborted: false };
  activeSessions.set(channelId, session);
  return session;
}

export function getActiveGame(channelId: string): ActiveGameSession | undefined {
  return activeSessions.get(channelId);
}

export function clearActiveGame(channelId: string, session?: ActiveGameSession): void {
  const current = activeSessions.get(channelId);
  if (session && current !== session) return;
  activeSessions.delete(channelId);
}
