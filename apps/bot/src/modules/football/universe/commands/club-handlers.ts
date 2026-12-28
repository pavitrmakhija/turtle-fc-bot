/**
 * Handlers for /football start, help, club, profile, dex, collection, player, claim.
 */

import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  type ChatInputCommandInteraction,
} from "discord.js";
import { buildCardBoxEmbed, buildPlayerInspectComponents } from "../card-embeds.js";
import { customizeClub, getFootballDex, getOwnedCardViews, startFootballClub } from "../club-service.js";
import {
  buildClubProfileEmbed,
  buildDexEmbed,
} from "../embeds.js";
import type { FootballRepository } from "../repository.js";
import { attemptClaimSpawn, claimDailyGuaranteedPlayer } from "../spawn-service.js";
import { getActiveSquadEvaluation } from "../squad-service.js";
import type { FootballRarity } from "../types.js";
import { respond } from "./reply.js";

/** Renders paginated Football Dex view + Prev/Next buttons. */
export async function renderDexView(
  repo: FootballRepository,
  userId: string,
  page: number,
  filter: {
    mode?: "all" | "owned" | "missing" | undefined;
    rarity?: FootballRarity | undefined;
    league?: string | undefined;
    position?: string | undefined;
  },
) {
  const dex = await getFootballDex(repo, userId, filter);
  const totalPages = Math.max(1, Math.ceil(dex.entries.length / 10));
  const safePage = Math.max(0, Math.min(totalPages - 1, page));
  const embed = buildDexEmbed(dex, safePage);
  if (totalPages <= 1) return { embed, components: [] as ActionRowBuilder<ButtonBuilder>[] };
  const mode = filter.mode ?? "all";
  const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId(`fbu:dex:${userId}:${mode}:${safePage - 1}`).setLabel("◀ Prev").setStyle(ButtonStyle.Secondary).setDisabled(safePage <= 0),
    new ButtonBuilder().setCustomId(`fbu:dex:${userId}:${mode}:${safePage + 1}`).setLabel("Next ▶").setStyle(ButtonStyle.Secondary).setDisabled(safePage >= totalPages - 1),
  );
  return { embed, components: [row] };
}

/** Renders paginated Owned Collection view + Prev/Next buttons. */
export async function renderCollectionView(repo: FootballRepository, userId: string, page: number, pos?: string) {
  const cleanPos = pos && pos !== "ALL" ? pos.toUpperCase() : undefined;
  const cards = (await getOwnedCardViews(repo, userId)).filter((c) => !cleanPos || c.template.primaryPos === cleanPos);
  const totalPages = Math.max(1, Math.ceil(cards.length / 10));
  const safePage = Math.max(0, Math.min(totalPages - 1, page));
  const slice = cards.slice(safePage * 10, safePage * 10 + 10);
  const embed = new EmbedBuilder()
    .setTitle(`🃏 Your Collection (${cards.length} cards)`)
    .setColor(0x22c55e)
    .setDescription(
      slice
        .map((c) => `\`${c.id}\` **${c.template.name}** — \`${c.effectiveOvr} ${c.template.primaryPos}\` R${c.rank} T${c.trainingLevel}${c.reservedReason ? ` 🔒${c.reservedReason}` : ""}`)
        .join("\n") || "*No owned cards match.*",
    )
    .setFooter({ text: `Page ${safePage + 1}/${totalPages} • Inspect via /football player <card_id>` });
  if (totalPages <= 1) return { embed, components: [] as ActionRowBuilder<ButtonBuilder>[] };
  const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId(`fbu:col:${userId}:${cleanPos ?? "ALL"}:${safePage - 1}`).setLabel("◀ Prev").setStyle(ButtonStyle.Secondary).setDisabled(safePage <= 0),
    new ButtonBuilder().setCustomId(`fbu:col:${userId}:${cleanPos ?? "ALL"}:${safePage + 1}`).setLabel("Next ▶").setStyle(ButtonStyle.Secondary).setDisabled(safePage >= totalPages - 1),
  );
  return { embed, components: [row] };
}

export async function handleClubSubcommand(
  sub: string,
  interaction: ChatInputCommandInteraction,
  repo: FootballRepository,
): Promise<void> {
  const userId = interaction.user.id;

  if (sub === "help") {
    const embed = new EmbedBuilder()
      .setTitle("⚽ Football Club Universe — Command Guide")
      .setColor(0x22c55e)
      .setDescription(
        "**Club & Collect (`/football`):** `start`, `club`, `profile`, `dex`, `collection`, `player`, `claim`, `train`, `rankup`, `circuit`, `rewards`, `events`, `leaderboard`\n" +
          "**Squad (`/fsquad`):** `view`, `formation`, `optimize`, `edit`, `tactics`, `save`, `roles`\n" +
          "**Matches (`/fmatch`):** `cpu`, `challenge`, `friendly`, `ranked`, `status`, `tournament`\n" +
          "**Economy (`/fshop`):** `store`, `pack`, `market`, `sell`, `buy`, `trade`\n" +
          "**Admin (`/fadmin`):** `spawn_config`, `drop`, `event_toggle`, `pause`, `logs`",
      )
      .setFooter({ text: "Pure skill & tactics • Earned currency only • Zero card destruction on Breakthrough" });
    await respond(interaction, { embeds: [embed], ephemeral: true });
    return;
  }

  if (sub === "start") {
    const res = await startFootballClub(repo, userId, interaction.user.username, {
      name: interaction.options.getString("name") ?? undefined,
      badge: interaction.options.getString("badge") ?? undefined,
      abbreviation: interaction.options.getString("abbr") ?? undefined,
    });
    if (!res.ok || !res.data) {
      await respond(interaction, { content: `❌ ${res.error}`, ephemeral: true });
      return;
    }
    await respond(interaction,
      `🎉 Welcome to **Football Club Universe**, **${res.data.club.badge} ${res.data.club.name}**!\n` +
        `Received a balanced starter squad (**${res.data.starterCount} players** — 11 starters + 5 subs), \`1,500 Coins\`, \`100 Gems\`, \`25 Rank Tokens\`, and \`300 Training XP\`.\n` +
        `Next: run \`/fsquad view\` or \`/fmatch cpu\`!`,
    );
    return;
  }

  if (sub === "club") {
    const res = await customizeClub(repo, userId, {
      name: interaction.options.getString("name") ?? undefined,
      badge: interaction.options.getString("badge") ?? undefined,
      abbreviation: interaction.options.getString("abbr") ?? undefined,
    });
    if (!res.ok || !res.data) {
      await respond(interaction, { content: `❌ ${res.error}`, ephemeral: true });
      return;
    }
    await respond(interaction, { content: `✅ Updated club to **${res.data.badge} ${res.data.name} [${res.data.abbreviation}]**!`, ephemeral: true });
    return;
  }

  if (sub === "profile") {
    const target = interaction.options.getUser("user") ?? interaction.user;
    const club = await repo.getClub(target.id);
    if (!club) {
      await respond(interaction, { content: target.id === userId ? "❌ Found your club first with `/football start`!" : `❌ **${target.username}** hasn't founded a club yet.`, ephemeral: true });
      return;
    }
    const [wallet, squad, dex, achievements, matches] = await Promise.all([
      repo.getWallet(target.id),
      getActiveSquadEvaluation(repo, target.id),
      getFootballDex(repo, target.id),
      repo.listAchievements(target.id),
      repo.listMatchesForUser(target.id, 3),
    ]);
    await respond(interaction, {
      embeds: [
        buildClubProfileEmbed(
          club,
          wallet,
          squad.data?.startingXiOvr ?? 0,
          squad.data?.chemistry.total ?? 0,
          squad.data?.preset.formation ?? "4-3-3",
          dex.completionPct,
          achievements,
          matches,
        ),
      ],
    });
    return;
  }

  if (sub === "dex") {
    const page = Math.max(0, (interaction.options.getInteger("page") ?? 1) - 1);
    const view = await renderDexView(repo, userId, page, {
      mode: (interaction.options.getString("filter") as "all" | "owned" | "missing") ?? "all",
      rarity: (interaction.options.getString("rarity") as FootballRarity | null) ?? undefined,
      league: interaction.options.getString("league") ?? undefined,
      position: interaction.options.getString("position") ?? undefined,
    });
    await respond(interaction, { embeds: [view.embed], components: view.components, ephemeral: true });
    return;
  }

  if (sub === "collection") {
    const pos = interaction.options.getString("position")?.toUpperCase();
    const page = Math.max(0, (interaction.options.getInteger("page") ?? 1) - 1);
    const view = await renderCollectionView(repo, userId, page, pos);
    await respond(interaction, { embeds: [view.embed], components: view.components, ephemeral: true });
    return;
  }

  if (sub === "player") {
    const query = interaction.options.getString("query", true).trim();
    const qLower = query.toLowerCase();
    const owned = await getOwnedCardViews(repo, userId);
    const matchOwned =
      owned.find((c) => c.id === query || c.templateId === query || c.template.name.toLowerCase() === qLower) ??
      owned.find((c) => c.template.name.toLowerCase().includes(qLower) || c.template.aliases.some((a) => a.includes(qLower)));
    const allTemplates = matchOwned ? [] : await repo.listTemplates();
    const tpl =
      matchOwned?.template ??
      allTemplates.find((t) => t.id === query || t.name.toLowerCase() === qLower) ??
      allTemplates.find((t) => t.name.toLowerCase().includes(qLower) || t.aliases.some((a) => a.includes(qLower)));
    if (!tpl) {
      await respond(interaction, { content: `❌ No player found matching \`${query}\`.`, ephemeral: true });
      return;
    }
    const wallet = await repo.getWallet(userId);
    const embed = buildCardBoxEmbed(tpl, matchOwned);
    const components = buildPlayerInspectComponents(tpl, matchOwned, wallet, "card");
    await respond(interaction, { embeds: [embed], components, ephemeral: true });
    return;
  }

  if (sub === "claim") {
    const guess = interaction.options.getString("guess");
    if (!guess) {
      const daily = await claimDailyGuaranteedPlayer(repo, userId);
      if (!daily.ok || !daily.data) {
        await respond(interaction, { content: `❌ ${daily.error}`, ephemeral: true });
        return;
      }
      const ownedViews = await getOwnedCardViews(repo, userId);
      const ownedView = ownedViews.find((c) => c.id === daily.data!.card.id);
      await respond(interaction, {
        content: `🎁 **Daily Player Claimed!** (\`+150 Coins\`, \`+100 Training XP\`)`,
        embeds: [buildCardBoxEmbed(daily.data.template, ownedView)],
      });
      return;
    }
    const claim = await attemptClaimSpawn(repo, interaction.channelId, userId, guess);
    if (!claim.ok || !claim.data) {
      await respond(interaction, { content: claim.error ?? "❌ Could not claim spawn.", ephemeral: true });
      return;
    }
    const ownedViews = await getOwnedCardViews(repo, userId);
    const ownedView = ownedViews.find((c) => c.id === claim.data!.card.id);
    await respond(interaction, {
      content: `🎉 **${interaction.user.username}** caught **${claim.data.template.name}**! (\`+${claim.data.coinsEarned} Coins\`)`,
      embeds: [buildCardBoxEmbed(claim.data.template, ownedView)],
      components: [
        new ActionRowBuilder<ButtonBuilder>().addComponents(
          new ButtonBuilder().setCustomId(`fbu:sp:done:${claim.data.spawn.id}`).setLabel(`Claimed by ${interaction.user.username}`).setStyle(ButtonStyle.Secondary).setDisabled(true),
        ),
      ],
    });
  }
}
