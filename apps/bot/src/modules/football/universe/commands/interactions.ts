/**
 * Interactive component routing (spawns modal/button, match buttons, circuit buttons),
 * adaptive chat activity spawns, and background expiration/timeout sweeper.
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
} from "discord.js";
import type { BotContext } from "../../../../core/types.js";
import { buildUniversePlayerEmbed } from "../embeds.js";
import { isFeaturePaused } from "../events-pve-service.js";
import { processTimedOutMatch } from "../match-service.js";
import { ensureFootballUniverseSeeded } from "../prisma-repository.js";
import { attemptClaimSpawn, buildSpawnHint, createSpawnInChannel } from "../spawn-service.js";
import { handleMatchOrCircuitButton } from "./match-handlers.js";

const channelCounts = new Map<string, number>();
const channelCooldowns = new Map<string, number>();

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

  return handleMatchOrCircuitButton(interaction, repo);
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

/** Adaptive activity-based spawn trigger honoring guild channel & frequency limits. */
export async function handleUniverseSpawnMessage(message: Message, ctx: BotContext): Promise<void> {
  if (!message.guild || message.author.bot || message.channel.type !== ChannelType.GuildText) return;
  const repo = await ensureFootballUniverseSeeded(ctx.prisma);
  if (await isFeaturePaused(repo, message.guild.id, "spawns")) return;

  const cfg = await repo.getSpawnConfig(message.guild.id);
  if (!cfg.enabled) return;
  if (cfg.channelIds.length > 0 && !cfg.channelIds.includes(message.channel.id)) return;
  if ((channelCooldowns.get(message.channel.id) ?? 0) > Date.now()) return;

  const nextCount = (channelCounts.get(message.channel.id) ?? 0) + 1;
  if (nextCount < cfg.messagesPerSpawn) {
    channelCounts.set(message.channel.id, nextCount);
    return;
  }
  channelCounts.set(message.channel.id, 0);
  channelCooldowns.set(message.channel.id, Date.now() + cfg.cooldownSec * 1000);

  const { spawn, template } = await createSpawnInChannel(repo, message.guild.id, message.channel.id, "STANDARD");
  const embed = new EmbedBuilder()
    .setTitle("⚽ A Footballer Has Appeared!")
    .setColor(0x22c55e)
    .setDescription(`${buildSpawnHint(template, spawn.hintLevel)}\n\nClick **Claim** or use \`/football claim <name>\`!`)
    .setFooter({ text: `Expires in ${cfg.spawnTtlSec}s` });
  const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId(`fbu:sp:open:${message.channel.id}`).setLabel("Claim Player").setEmoji("⚽").setStyle(ButtonStyle.Success),
  );
  await message.channel.send({ embeds: [embed], components: [row] }).catch(() => undefined);
}

/** Background sweeper for expired market listings, expired trades, and timed-out match turns. */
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
    } catch (err) {
      console.error("[football:sweeper]", err);
    }
  }, 30_000);
}
