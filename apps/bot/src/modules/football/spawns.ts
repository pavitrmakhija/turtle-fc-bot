import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  type ButtonInteraction,
  type Message,
  type ModalSubmitInteraction,
  type TextChannel,
} from "discord.js";
import { fetchPlayerHighlightGif } from "../../core/tenor-gifs.js";
import type { BotContext } from "../../core/types.js";
import { ensureGuildConfig, ensureUser } from "../../core/user-service.js";
import {
  SPAWN_WEIGHTS,
  doesGuessMatchPlayer,
  rollRandomPlayer,
} from "./catalog.js";
import { buildPlayerCardEmbed, buildSpawnEmbed } from "./embeds.js";
import { recordTaskEvent } from "./tasks.js";

const SPAWN_MESSAGE_THRESHOLD = 14;
const SPAWN_COOLDOWN_SECONDS = 180;
const SPAWN_TTL_SECONDS = 300;

interface ActiveSpawn {
  playerId: number;
  messageId: string;
}

function spawnCounterKey(channelId: string): string {
  return `turtle:spawn:count:${channelId}`;
}

function spawnCooldownKey(channelId: string): string {
  return `turtle:spawn:cd:${channelId}`;
}

function activeSpawnKey(channelId: string): string {
  return `turtle:spawn:active:${channelId}`;
}

/** Spawns a specific footballer into a channel (used by random chat spawns & /fd drop). */
export async function spawnSpecificPlayer(
  channel: TextChannel,
  ctx: BotContext,
  player: Awaited<ReturnType<typeof rollRandomPlayer>>,
  customTitle?: string,
): Promise<boolean> {
  if (!player) return false;

  const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId(`football:spawn:open:${channel.id}`)
      .setLabel("Catch Player!")
      .setEmoji("⚽")
      .setStyle(ButtonStyle.Success),
  );

  const gifUrl = await fetchPlayerHighlightGif(ctx.store, player.name);
  const embed = buildSpawnEmbed(player, gifUrl);
  if (customTitle) embed.setTitle(customTitle);

  const sent = await channel.send({
    embeds: [embed],
    components: [row],
  });

  const payload: ActiveSpawn = { playerId: player.id, messageId: sent.id };
  await ctx.store.set(activeSpawnKey(channel.id), JSON.stringify(payload), SPAWN_TTL_SECONDS);
  await ctx.store.set(spawnCooldownKey(channel.id), "1", SPAWN_COOLDOWN_SECONDS);
  return true;
}

/** Triggers a mystery footballer spawn inside the target text channel. */
export async function triggerChannelSpawn(
  channel: TextChannel,
  ctx: BotContext,
): Promise<boolean> {
  const player = await rollRandomPlayer(ctx.prisma, SPAWN_WEIGHTS);
  return spawnSpecificPlayer(channel, ctx, player);
}

/** Tracks chat activity and spawns FootDex-style mystery cards when thresholds are met. */
export async function handleSpawnMessage(message: Message, ctx: BotContext): Promise<void> {
  if (!message.guild || message.channel.type !== ChannelType.GuildText) return;
  const channelId = message.channel.id;

  const cfg = await ensureGuildConfig(ctx.prisma, message.guild.id);
  if (!cfg.spawnsEnabled) return;
  if (cfg.spawnChannelIds.length > 0 && !cfg.spawnChannelIds.includes(channelId)) return;

  const onCooldown = await ctx.store.get(spawnCooldownKey(channelId));
  if (onCooldown) return;

  const count = await ctx.store.incrWithTtl(spawnCounterKey(channelId), 600);
  if (count < SPAWN_MESSAGE_THRESHOLD) return;

  await ctx.store.del(spawnCounterKey(channelId));
  await triggerChannelSpawn(message.channel, ctx);
}

/** Opens the modal for guessing the spawned footballer's name. */
export async function handleSpawnButton(
  interaction: ButtonInteraction,
  ctx: BotContext,
): Promise<boolean> {
  if (!interaction.customId.startsWith("football:spawn:open:")) return false;
  const channelId = interaction.customId.slice("football:spawn:open:".length);

  const raw = await ctx.store.get(activeSpawnKey(channelId));
  if (!raw) {
    await interaction.reply({ content: "⏱️ This player has already been caught or fled!", ephemeral: true });
    return true;
  }

  const modal = new ModalBuilder()
    .setCustomId(`football:spawn:guess:${channelId}`)
    .setTitle("Catch the Footballer!");

  const input = new TextInputBuilder()
    .setCustomId("player_name")
    .setLabel("Who is this player?")
    .setPlaceholder("e.g. Mbappé, Messi, Van Dijk")
    .setStyle(TextInputStyle.Short)
    .setRequired(true);

  modal.addComponents(new ActionRowBuilder<TextInputBuilder>().addComponents(input));
  await interaction.showModal(modal);
  return true;
}

/** Validates a modal guess and awards the spawned player to the first correct user. */
export async function handleSpawnModal(
  interaction: ModalSubmitInteraction,
  ctx: BotContext,
): Promise<boolean> {
  if (!interaction.customId.startsWith("football:spawn:guess:")) return false;
  const channelId = interaction.customId.slice("football:spawn:guess:".length);
  const guess = interaction.fields.getTextInputValue("player_name");

  const raw = await ctx.store.get(activeSpawnKey(channelId));
  if (!raw) {
    await interaction.reply({ content: "⏱️ Too late! Someone else already caught this player.", ephemeral: true });
    return true;
  }

  const active = JSON.parse(raw) as ActiveSpawn;
  const player = await ctx.prisma.player.findUnique({ where: { id: active.playerId } });
  if (!player) {
    await interaction.reply({ content: "❌ Spawned player no longer exists.", ephemeral: true });
    return true;
  }

  if (!doesGuessMatchPlayer(guess, player)) {
    await interaction.reply({
      content: `❌ **${guess}** isn't right! Check the clues and try again.`,
      ephemeral: true,
    });
    return true;
  }

  // Clear spawn immediately to prevent double-claims.
  await ctx.store.del(activeSpawnKey(channelId));

  await ensureUser(ctx.prisma, interaction.user.id, interaction.user.username);
  await ctx.prisma.$transaction([
    ctx.prisma.userPlayer.create({
      data: {
        userId: interaction.user.id,
        playerId: player.id,
        obtainedVia: "SPAWN",
      },
    }),
    ctx.prisma.user.update({
      where: { id: interaction.user.id },
      data: { coins: { increment: 75 } },
    }),
  ]);
  await recordTaskEvent(ctx.prisma, interaction.user.id, "spawn");

  if (interaction.channel && interaction.channel.type === ChannelType.GuildText) {
    const msg = await interaction.channel.messages.fetch(active.messageId).catch(() => null);
    if (msg) {
      const disabledRow = new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
          .setCustomId(`football:spawn:caught:${channelId}`)
          .setLabel(`Caught by ${interaction.user.username}`)
          .setStyle(ButtonStyle.Secondary)
          .setDisabled(true),
      );
      await msg.edit({ components: [disabledRow] }).catch(() => undefined);
    }
  }

  await interaction.reply({
    content: `🎉 **${interaction.user.username}** caught **${player.name}**! (\`+75 Coins\`)`,
    embeds: [buildPlayerCardEmbed(player, "Added to your club inventory via chat spawn!")],
  });
  return true;
}
