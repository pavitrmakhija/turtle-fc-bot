/**
 * Interactive component routing (spawns modal/button/hint, Dex/Collection pagination,
 * match/sub/penalty buttons), adaptive chat activity spawns with 15s config cache,
 * and background sweeper for market listings, trades, and timed-out turns.
 */

import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  EmbedBuilder,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  type ButtonInteraction,
  type Message,
  type ModalSubmitInteraction,
  type StringSelectMenuInteraction,
} from "discord.js";
import type { BotContext } from "../../../../core/types.js";
import { buildUniversePlayerEmbed } from "../embeds.js";
import { processTimedOutMatch } from "../match-service.js";
import { ensureFootballUniverseSeeded } from "../prisma-repository.js";
import { attemptClaimSpawn, buildSpawnHint, createSpawnInChannel, runAutoSpawnTick } from "../spawn-service.js";
import type { PlayerTemplateData, SpawnConfigData } from "../types.js";
import { renderCollectionView, renderDexView } from "./club-handlers.js";
import { handleMatchOrCircuitButton, handleMatchSelect } from "./match-handlers.js";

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
      await interaction.reply({ content: "⏱️ This footballer has already been claimed or escaped!", ephemeral: true });
      return true;
    }
    const modal = new ModalBuilder().setCustomId(`fbu:sp:guess:${channelId}`).setTitle("Claim the Footballer!");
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
      await interaction.reply({ content: "Run `/football dex` to browse your own Football Dex!", ephemeral: true });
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
      await interaction.reply({ content: "Run `/football collection` to browse your own cards!", ephemeral: true });
      return true;
    }
    const view = await renderCollectionView(repo, ownerId, Number.parseInt(rawPage ?? "0", 10) || 0, pos);
    await interaction.update({ embeds: [view.embed], components: view.components });
    return true;
  }

  return handleMatchOrCircuitButton(interaction, repo);
}

export async function handleUniverseSelect(interaction: StringSelectMenuInteraction, ctx: BotContext): Promise<boolean> {
  if (!interaction.customId.startsWith("fbu:")) return false;
  const repo = await ensureFootballUniverseSeeded(ctx.prisma);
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
    content: `🎉 **${interaction.user.username}** claimed **${res.data.template.name}**! (\`+${res.data.coinsEarned} Coins\`)`,
    embeds: [buildUniversePlayerEmbed(res.data.template)],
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
  const { spawn, template } = await createSpawnInChannel(repo, guildId, message.channel.id, "STANDARD");
  const embed = new EmbedBuilder()
    .setTitle("⚽ A Footballer Has Appeared!")
    .setColor(0x22c55e)
    .setDescription(`${buildSpawnHint(template, spawn.hintLevel)}\n\nClick **Claim** or use \`/football claim <name>\`!`)
    .setFooter({ text: `Expires in ${cfg.spawnTtlSec}s` });
  const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId(`fbu:sp:open:${message.channel.id}`).setLabel("Claim Player").setEmoji("⚽").setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId(`fbu:sp:hint:${message.channel.id}`).setLabel("Hint").setEmoji("💡").setStyle(ButtonStyle.Secondary),
  );
  await message.channel.send({ embeds: [embed], components: [row] }).catch(() => undefined);
}

/** Builds standard embed + Claim/Hint buttons for any channel spawn. */
export function buildSpawnEmbedAndRow(
  template: PlayerTemplateData,
  ttlSec: number,
  channelId: string,
  footerLabel?: string,
) {
  const embed = new EmbedBuilder()
    .setTitle("⚽ A Footballer Has Appeared!")
    .setColor(0x22c55e)
    .setDescription(`${buildSpawnHint(template, 1)}\n\nClick **Claim** or use \`/football claim <name>\`!`)
    .setFooter({ text: `${footerLabel ? `${footerLabel} • ` : ""}Expires in ${ttlSec}s` });
  const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId(`fbu:sp:open:${channelId}`).setLabel("Claim Player").setEmoji("⚽").setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId(`fbu:sp:hint:${channelId}`).setLabel("Hint").setEmoji("💡").setStyle(ButtonStyle.Secondary),
  );
  return { embeds: [embed], components: [row] };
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
        await ch.send(buildSpawnEmbedAndRow(template, ttlSec, cfg.autoSpawnChannelId, `Auto-Spawn (${cfg.autoSpawnIntervalMin}m)`)).catch(() => undefined);
      });
    } catch (err) {
      console.error("[football:sweeper]", err);
    }
  }, 30_000);
}
