import {
  ActionRowBuilder,
  type AttachmentBuilder,
  ButtonBuilder,
  ButtonStyle,
  ComponentType,
  EmbedBuilder,
  type Message,
} from "discord.js";
import type { BotContext } from "../../core/types.js";
import { creditTuc, formatTuc } from "../economy/helpers.js";
import { clearActiveGame, type ActiveGameSession, type FizboGameMeta, type GameLaunchEnv, type GamePlayer } from "./types.js";

const AI_NAMES = ["Fizbo AI 🤖", "Nova AI 🤖", "Pixel AI 🤖", "Blitz AI 🤖", "Echo AI 🤖", "Turbo AI 🤖"];

/** Sleeps while respecting session cancellation. */
export async function sleepCancellable(ms: number, session: ActiveGameSession): Promise<boolean> {
  if (session.aborted) return false;
  await new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, ms);
    const prevStop = session.onStop;
    session.onStop = () => {
      prevStop?.();
      clearTimeout(timer);
      resolve();
    };
  });
  return !session.aborted;
}

export interface GameMessagePayload {
  content?: string;
  embeds?: EmbedBuilder[];
  components?: ActionRowBuilder<ButtonBuilder>[];
  files?: AttachmentBuilder[];
}

/** Sends initial game message from either a slash interaction or a prefix command cleanly. */
export async function sendInitialGameMessage(
  env: GameLaunchEnv,
  payload: GameMessagePayload,
): Promise<Message | null> {
  if (env.interaction) {
    if (env.interaction.deferred || env.interaction.replied) {
      return (await env.interaction.editReply(payload)) as Message;
    }
    const resp = await env.interaction.reply({ ...payload, withResponse: true });
    return (resp.resource?.message ?? null) as Message | null;
  }
  if (env.message) {
    return await env.message.reply({ ...payload, allowedMentions: { parse: [], repliedUser: false } });
  }
  return await env.channel.send(payload);
}

/** Credits TUC rewards to a human player (no-op for AI). */
export async function awardGameWinner(ctx: BotContext, player: GamePlayer, amount: number): Promise<string> {
  if (player.isAi || amount <= 0) return "";
  await creditTuc(ctx, player.id, player.name, amount);
  return ` (+${formatTuc(amount)})`;
}

/** Normalizes text for accent-free, case-insensitive, punctuation-free guess matching. */
export function normalizeGuess(raw: string): string {
  return raw
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Computes Earth surface Haversine distance in km between two latitude/longitude coordinates. */
export function distanceKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const rad = Math.PI / 180;
  const dLat = (lat2 - lat1) * rad;
  const dLon = (lon2 - lon1) * rad;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLon / 2) ** 2;
  return Math.round(6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

/** Runs an interactive Fizbo-style lobby with Join, Leave, Start, and Fill with AI buttons. */
export async function runGameLobby(
  env: GameLaunchEnv,
  meta: FizboGameMeta,
  session: ActiveGameSession,
  waitSeconds = 20,
): Promise<GamePlayer[] | null> {
  const players: GamePlayer[] = [{ id: env.starterId, name: env.starterTag, isAi: false }];
  let filledAi = false;
  let startedEarly = false;

  const buildLobbyView = (secLeft: number) => {
    const list = players.map((p, i) => `${i + 1}. ${p.isAi ? p.name : `<@${p.id}>`}`).join("\n");
    const embed = new EmbedBuilder()
      .setColor(0x6366f1)
      .setTitle(`${meta.emoji} ${meta.name} — Lobby`)
      .setDescription(
        `${meta.description}\n\n` +
          `🏆 **Winner Reward:** ${formatTuc(meta.rewardTuc)}\n` +
          `⏳ Starts in **${secLeft}s** (Need **${meta.minPlayers}–${meta.maxPlayers}** players)\n\n` +
          `**Players (${players.length}/${meta.maxPlayers}):**\n${list}`,
      )
      .setFooter({ text: "Click Join to enter • Fill AI lets you play even solo!" });

    const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder().setCustomId(`mg:lobby:join:${env.channel.id}`).setLabel("Join").setEmoji("✋").setStyle(ButtonStyle.Success),
      new ButtonBuilder().setCustomId(`mg:lobby:leave:${env.channel.id}`).setLabel("Leave").setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId(`mg:lobby:ai:${env.channel.id}`).setLabel("Fill AI 🤖").setStyle(ButtonStyle.Primary).setDisabled(filledAi),
      new ButtonBuilder().setCustomId(`mg:lobby:start:${env.channel.id}`).setLabel("Start Now").setEmoji("▶️").setStyle(ButtonStyle.Success),
    );
    return { embeds: [embed], components: [row] };
  };

  const msg = await sendInitialGameMessage(env, buildLobbyView(waitSeconds));
  if (!msg) return null;

  return new Promise<GamePlayer[] | null>((resolve) => {
    let finished = false;
    const endsAt = Date.now() + waitSeconds * 1000;
    const collector = msg.createMessageComponentCollector({ componentType: ComponentType.Button, time: waitSeconds * 1000 });

    const finish = (cancelled: boolean) => {
      if (finished) return;
      finished = true;
      clearInterval(tick);
      if (cancelled || session.aborted) {
        clearActiveGame(env.channel.id, session);
        resolve(null);
        return;
      }
      // Auto-fill with Fizbo AI if fewer than minPlayers joined so games never fizzle out!
      let aiIdx = 0;
      while (players.length < meta.minPlayers && aiIdx < AI_NAMES.length) {
        players.push({ id: `ai_${aiIdx}`, name: AI_NAMES[aiIdx]!, isAi: true });
        aiIdx++;
      }
      resolve(players);
    };

    session.onStop = () => {
      collector.stop("aborted");
      finish(true);
    };

    const tick = setInterval(() => {
      if (finished || session.aborted) return;
      const rem = Math.max(0, Math.ceil((endsAt - Date.now()) / 1000));
      if (rem > 0 && rem % 5 === 0) {
        void msg.edit(buildLobbyView(rem)).catch(() => undefined);
      }
    }, 1000);

    collector.on("collect", async (btn) => {
      const action = btn.customId.split(":")[2];
      if (action === "join") {
        if (players.some((p) => p.id === btn.user.id)) {
          await btn.reply({ content: "You are already in the lobby!", ephemeral: true });
          return;
        }
        if (players.length >= meta.maxPlayers) {
          await btn.reply({ content: "Lobby is full!", ephemeral: true });
          return;
        }
        players.push({ id: btn.user.id, name: btn.user.username, isAi: false });
        await btn.update(buildLobbyView(Math.max(1, Math.ceil((endsAt - Date.now()) / 1000))));
      } else if (action === "leave") {
        const idx = players.findIndex((p) => p.id === btn.user.id);
        if (idx === -1) {
          await btn.reply({ content: "You aren't in this lobby.", ephemeral: true });
          return;
        }
        players.splice(idx, 1);
        await btn.update(buildLobbyView(Math.max(1, Math.ceil((endsAt - Date.now()) / 1000))));
      } else if (action === "ai") {
        filledAi = true;
        let i = players.filter((p) => p.isAi).length;
        const target = Math.max(meta.minPlayers, Math.min(meta.maxPlayers, 4));
        while (players.length < target && i < AI_NAMES.length) {
          players.push({ id: `ai_${i}`, name: AI_NAMES[i]!, isAi: true });
          i++;
        }
        await btn.update(buildLobbyView(Math.max(1, Math.ceil((endsAt - Date.now()) / 1000))));
      } else if (action === "start") {
        if (btn.user.id !== env.starterId) {
          await btn.reply({ content: "Only the game host can start early.", ephemeral: true });
          return;
        }
        startedEarly = true;
        await btn.update({ components: [] });
        collector.stop("started");
      }
    });

    collector.on("end", () => {
      if (!startedEarly && !session.aborted) {
        void msg.edit({ components: [] }).catch(() => undefined);
      }
      finish(session.aborted);
    });
  });
}

/** Collects the first matching chat reply matching a predicate within `timeoutMs`. */
export async function awaitFirstMatch(
  channel: GameLaunchEnv["channel"],
  session: ActiveGameSession,
  matcher: (msg: Message) => boolean,
  timeoutMs: number,
): Promise<Message | null> {
  if (session.aborted) return null;
  try {
    const collected = await channel.awaitMessages({
      filter: (m: Message) => !m.author.bot && !session.aborted && matcher(m),
      max: 1,
      time: timeoutMs,
    });
    return collected.first() ?? null;
  } catch {
    return null;
  }
}
