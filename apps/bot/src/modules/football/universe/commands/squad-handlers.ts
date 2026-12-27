/**
 * Handlers for /football squad *, /football train, and /football rankup.
 */

import { AttachmentBuilder, EmbedBuilder, type ChatInputCommandInteraction } from "discord.js";
import { buildSquadEmbed } from "../embeds.js";
import {
  applyAttributeTraining,
  performBreakthroughTraining,
  performGuaranteedRankUp,
  previewAttributeTraining,
  previewRankUp,
} from "../progression-service.js";
import { renderUniversePitchPng } from "../renderer.js";
import type { FootballRepository } from "../repository.js";
import {
  autoBuildSquadSlots,
  getActiveSquadEvaluation,
  updateActiveSquad,
} from "../squad-service.js";
import { getOwnedCardViews } from "../club-service.js";
import { posToRoleGroup } from "../catalog-data.js";
import type {
  AttackingWidth,
  BuildUpStyle,
  DefensiveApproach,
  DefensiveLine,
  TeamMentality,
  TrainingFocus,
} from "../types.js";
import { respond } from "./reply.js";

export async function handleSquadGroup(
  sub: string,
  interaction: ChatInputCommandInteraction,
  repo: FootballRepository,
): Promise<void> {
  const userId = interaction.user.id;
  const club = await repo.getClub(userId);
  if (!club) {
    await respond(interaction,{ content: "❌ Found a club first with `/football start`!", ephemeral: true });
    return;
  }

  if (sub === "view") {
    const ev = await getActiveSquadEvaluation(repo, userId);
    if (!ev.ok || !ev.data) {
      await respond(interaction,{ content: `❌ ${ev.error}`, ephemeral: true });
      return;
    }
    const png = renderUniversePitchPng(club.name, ev.data);
    const embed = buildSquadEmbed(`${club.badge} ${club.name}`, ev.data, Boolean(png));
    await respond(interaction,png ? { embeds: [embed], files: [new AttachmentBuilder(png, { name: "squad.png" })] } : { embeds: [embed] });
    return;
  }

  if (sub === "formation") {
    const shape = interaction.options.getString("shape", true);
    const views = await getOwnedCardViews(repo, userId);
    const slots = autoBuildSquadSlots(views, shape, "TACTICAL_FIT");
    const res = await updateActiveSquad(repo, userId, { formation: shape, slots });
    if (!res.ok || !res.data) {
      await respond(interaction,{ content: `❌ ${res.error}`, ephemeral: true });
      return;
    }
    await respond(interaction,{ embeds: [buildSquadEmbed(`${club.badge} ${club.name}`, res.data, false)] });
    return;
  }

  if (sub === "optimize") {
    const mode = interaction.options.getString("mode", true) as "OVR" | "TACTICAL_FIT";
    const cur = await getActiveSquadEvaluation(repo, userId);
    if (!cur.ok || !cur.data) {
      await respond(interaction,{ content: `❌ ${cur.error}`, ephemeral: true });
      return;
    }
    const views = await getOwnedCardViews(repo, userId);
    const slots = autoBuildSquadSlots(views, cur.data.preset.formation, mode);
    const res = await updateActiveSquad(repo, userId, { slots });
    if (!res.ok || !res.data) {
      await respond(interaction,{ content: `❌ ${res.error}`, ephemeral: true });
      return;
    }
    await respond(interaction,{ content: `⚡ Auto-built for **${mode === "OVR" ? "Max OVR" : "Tactical Fit"}**!`, embeds: [buildSquadEmbed(`${club.badge} ${club.name}`, res.data, false)] });
    return;
  }

  if (sub === "edit") {
    const slotIdx = interaction.options.getInteger("slot", true);
    const cardId = interaction.options.getString("card_id", true).trim();
    const cur = await getActiveSquadEvaluation(repo, userId);
    const card = (await getOwnedCardViews(repo, userId)).find((c) => c.id === cardId);
    if (!cur.ok || !cur.data || !card) {
      await respond(interaction,{ content: "❌ Invalid squad or owned card ID.", ephemeral: true });
      return;
    }
    const nextSlots = cur.data.preset.slots.filter((s) => s.slotIndex !== slotIdx && s.ownedCardId !== card.id);
    nextSlots.push({
      slotIndex: slotIdx,
      slotLabel: slotIdx < 11 ? `S${slotIdx}` : `SUB${slotIdx - 10}`,
      roleGroup: posToRoleGroup(card.template.primaryPos),
      ownedCardId: card.id,
    });
    const res = await updateActiveSquad(repo, userId, { slots: nextSlots });
    if (!res.ok || !res.data) {
      await respond(interaction,{ content: `❌ ${res.error}`, ephemeral: true });
      return;
    }
    await respond(interaction,{ content: `✅ Placed **${card.template.name}** into slot \`${slotIdx}\`.`, embeds: [buildSquadEmbed(`${club.badge} ${club.name}`, res.data, false)], ephemeral: true });
    return;
  }

  if (sub === "tactics") {
    const res = await updateActiveSquad(repo, userId, {
      ...(interaction.options.getString("mentality") ? { mentality: interaction.options.getString("mentality") as TeamMentality } : {}),
      ...(interaction.options.getString("buildup") ? { buildUp: interaction.options.getString("buildup") as BuildUpStyle } : {}),
      ...(interaction.options.getString("defense") ? { defensiveApproach: interaction.options.getString("defense") as DefensiveApproach } : {}),
      ...(interaction.options.getString("width") ? { width: interaction.options.getString("width") as AttackingWidth } : {}),
      ...(interaction.options.getString("line") ? { defensiveLine: interaction.options.getString("line") as DefensiveLine } : {}),
    });
    if (!res.ok || !res.data) {
      await respond(interaction,{ content: `❌ ${res.error}`, ephemeral: true });
      return;
    }
    await respond(interaction,{ content: "✅ Tactics updated!", embeds: [buildSquadEmbed(`${club.badge} ${club.name}`, res.data, false)], ephemeral: true });
    return;
  }

  if (sub === "save") {
    const slotNumber = interaction.options.getInteger("slot", true);
    const name = interaction.options.getString("name") ?? `Preset ${slotNumber}`;
    const res = await updateActiveSquad(repo, userId, { slotNumber, name });
    if (!res.ok || !res.data) {
      await respond(interaction,{ content: `❌ ${res.error}`, ephemeral: true });
      return;
    }
    await respond(interaction,{ content: `💾 Saved & activated squad preset **#${slotNumber} — ${res.data.preset.name}**.`, ephemeral: true });
    return;
  }

  if (sub === "roles") {
    const owned = await getOwnedCardViews(repo, userId);
    const ids = new Set(owned.map((c) => c.id));
    const cap = interaction.options.getString("captain")?.trim();
    const pen = interaction.options.getString("penalty")?.trim();
    const fk = interaction.options.getString("freekick")?.trim();
    const cor = interaction.options.getString("corner")?.trim();
    for (const id of [cap, pen, fk, cor]) {
      if (id && !ids.has(id)) {
        await respond(interaction,{ content: `❌ Card \`${id}\` is not in your club.`, ephemeral: true });
        return;
      }
    }
    const res = await updateActiveSquad(repo, userId, {
      ...(cap ? { captainCardId: cap } : {}),
      ...(pen ? { penaltyCardId: pen } : {}),
      ...(fk ? { freeKickCardId: fk } : {}),
      ...(cor ? { cornerCardId: cor } : {}),
    });
    if (!res.ok || !res.data) {
      await respond(interaction,{ content: `❌ ${res.error}`, ephemeral: true });
      return;
    }
    const p = res.data.preset;
    await respond(interaction,{
      content: `👑 Updated roles — Captain: \`${p.captainCardId ?? "—"}\` • Pen: \`${p.penaltyCardId ?? "—"}\` • FK: \`${p.freeKickCardId ?? "—"}\` • Corner: \`${p.cornerCardId ?? "—"}\``,
      ephemeral: true,
    });
  }
}

export async function handleTrainAndRankup(
  sub: "train" | "rankup",
  interaction: ChatInputCommandInteraction,
  repo: FootballRepository,
): Promise<void> {
  const userId = interaction.user.id;
  const cardId = interaction.options.getString("card_id", true).trim();

  if (sub === "train") {
    const focus = interaction.options.getString("focus", true) as TrainingFocus;
    const confirm = interaction.options.getBoolean("confirm") ?? false;
    if (!confirm) {
      const prev = await previewAttributeTraining(repo, userId, cardId, focus);
      if (!prev.ok || !prev.data) {
        await respond(interaction,{ content: `❌ ${prev.error}`, ephemeral: true });
        return;
      }
      const p = prev.data;
      const embed = new EmbedBuilder()
        .setTitle(`📈 Training Preview — ${p.playerName} (${focus})`)
        .setColor(0x38bdf8)
        .setDescription(
          `Level: \`${p.currentLevel} → ${p.currentLevel + 1}\` (Rank cap: \`${p.maxLevelForRank}\`)\n` +
            `Cost: \`${p.cost.trainingXp} Training XP\` + \`${p.cost.coins} Coins\`\n` +
            `OVR: \`${p.ovrBefore} → ${p.ovrAfter}\` • Gain: \`+${p.gain}\` **${focus}**\n` +
            `Run again with \`confirm: true\` to apply!`,
        );
      await respond(interaction,{ embeds: [embed], ephemeral: true });
      return;
    }
    const res = await applyAttributeTraining(repo, userId, cardId, focus);
    if (!res.ok || !res.data) {
      await respond(interaction,{ content: `❌ ${res.error}`, ephemeral: true });
      return;
    }
    await respond(interaction,{ content: `✅ Trained **${res.data.preview.playerName}** in **${focus}** (\`+${res.data.preview.gain}\`)! Lv.\`${res.data.card.trainingLevel}\` • OVR \`${res.data.preview.ovrAfter}\`.` });
    return;
  }

  const mode = interaction.options.getString("mode") ?? "preview";
  if (mode === "preview") {
    const prev = await previewRankUp(repo, userId, cardId);
    if (!prev.ok || !prev.data) {
      await respond(interaction,{ content: `❌ ${prev.error}`, ephemeral: true });
      return;
    }
    const p = prev.data;
    const embed = new EmbedBuilder()
      .setTitle(`⬆️ Rank-Up Preview — ${p.playerName} (${p.currentRank} → ${p.nextRank} ${p.nextRankName})`)
      .setColor(0xfacc15)
      .addFields(
        { name: "Guaranteed Upgrade", value: `\`${p.guaranteedCost.rankTokens} Tokens\` + \`${p.guaranteedCost.coins} Coins\`\nDuplicates available: \`${p.duplicateDiscountAvailable}\` (halves cost)`, inline: false },
        { name: "Breakthrough Training (Non-Destructive!)", value: `\`${p.breakthroughCost.rankTokens} Tokens\` + \`${p.breakthroughCost.coins} Coins\`\nSuccess chance: **${Math.round(p.breakthroughCost.successChance * 100)}%** • Pity: \`${p.breakthroughCost.pityCurrent}/${p.breakthroughCost.pityThreshold}\`${p.breakthroughCost.guaranteedByPity ? " (**GUARANTEED NEXT!**)" : ""}`, inline: false },
      );
    await respond(interaction,{ embeds: [embed], ephemeral: true });
    return;
  }

  if (mode === "guaranteed") {
    const dupId = interaction.options.getString("duplicate_id") ?? undefined;
    const res = await performGuaranteedRankUp(repo, userId, cardId, dupId);
    if (!res.ok || !res.data) {
      await respond(interaction,{ content: `❌ ${res.error}`, ephemeral: true });
      return;
    }
    await respond(interaction,{ content: `⬆️ Ranked up to **${res.data.rankName} (Rank ${res.data.card.rank})**! New OVR: \`${res.data.newOvr}\`${res.data.usedDuplicate ? " *(duplicate exchanged)*" : ""}.` });
    return;
  }

  const bt = await performBreakthroughTraining(repo, userId, cardId);
  if (!bt.ok || !bt.data) {
    await respond(interaction,{ content: `❌ ${bt.error}`, ephemeral: true });
    return;
  }
  await respond(interaction,{
    content: bt.data.succeeded
      ? `🌟 **BREAKTHROUGH SUCCESS!** Ranked up to **${bt.data.rankName}** (\`${bt.data.newOvr} OVR\`)${bt.data.guaranteedByPity ? " *(Guaranteed by Pity!)*" : ""}!`
      : `🛡️ Breakthrough attempt failed — **your card is completely safe!** Pity progress: \`${bt.data.pityCurrent}/${bt.data.pityThreshold}\`.`,
  });
}
