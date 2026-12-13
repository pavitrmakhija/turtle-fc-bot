import { EmbedBuilder, type ChatInputCommandInteraction } from "discord.js";
import type { Position } from "@turtle/database";
import type { BotContext } from "../../../core/types.js";
import { ensureUser } from "../../../core/user-service.js";
import { computeCompletionStats } from "../completion.js";
import { formatOwnedCardLine } from "./fd-helpers.js";

export async function handleFdCompare(interaction: ChatInputCommandInteraction, ctx: BotContext) {
  const other = interaction.options.getUser("user", true);
  if (other.id === interaction.user.id) {
    await interaction.reply({ content: "❌ Choose another user to compare against.", ephemeral: true });
    return;
  }

  const [allPlayers, mine, theirs] = await Promise.all([
    ctx.prisma.player.findMany({ select: { id: true, name: true, overall: true } }),
    ctx.prisma.userPlayer.findMany({ where: { userId: interaction.user.id }, select: { playerId: true } }),
    ctx.prisma.userPlayer.findMany({ where: { userId: other.id }, select: { playerId: true } }),
  ]);

  const mySet = new Set(mine.map((c) => c.playerId));
  const theirSet = new Set(theirs.map((c) => c.playerId));
  const shared = [...mySet].filter((id) => theirSet.has(id)).length;
  const onlyMine = [...mySet].filter((id) => !theirSet.has(id)).length;
  const onlyTheirs = [...theirSet].filter((id) => !mySet.has(id)).length;

  const total = Math.max(1, allPlayers.length);
  const myPct = ((mySet.size / total) * 100).toFixed(1);
  const theirPct = ((theirSet.size / total) * 100).toFixed(1);

  const embed = new EmbedBuilder()
    .setTitle(`Collection Compare: ${interaction.user.username} vs ${other.username}`)
    .setColor(0x38bdf8)
    .addFields(
      { name: interaction.user.username, value: `\`${mySet.size}/${total}\` unique (${myPct}%)\n\`${mine.length}\` total cards`, inline: true },
      { name: other.username, value: `\`${theirSet.size}/${total}\` unique (${theirPct}%)\n\`${theirs.length}\` total cards`, inline: true },
      { name: "Overlap", value: `Shared: \`${shared}\` • Only You: \`${onlyMine}\` • Only Them: \`${onlyTheirs}\``, inline: false },
    );

  await interaction.reply({ embeds: [embed] });
}

export async function handleFdDuplicate(interaction: ChatInputCommandInteraction, ctx: BotContext) {
  const target = interaction.options.getUser("user") ?? interaction.user;
  const cards = await ctx.prisma.userPlayer.findMany({
    where: { userId: target.id },
    include: { player: true },
  });

  const counts = new Map<number, { name: string; overall: number; pos: string; count: number }>();
  for (const c of cards) {
    const prev = counts.get(c.playerId) ?? {
      name: c.player.name,
      overall: c.player.overall,
      pos: c.player.exactPos,
      count: 0,
    };
    prev.count += 1;
    counts.set(c.playerId, prev);
  }

  const dupes = Array.from(counts.values())
    .filter((d) => d.count > 1)
    .sort((a, b) => b.count - a.count || b.overall - a.overall)
    .slice(0, 15);

  const embed = new EmbedBuilder()
    .setTitle(`${target.username}'s Top Duplicates`)
    .setColor(0xf97316)
    .setDescription(
      dupes.length > 0
        ? dupes.map((d, i) => `\`${i + 1}.\` **${d.name}** (\`${d.overall} ${d.pos}\`) — **${d.count}x**`).join("\n")
        : "*No duplicate players yet!*",
    )
    .setFooter({ text: "Use /quicksell or /trade to turn duplicates into Coins or new stars" });

  await interaction.reply({ embeds: [embed] });
}

export async function handleFdCollection(interaction: ChatInputCommandInteraction, ctx: BotContext) {
  const target = interaction.options.getUser("user") ?? interaction.user;
  const query = interaction.options.getString("player", true).trim();

  const player = await ctx.prisma.player.findFirst({
    where: {
      OR: [
        { slug: query },
        { name: { equals: query, mode: "insensitive" } },
        { shortName: { equals: query, mode: "insensitive" } },
      ],
    },
  });
  if (!player) {
    await interaction.reply({ content: `❌ Player \`${query}\` not found.`, ephemeral: true });
    return;
  }

  const copies = await ctx.prisma.userPlayer.findMany({
    where: { userId: target.id, playerId: player.id },
    include: { player: true, squadSlot: true },
    orderBy: [{ upgradeLevel: "desc" }, { obtainedAt: "desc" }],
  });

  const lines =
    copies.length > 0
      ? copies.map((c, i) => {
          const ts = Math.floor(c.obtainedAt.getTime() / 1000);
          return `${formatOwnedCardLine(c, `\`${i + 1}.\` `)} • <t:${ts}:d> (${c.obtainedVia})`;
        })
      : [`*${target.username} doesn't own any copies of **${player.name}** yet.*`];

  const embed = new EmbedBuilder()
    .setTitle(`${target.username}'s ${player.name} Collection (${copies.length})`)
    .setColor(0x22c55e)
    .setDescription(lines.join("\n"));

  await interaction.reply({ embeds: [embed] });
}

export async function handleFdCount(interaction: ChatInputCommandInteraction, ctx: BotContext) {
  const target = interaction.options.getUser("user") ?? interaction.user;
  const position = (interaction.options.getString("position") as Position | null) ?? undefined;
  const cards = await ctx.prisma.userPlayer.findMany({
    where: { userId: target.id, ...(position ? { player: { position } } : {}) },
    select: { playerId: true, isFavorite: true },
  });
  const unique = new Set(cards.map((c) => c.playerId)).size;
  const favs = cards.filter((c) => c.isFavorite).length;
  const label = position ? ` (${position})` : "";

  await interaction.reply(
    `📊 **${target.username}** has **${cards.length}** total cards${label} (**${unique}** unique, **${favs}** favorited).`,
  );
}

export async function handleFdRankings(interaction: ChatInputCommandInteraction, ctx: BotContext) {
  const position = (interaction.options.getString("position") as Position | null) ?? undefined;
  const club = interaction.options.getString("club")?.trim() || undefined;

  const top = await ctx.prisma.player.findMany({
    where: {
      ...(position ? { position } : {}),
      ...(club ? { club: { contains: club, mode: "insensitive" } } : {}),
    },
    orderBy: [{ overall: "desc" }, { name: "asc" }],
    take: 15,
  });

  const embed = new EmbedBuilder()
    .setTitle("Top Ranked Footballers")
    .setColor(0xfacc15)
    .setDescription(
      top.length > 0
        ? top.map((p, i) => `\`${i + 1}.\` **${p.name}** — \`${p.overall} ${p.exactPos}\` • ${p.club} • *${p.playStyle}*`).join("\n")
        : "*No players match those filters.*",
    );

  await interaction.reply({ embeds: [embed] });
}

export async function handleFdCompletion(interaction: ChatInputCommandInteraction, ctx: BotContext) {
  const target = interaction.options.getUser("user") ?? interaction.user;
  await ensureUser(ctx.prisma, target.id, target.username);
  const [allPlayers, userCards] = await Promise.all([
    ctx.prisma.player.findMany({ select: { id: true, name: true, position: true, club: true, overall: true } }),
    ctx.prisma.userPlayer.findMany({ where: { userId: target.id }, select: { playerId: true } }),
  ]);
  const stats = computeCompletionStats(allPlayers, userCards.map((c) => c.playerId), userCards.length);

  const embed = new EmbedBuilder()
    .setTitle(`${target.username}'s Collection Completion`)
    .setColor(0x22c55e)
    .setDescription(`**${stats.uniqueOwned} / ${stats.totalCatalog}** unique players (**${stats.pct}%**) • ${stats.totalCopies} total cards`)
    .addFields({
      name: "Top Missing",
      value: stats.missingSample.join("\n") || "🎉 100% Complete!",
    });

  await interaction.reply({ embeds: [embed] });
}
