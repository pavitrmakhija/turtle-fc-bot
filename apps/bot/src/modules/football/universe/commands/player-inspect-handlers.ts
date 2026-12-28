/**
 * Interactive handlers for `/football player` Rank Up, Training, and Deep Overview buttons/menus.
 */

import type { ButtonInteraction, StringSelectMenuInteraction } from "discord.js";
import {
  buildCardBoxEmbed,
  buildDeepOverviewEmbed,
  buildPlayerInspectComponents,
} from "../card-embeds.js";
import { getOwnedCardViews } from "../club-service.js";
import {
  applyAttributeTraining,
  performGuaranteedRankUp,
} from "../progression-service.js";
import type { FootballRepository } from "../repository.js";
import type { OwnedCardView, PlayerTemplateData, TrainingFocus } from "../types.js";

async function resolveInspectTarget(
  repo: FootballRepository,
  userId: string,
  targetId: string,
): Promise<{ tpl: PlayerTemplateData; owned?: OwnedCardView | undefined } | null> {
  const ownedList = await getOwnedCardViews(repo, userId);
  const owned = ownedList.find((c) => c.id === targetId || c.templateId === targetId);
  if (owned) return { tpl: owned.template, owned };
  const tpl = await repo.getTemplate(targetId);
  return tpl ? { tpl, owned: undefined } : null;
}

export async function handlePlayerInspectButton(
  interaction: ButtonInteraction,
  repo: FootballRepository,
): Promise<boolean> {
  if (!interaction.customId.startsWith("fbu:p:")) return false;
  const [, , action, targetId, rawMode] = interaction.customId.split(":");
  const userId = interaction.user.id;
  if (!targetId) return true;

  if (action === "deep" || action === "card") {
    const resolved = await resolveInspectTarget(repo, userId, targetId);
    if (!resolved) {
      await interaction.reply({ content: "❌ Card no longer exists.", ephemeral: true });
      return true;
    }
    const viewMode = action === "deep" ? "deep" : "card";
    const wallet = await repo.getWallet(userId);
    const embed =
      viewMode === "deep"
        ? buildDeepOverviewEmbed(resolved.tpl, resolved.owned)
        : buildCardBoxEmbed(resolved.tpl, resolved.owned);
    const components = buildPlayerInspectComponents(resolved.tpl, resolved.owned, wallet, viewMode);
    await interaction.update({ embeds: [embed], components });
    return true;
  }

  const viewMode = rawMode === "deep" ? "deep" : "card";
  const resolved = await resolveInspectTarget(repo, userId, targetId);
  if (!resolved?.owned || resolved.owned.ownerId !== userId) {
    await interaction.reply({ content: "🔒 Only the card owner can rank up or train this player.", ephemeral: true });
    return true;
  }

  if (action === "rank") {
    const res = await performGuaranteedRankUp(repo, userId, resolved.owned.id);
    if (!res.ok || !res.data) {
      await interaction.reply({ content: `❌ ${res.error}`, ephemeral: true });
      return true;
    }
    const [fresh, wallet] = await Promise.all([
      resolveInspectTarget(repo, userId, resolved.owned.id),
      repo.getWallet(userId),
    ]);
    if (!fresh) return true;
    const embed =
      viewMode === "deep"
        ? buildDeepOverviewEmbed(fresh.tpl, fresh.owned)
        : buildCardBoxEmbed(fresh.tpl, fresh.owned);
    const components = buildPlayerInspectComponents(fresh.tpl, fresh.owned, wallet, viewMode);
    await interaction.update({ embeds: [embed], components });
    await interaction.followUp({
      content: `⬆️ Ranked up **${fresh.tpl.name}** to **${res.data.rankName}** (\`OVR ${res.data.newOvr}\`, all active stats \`+${res.data.card.rank}\`)!`,
      ephemeral: true,
    });
    return true;
  }

  if (action === "train") {
    if (resolved.tpl.primaryPos === "GK") {
      const res = await applyAttributeTraining(repo, userId, resolved.owned.id, "GOALKEEPING");
      if (!res.ok || !res.data) {
        await interaction.reply({ content: `❌ ${res.error}`, ephemeral: true });
        return true;
      }
      const [fresh, wallet] = await Promise.all([
        resolveInspectTarget(repo, userId, resolved.owned.id),
        repo.getWallet(userId),
      ]);
      if (!fresh) return true;
      const embed =
        viewMode === "deep"
          ? buildDeepOverviewEmbed(fresh.tpl, fresh.owned)
          : buildCardBoxEmbed(fresh.tpl, fresh.owned);
      const components = buildPlayerInspectComponents(fresh.tpl, fresh.owned, wallet, viewMode);
      await interaction.update({ embeds: [embed], components });
      await interaction.followUp({
        content: `💪 Trained **${fresh.tpl.name}** (**GOALKEEPING** \`+${res.data.preview.gain}\`) • Training Lv.\`${res.data.card.trainingLevel}\`!`,
        ephemeral: true,
      });
      return true;
    }

    const wallet = await repo.getWallet(userId);
    const components = buildPlayerInspectComponents(resolved.tpl, resolved.owned, wallet, viewMode, true);
    await interaction.update({ components });
    return true;
  }

  return false;
}

export async function handlePlayerInspectSelect(
  interaction: StringSelectMenuInteraction,
  repo: FootballRepository,
): Promise<boolean> {
  if (!interaction.customId.startsWith("fbu:p:trainsel:")) return false;
  const [, , , cardId, rawMode] = interaction.customId.split(":");
  const userId = interaction.user.id;
  const focus = interaction.values[0] as TrainingFocus | undefined;
  if (!cardId || !focus) return true;

  const ownedBefore = (await getOwnedCardViews(repo, userId)).find((c) => c.id === cardId);
  if (!ownedBefore || ownedBefore.ownerId !== userId) {
    await interaction.reply({ content: "🔒 Only the card owner can train this player.", ephemeral: true });
    return true;
  }

  const res = await applyAttributeTraining(repo, userId, cardId, focus);
  if (!res.ok || !res.data) {
    await interaction.reply({ content: `❌ ${res.error}`, ephemeral: true });
    return true;
  }

  const [fresh, wallet] = await Promise.all([
    resolveInspectTarget(repo, userId, cardId),
    repo.getWallet(userId),
  ]);
  if (!fresh) return true;
  const viewMode = rawMode === "deep" ? "deep" : "card";
  const embed =
    viewMode === "deep"
      ? buildDeepOverviewEmbed(fresh.tpl, fresh.owned)
      : buildCardBoxEmbed(fresh.tpl, fresh.owned);
  const components = buildPlayerInspectComponents(fresh.tpl, fresh.owned, wallet, viewMode);
  await interaction.update({ embeds: [embed], components });
  await interaction.followUp({
    content: `💪 Trained **${fresh.tpl.name}** (**${focus}** \`+${res.data.preview.gain}\`) • Training Lv.\`${res.data.card.trainingLevel}\` (\`OVR ${res.data.preview.ovrBefore} -> ${res.data.preview.ovrAfter}\`)!`,
    ephemeral: true,
  });
  return true;
}
