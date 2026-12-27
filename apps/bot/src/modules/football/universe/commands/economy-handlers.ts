/**
 * Handlers for /football store, pack, rewards, market, sell, buy, and trade.
 */

import { EmbedBuilder, type ChatInputCommandInteraction } from "discord.js";
import { PACK_CATALOG, STORE_BUNDLES } from "../balance.js";
import { claimDexMilestones } from "../club-service.js";
import {
  buyMarketCard,
  buyStoreBundle,
  claimFootballObjective,
  confirmDirectTrade,
  createDirectTrade,
  formatPackOdds,
  getMarketMedianPrice,
  listCardOnMarket,
  openStorePack,
} from "../economy-service.js";
import { buildTradeSummaryEmbed } from "../embeds.js";
import { isFeaturePaused } from "../events-pve-service.js";
import type { FootballRepository } from "../repository.js";
import { respond } from "./reply.js";

export async function handleEconomySubcommand(
  sub: string,
  interaction: ChatInputCommandInteraction,
  repo: FootballRepository,
): Promise<void> {
  const userId = interaction.user.id;
  const guildId = interaction.guildId ?? "dm";

  if (sub === "store") {
    const buyItem = interaction.options.getString("buy_item");
    if (buyItem) {
      const res = await buyStoreBundle(repo, userId, buyItem);
      if (!res.ok || !res.data) {
        await respond(interaction,{ content: `❌ ${res.error}`, ephemeral: true });
        return;
      }
      await respond(interaction,{ content: `🛍️ Purchased **${res.data.bundleName}**!${res.data.badgeUnlocked ? ` Unlocked badge: ${res.data.badgeUnlocked}` : ""}`, ephemeral: true });
      return;
    }
    const packLines = PACK_CATALOG.map((p) => `**${p.name}** (\`${p.id}\`) — ${p.cost.amount} ${p.cost.resource} • ${p.cardCount} cards\n> Odds: ${formatPackOdds(p)}`);
    const bundleLines = STORE_BUNDLES.map((b) => `**${b.name}** (\`${b.id}\`) — ${b.cost.amount} ${b.cost.resource}`);
    const embed = new EmbedBuilder()
      .setTitle("🏪 Football Store (Earned Resources Only)")
      .setColor(0xfacc15)
      .addFields(
        { name: "Player Packs (`/fshop pack`)", value: packLines.join("\n").slice(0, 1020), inline: false },
        { name: "Guaranteed Bundles (`/fshop store buy_item`)", value: bundleLines.join("\n"), inline: false },
      )
      .setFooter({ text: "No real-money gambling • Exact probabilities disclosed above" });
    await respond(interaction,{ embeds: [embed], ephemeral: true });
    return;
  }

  if (sub === "pack") {
    const type = interaction.options.getString("type", true);
    const count = interaction.options.getInteger("count") ?? 1;
    const res = await openStorePack(repo, userId, type, count);
    if (!res.ok || !res.data) {
      await respond(interaction,{ content: `❌ ${res.error}`, ephemeral: true });
      return;
    }
    const lines = res.data.pulled.map((p, i) => `\`${i + 1}.\` **${p.name}** — \`${p.baseOvr} ${p.primaryPos}\` • ${p.rarity}`);
    const embed = new EmbedBuilder()
      .setTitle(`🎁 Opened ${count}× ${res.data.pack.name}!`)
      .setColor(0x38bdf8)
      .setDescription(lines.join("\n"))
      .setFooter({ text: `Spent ${res.data.costPaid} ${res.data.pack.cost.resource} • Cards added to your club & Dex!` });
    await respond(interaction,{ embeds: [embed] });
    return;
  }

  if (sub === "rewards") {
    const kind = interaction.options.getString("claim");
    if (kind === "dex") {
      const claimed = await claimDexMilestones(repo, userId);
      await respond(interaction,{
        content: claimed.length > 0 ? `🎉 Claimed Dex milestones: **${claimed.join(", ")}**!` : "No new Dex milestones ready yet — keep discovering players!",
        ephemeral: true,
      });
      return;
    }
    if (kind === "daily_training" || kind === "first_match_day" || kind === "weekly_grind") {
      const res = await claimFootballObjective(repo, userId, kind);
      await respond(interaction,{
        content: res.ok && res.data ? `🎉 Claimed **${res.data.label}**!` : `❌ ${res.error}`,
        ephemeral: true,
      });
      return;
    }
    await respond(interaction,{
      content: "Pick a reward using `/football rewards claim:<dex | daily_training | first_match_day | weekly_grind>`!",
      ephemeral: true,
    });
    return;
  }

  if (sub === "market") {
    const tplId = interaction.options.getString("template_id") ?? undefined;
    const posFilter = interaction.options.getString("position")?.trim().toUpperCase();
    const rarityFilter = interaction.options.getString("rarity")?.trim().toUpperCase();
    const listings = await repo.listMarketListings({ status: "ACTIVE", templateId: tplId });
    let medianLine = "";
    if (tplId) {
      const med = await getMarketMedianPrice(repo, tplId);
      medianLine = med.medianPrice !== null
        ? `\nMedian sale (${med.salesCount} sales): \`${med.medianPrice} Coins\``
        : `\nMedian sale: *Insufficient genuine sales (${med.salesCount}/3)*`;
    }
    const templates = new Map((await repo.listTemplates()).map((t) => [t.id, t]));
    const filtered = listings.filter((l) => {
      const t = templates.get(l.templateId);
      if (!t) return !posFilter && !rarityFilter;
      if (posFilter && t.primaryPos.toUpperCase() !== posFilter) return false;
      if (rarityFilter && t.rarity !== rarityFilter) return false;
      return true;
    });
    const lines = filtered.slice(0, 12).map((l) => {
      const t = templates.get(l.templateId);
      return `\`${l.id}\` **${t?.name ?? l.templateId}** (\`${t?.baseOvr ?? "?"} ${t?.primaryPos ?? ""}\` ${t?.rarity ?? ""}) — \`${l.priceCoins} Coins\``;
    });
    const embed = new EmbedBuilder()
      .setTitle("🛒 Player Market (Fixed-Price • 5% Fee)")
      .setColor(0x22c55e)
      .setDescription((lines.join("\n") || "*No active listings match right now.*") + medianLine)
      .setFooter({ text: "Buy with /fshop buy <listing_id> • List with /fshop sell" });
    await respond(interaction,{ embeds: [embed] });
    return;
  }

  if (sub === "sell") {
    if (await isFeaturePaused(repo, guildId, "market")) {
      await respond(interaction,{ content: "⏸️ Market is temporarily paused by server admins.", ephemeral: true });
      return;
    }
    const cancelId = interaction.options.getString("cancel_listing_id");
    if (cancelId) {
      const res = await repo.cancelListingAtomic(cancelId, userId);
      await respond(interaction,{ content: res.ok ? `✅ Cancelled listing \`${cancelId}\` and released your card.` : `❌ ${res.error}`, ephemeral: true });
      return;
    }
    const cardId = interaction.options.getString("card_id");
    const price = interaction.options.getInteger("price");
    if (!cardId || !price) {
      await respond(interaction,{ content: "❌ Provide `card_id` and `price` (or `cancel_listing_id`).", ephemeral: true });
      return;
    }
    const res = await listCardOnMarket(repo, userId, cardId, price);
    await respond(interaction,{
      content: res.ok && res.data ? `🏷️ Listed card \`${cardId}\` for \`${price} Coins\` (Listing ID: \`${res.data.id}\`). Card is reserved until sold/cancelled/expired.` : `❌ ${res.error}`,
      ephemeral: true,
    });
    return;
  }

  if (sub === "buy") {
    if (await isFeaturePaused(repo, guildId, "market")) {
      await respond(interaction,{ content: "⏸️ Market is temporarily paused by server admins.", ephemeral: true });
      return;
    }
    const listingId = interaction.options.getString("listing_id", true).trim();
    const res = await buyMarketCard(repo, listingId, userId);
    await respond(interaction,{
      content: res.ok && res.data
        ? `✅ Bought listing \`${listingId}\`! Seller received \`${res.data.netProceeds} Coins\` (fee: \`${res.data.fee}\`).`
        : `❌ ${res.error}`,
      ephemeral: true,
    });
    return;
  }

  if (sub === "trade") {
    if (await isFeaturePaused(repo, guildId, "trade")) {
      await respond(interaction,{ content: "⏸️ Trading is temporarily paused by server admins.", ephemeral: true });
      return;
    }
    const action = interaction.options.getString("action", true);
    const tradeId = interaction.options.getString("trade_id") ?? "";
    if (action === "create") {
      const target = interaction.options.getUser("user");
      if (!target) {
        await respond(interaction,{ content: "❌ Pick a `user` to trade with.", ephemeral: true });
        return;
      }
      const res = await createDirectTrade(repo, guildId, userId, target.id);
      if (!res.ok || !res.data) {
        await respond(interaction,{ content: `❌ ${res.error}`, ephemeral: true });
        return;
      }
      await respond(interaction,{ content: `<@${target.id}>, new trade opened!`, embeds: [buildTradeSummaryEmbed(res.data)] });
      return;
    }
    if (!tradeId) {
      await respond(interaction,{ content: "❌ Provide `trade_id`.", ephemeral: true });
      return;
    }
    if (action === "view") {
      const t = await repo.getTrade(tradeId);
      await respond(interaction,t ? { embeds: [buildTradeSummaryEmbed(t)], ephemeral: true } : { content: "❌ Trade not found.", ephemeral: true });
      return;
    }
    if (action === "cancel") {
      const res = await repo.cancelTradeAtomic(tradeId, userId);
      await respond(interaction,{ content: res.ok ? `🗑️ Cancelled trade \`${tradeId}\`.` : `❌ ${res.error}`, ephemeral: true });
      return;
    }
    if (action === "confirm") {
      const res = await confirmDirectTrade(repo, tradeId, userId);
      if (!res.ok || !res.data) {
        await respond(interaction,{ content: `❌ ${res.error}`, ephemeral: true });
        return;
      }
      await respond(interaction,{
        content: res.data.executed ? "🎉 **Trade executed atomically!**" : "✅ Confirmed — waiting for the other manager to confirm.",
        embeds: [buildTradeSummaryEmbed(res.data.trade)],
      });
      return;
    }
    const cardId = interaction.options.getString("card_id") ?? undefined;
    const amount = interaction.options.getInteger("amount") ?? undefined;
    const patch =
      action === "add_card" ? { addCardId: cardId }
        : action === "remove_card" ? { removeCardId: cardId }
          : action === "set_coins" ? { coins: amount }
            : { rankTokens: amount };
    const res = await repo.modifyTradeAtomic(tradeId, userId, patch);
    if (!res.ok || !res.data) {
      await respond(interaction,{ content: `❌ ${res.error}`, ephemeral: true });
      return;
    }
    await respond(interaction,{ content: "✏️ Trade updated — **both confirmations reset**.", embeds: [buildTradeSummaryEmbed(res.data)] });
  }
}
