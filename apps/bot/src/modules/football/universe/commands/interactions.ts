/**
 * Interactive component routing (spawns modal/button/hint, Dex/Collection pagination,
 * match/sub/penalty buttons), adaptive chat activity spawns with 15s config cache,
 * and background sweeper for market listings, trades, and timed-out turns.
 */

import {
  ActionRowBuilder,
  AttachmentBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  type ButtonInteraction,
  type Message,
  type ModalSubmitInteraction,
  type StringSelectMenuInteraction,
} from "discord.js";
import type { BotContext } from "../../../../core/types.js";
import { buildCardBoxEmbed } from "../card-embeds.js";
import { processTimedOutMatch } from "../match-service.js";
import { ensureFootballUniverseSeeded } from "../prisma-repository.js";
import { getPlayerSpawnGifUrl } from "../season01-gifs.js";
import { attemptClaimSpawn, buildSpawnHint, createSpawnInChannel, runAutoSpawnTick } from "../spawn-service.js";
import type { PlayerTemplateData, SpawnConfigData } from "../types.js";
import { renderCollectionView, renderDexView } from "./club-handlers.js";
import { handleMatchOrCircuitButton, handleMatchSelect } from "./match-handlers.js";
import { handlePlayerInspectButton, handlePlayerInspectSelect } from "./player-inspect-handlers.js";

const channelCounts = new Map<string, number>();
const channelCooldowns = new Map<string, number>();
const spawnConfigCache = new Map<string, { expiresAt: number; cfg: SpawnConfigData }>();

export function invalidateSpawnCache(guildId: string): void {
  spawnConfigCache.delete(guildId);
}

export async function handleUniverseButton(interaction: ButtonInteraction, ctx: BotContext): Promise<boolean> {
  if (!interaction.customId.startsWith("fbu:")) return false;
  const repo = await ensureFootballUniverseSeeded(ctx.prisma);

  if (interaction.customId.startsWith("fbu:sp:open:")) {
    const channelId = interaction.customId.slice("fbu:sp:open:".length);
    const active = await repo.getActiveSpawn(channelId);
    if (!active) {
      await interaction.reply({ content: "⏱️ This footballer has already been caught or escaped!", ephemeral: true });
      return true;
    }
    const modal = new ModalBuilder().setCustomId(`fbu:sp:guess:${channelId}`).setTitle("Catch the Footballer!");
    const input = new TextInputBuilder().setCustomId("guess").setLabel("Who is this player?").setPlaceholder("e.g. Messi, Pedri, Salah").setStyle(TextInputStyle.Short).setRequired(true);
    modal.addComponents(new ActionRowBuilder<TextInputBuilder>().addComponents(input));
    await interaction.showModal(modal);
    return true;
  }

  if (interaction.customId.startsWith("fbu:sp:hint:")) {
    const channelId = interaction.customId.slice("fbu:sp:hint:".length);
    const active = await repo.getActiveSpawn(channelId);
    if (!active) {
      await interaction.reply({ content: "⏱️ This footballer has already been claimed or escaped!", ephemeral: true });
      return true;
    }
    const tpl = await repo.getTemplate(active.templateId);
    if (!tpl) return true;
    await interaction.reply({ content: `💡 **Scout Hint:**\n${buildSpawnHint(tpl, 2)}`, ephemeral: true });
    return true;
  }

  if (interaction.customId.startsWith("fbu:dex:")) {
    const [, , ownerId, mode, rawPage] = interaction.customId.split(":");
    if (interaction.user.id !== ownerId) {
      await interaction.reply({ content: "Run `/fc dex` to browse your own Football Dex!", ephemeral: true });
      return true;
    }
    const view = await renderDexView(repo, ownerId, Number.parseInt(rawPage ?? "0", 10) || 0, {
      mode: (mode as "all" | "owned" | "missing") ?? "all",
    });
    await interaction.update({ embeds: [view.embed], components: view.components });
    return true;
  }

  if (interaction.customId.startsWith("fbu:col:")) {
    const [, , ownerId, pos, rawPage] = interaction.customId.split(":");
    if (interaction.user.id !== ownerId) {
      await interaction.reply({ content: "Run `/fc collection` to browse your own cards!", ephemeral: true });
      return true;
    }
    const view = await renderCollectionView(repo, ownerId, Number.parseInt(rawPage ?? "0", 10) || 0, pos);
    await interaction.update({ embeds: [view.embed], components: view.components });
    return true;
  }

  if (interaction.customId.startsWith("fbu:p:")) {
    return handlePlayerInspectButton(interaction, repo);
  }

  return handleMatchOrCircuitButton(interaction, repo);
}

export async function handleUniverseSelect(interaction: StringSelectMenuInteraction, ctx: BotContext): Promise<boolean> {
  if (!interaction.customId.startsWith("fbu:")) return false;
  const repo = await ensureFootballUniverseSeeded(ctx.prisma);
  if (interaction.customId.startsWith("fbu:p:trainsel:")) {
    return handlePlayerInspectSelect(interaction, repo);
  }
  return handleMatchSelect(interaction, repo);
}

export async function handleUniverseModal(interaction: ModalSubmitInteraction, ctx: BotContext): Promise<boolean> {
  if (!interaction.customId.startsWith("fbu:sp:guess:")) return false;
  const channelId = interaction.customId.slice("fbu:sp:guess:".length);
  const guess = interaction.fields.getTextInputValue("guess");
  const repo = await ensureFootballUniverseSeeded(ctx.prisma);
  const res = await attemptClaimSpawn(repo, channelId, interaction.user.id, guess);
  if (!res.ok || !res.data) {
    await interaction.reply({ content: res.error ?? "❌ Not quite!", ephemeral: true });
    return true;
  }
  await interaction.reply({
    content: `🎉 **${interaction.user.username}** caught **${res.data.template.name}**! (\`+${res.data.coinsEarned} Coins\`)`,
  });
  return true;
}

/** Adaptive activity-based spawn trigger honoring guild channel & frequency limits with 15s config cache. */
export async function handleUniverseSpawnMessage(message: Message, ctx: BotContext): Promise<void> {
  if (!message.guild || message.author.bot || message.channel.type !== ChannelType.GuildText) return;
  const guildId = message.guild.id;
  const now = Date.now();
  let cached = spawnConfigCache.get(guildId);
  let repo = null;
  if (!cached || cached.expiresAt < now) {
    repo = await ensureFootballUniverseSeeded(ctx.prisma);
    const cfg = await repo.getSpawnConfig(guildId);
    cached = { expiresAt: now + 15_000, cfg };
    spawnConfigCache.set(guildId, cached);
  }
  const cfg = cached.cfg;
  if (!cfg.enabled || cfg.pausedFeatures.includes("spawns")) return;
  if (cfg.channelIds.length > 0 && !cfg.channelIds.includes(message.channel.id)) return;
  if ((channelCooldowns.get(message.channel.id) ?? 0) > now) return;

  const nextCount = (channelCounts.get(message.channel.id) ?? 0) + 1;
  if (nextCount < cfg.messagesPerSpawn) {
    channelCounts.set(message.channel.id, nextCount);
    return;
  }
  channelCounts.set(message.channel.id, 0);
  channelCooldowns.set(message.channel.id, now + cfg.cooldownSec * 1000);

  repo ??= await ensureFootballUniverseSeeded(ctx.prisma);
  const { template } = await createSpawnInChannel(repo, guildId, message.channel.id, "STANDARD");
  const payload = await buildSpawnPayloadAsync(template, cfg.spawnTtlSec, message.channel.id);
  await message.channel.send(payload).catch(() => undefined);
}

/** Builds aligned spawn embed + Catch/Hint buttons synchronously (unit tests & fallback). */
export function buildSpawnEmbedAndRow(
  template: PlayerTemplateData,
  ttlSec: number,
  channelId: string,
  footerLabel?: string,
) {
  const embed = buildCardBoxEmbed(template, undefined, { isSpawn: true, ttlSec, footerLabel });
  const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId(`fbu:sp:open:${channelId}`).setLabel("Catch Player").setEmoji("⚽").setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId(`fbu:sp:hint:${channelId}`).setLabel("Hint").setEmoji("💡").setStyle(ButtonStyle.Secondary),
  );
  return { embeds: [embed], components: [row] };
}

/** Downloads and attaches the player's GIF inside the embed (`attachment://spawn.gif`) for reliable playback in Discord. */
export async function buildSpawnPayloadAsync(
  template: PlayerTemplateData,
  ttlSec: number,
  channelId: string,
  footerLabel?: string,
) {
  const base = buildSpawnEmbedAndRow(template, ttlSec, channelId, footerLabel);
  const gifUrl = getPlayerSpawnGifUrl(template.playerId);
  if (!gifUrl) return base;

  try {
    const res = await fetch(gifUrl, { signal: AbortSignal.timeout(3000) });
    if (res.ok) {
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.byteLength > 0 && buf.byteLength <= 7.8 * 1024 * 1024) {
        base.embeds[0]!.setImage("attachment://spawn.gif");
        return { ...base, files: [new AttachmentBuilder(buf, { name: "spawn.gif" })] };
      }
    }
  } catch {
    // Fall back cleanly to canonical media.tenor.com / media.giphy.com URL already on base embed
  }
  return base;
}

/** Background sweeper for expired market listings, trades, timed-out turns, and scheduled auto-spawns. */
export function startFootballSweeper(ctx: BotContext): NodeJS.Timeout {
  return setInterval(async () => {
    try {
      const repo = await ensureFootballUniverseSeeded(ctx.prisma);
      await repo.expireListings();
      await repo.expireTrades();
      const active = await repo.listActiveMatches();
      for (const m of active) {
        await processTimedOutMatch(repo, m.id);
      }
      await runAutoSpawnTick(repo, async (cfg, spawn, template) => {
        if (!cfg.autoSpawnChannelId) return;
        const ch = await ctx.client.channels.fetch(cfg.autoSpawnChannelId).catch(() => null);
        if (!ch || !("send" in ch) || typeof ch.send !== "function") return;
        const ttlSec = Math.max(30, Math.round((spawn.expiresAt.getTime() - Date.now()) / 1000));
        const payload = await buildSpawnPayloadAsync(template, ttlSec, cfg.autoSpawnChannelId, `Auto-Spawn (${cfg.autoSpawnIntervalMin}m)`);
        await ch.send(payload).catch(() => undefined);
      });
    } catch (err) {
      console.error("[football:sweeper]", err);
    }
  }, 30_000);
}
