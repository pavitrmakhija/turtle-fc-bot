/**
 * Interactive handlers & autocomplete for `/football player`:
 * live search bar recommendations, Rank Up, Training, and Deep Overview buttons/menus.
 */

import type {
  ApplicationCommandOptionChoiceData,
  AutocompleteInteraction,
  ButtonInteraction,
  StringSelectMenuInteraction,
} from "discord.js";
import {
  buildCardBoxEmbed,
  buildDeepOverviewEmbed,
  buildPlayerInspectComponents,
} from "../card-embeds.js";
import { computeEffectiveCard, getTemplateById, getTemplateCatalog } from "../catalog-data.js";
import { getOwnedCardViews } from "../club-service.js";
import {
  applyAttributeTraining,
  performGuaranteedRankUp,
} from "../progression-service.js";
import type { FootballRepository } from "../repository.js";
import type { OwnedCardView, PlayerTemplateData, TrainingFocus } from "../types.js";

function normalizeSearch(s: string): string {
  return s
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .replace(/ø/g, "o")
    .replace(/ł/g, "l")
    .replace(/đ/g, "d")
    .toLowerCase()
    .trim();
}

/** Builds up to 25 `/football player` autocomplete recommendations (owned cards first, then Season 01 catalog). */
export async function buildPlayerAutocompleteChoices(
  repo: FootballRepository,
  userId: string,
  rawQuery: string,
): Promise<Array<ApplicationCommandOptionChoiceData<string>>> {
  const q = normalizeSearch(rawQuery);
  const owned = await getOwnedCardViews(repo, userId);
  const catalog = getTemplateCatalog();
  const choices: Array<ApplicationCommandOptionChoiceData<string>> = [];
  const usedValues = new Set<string>();

  const matches = (t: PlayerTemplateData, id?: string) => {
    if (!q) return true;
    return (
      normalizeSearch(t.name).includes(q) ||
      normalizeSearch(t.club).includes(q) ||
      t.id.toLowerCase().includes(q) ||
      (id ? id.toLowerCase().includes(q) : false) ||
      t.aliases.some((a) => normalizeSearch(a).includes(q))
    );
  };

  for (const c of owned) {
    if (!matches(c.template, c.id)) continue;
    if (usedValues.has(c.id)) continue;
    usedValues.add(c.id);
    const label = `★ Owned • ${c.effectiveOvr} ${c.template.primaryPos} • ${c.template.name} [${c.template.category}] R${c.rank} T${c.trainingLevel}`;
    choices.push({ name: label.slice(0, 100), value: c.id });
    if (choices.length >= 12 && q.length === 0) break;
    if (choices.length >= 25) return choices;
  }

  const sortedCatalog = [...catalog].sort((a, b) => b.baseOvr - a.baseOvr);
  for (const t of sortedCatalog) {
    if (!matches(t)) continue;
    if (usedValues.has(t.id)) continue;
    usedValues.add(t.id);
    const label = `${t.baseOvr} ${t.primaryPos} • ${t.name} (${t.club}) [${t.category}]`;
    choices.push({ name: label.slice(0, 100), value: t.id });
    if (choices.length >= 25) break;
  }
  return choices;
}

export async function handlePlayerAutocomplete(
  interaction: AutocompleteInteraction,
  repo: FootballRepository,
): Promise<void> {
  const focused = interaction.options.getFocused(true);
  if (focused.name !== "query") return;
  const choices = await buildPlayerAutocompleteChoices(repo, interaction.user.id, String(focused.value ?? ""));
  await interaction.respond(choices).catch(() => undefined);
}

async function resolveInspectTarget(
  repo: FootballRepository,
  callerUserId: string,
  targetId: string,
): Promise<{ tpl: PlayerTemplateData; owned?: OwnedCardView | undefined } | null> {
  const ownedCard = await repo.getOwnedCard(targetId);
  if (ownedCard) {
    const tpl = (await repo.getTemplate(ownedCard.templateId)) ?? getTemplateById(ownedCard.templateId);
    if (!tpl) return null;
    const { effectiveOvr, effectiveStats } = computeEffectiveCard(tpl, ownedCard);
    return { tpl, owned: { ...ownedCard, template: tpl, effectiveOvr, effectiveStats } };
  }
  const callerOwned = (await getOwnedCardViews(repo, callerUserId)).find((c) => c.templateId === targetId);
  if (callerOwned) return { tpl: callerOwned.template, owned: callerOwned };
  const tpl = (await repo.getTemplate(targetId)) ?? getTemplateById(targetId);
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
    const walletUser = resolved.owned?.ownerId ?? userId;
    const wallet = await repo.getWallet(walletUser);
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

  const ownedBefore = await repo.getOwnedCard(cardId);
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
