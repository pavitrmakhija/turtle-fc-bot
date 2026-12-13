import { ChannelType, EmbedBuilder, SlashCommandBuilder } from "discord.js";
import type { BotModule, SlashCommand } from "../../core/types.js";
import { ensureUser } from "../../core/user-service.js";
import { searchPlayersForAutocomplete } from "../football/catalog.js";
import { buildPlayerCardEmbed } from "../football/embeds.js";
import { triggerChannelSpawn } from "../football/spawns.js";

const adminCommand: SlashCommand = {
  name: "admin",
  description: "Owner-only administration controls for The Turtle",
  moduleId: "admin",
  toJSON() {
    return new SlashCommandBuilder()
      .setName(this.name)
      .setDescription(this.description)
      .addSubcommand((sub) =>
        sub
          .setName("give")
          .setDescription("Grant any footballer directly to any user")
          .addUserOption((o) => o.setName("user").setDescription("Recipient").setRequired(true))
          .addStringOption((o) =>
            o.setName("player").setDescription("Footballer to grant").setAutocomplete(true).setRequired(true),
          ),
      )
      .addSubcommand((sub) =>
        sub
          .setName("give-manager")
          .setDescription("Grant any manager directly to any user")
          .addUserOption((o) => o.setName("user").setDescription("Recipient").setRequired(true))
          .addStringOption((o) => o.setName("manager").setDescription("Manager name or slug").setRequired(true)),
      )
      .addSubcommand((sub) =>
        sub
          .setName("give-coins")
          .setDescription("Grant Turtle Coins to a user")
          .addUserOption((o) => o.setName("user").setDescription("Recipient").setRequired(true))
          .addIntegerOption((o) => o.setName("amount").setDescription("Coins amount").setMinValue(1).setRequired(true)),
      )
      .addSubcommand((sub) =>
        sub
          .setName("reset-cooldown")
          .setDescription("Reset pack cooldowns for a user")
          .addUserOption((o) => o.setName("user").setDescription("Target user").setRequired(true))
          .addStringOption((o) =>
            o
              .setName("pack")
              .setDescription("Cooldown to reset")
              .addChoices(
                { name: "Daily", value: "daily" },
                { name: "Weekly", value: "weekly" },
                { name: "All", value: "all" },
              )
              .setRequired(true),
          ),
      )
      .addSubcommand((sub) =>
        sub.setName("spawn").setDescription("Force-spawn a mystery footballer in this channel"),
      )
      .addSubcommand((sub) =>
        sub.setName("stats").setDescription("View bot database & server statistics"),
      )
      .toJSON();
  },
  async autocomplete(interaction, ctx) {
    if (interaction.user.id !== ctx.env.ownerId) {
      await interaction.respond([]);
      return;
    }
    const matches = await searchPlayersForAutocomplete(
      ctx.prisma,
      interaction.options.getFocused(),
    );
    await interaction.respond(
      matches.map((p) => ({
        name: `${p.name} (${p.overall} ${p.exactPos} — ${p.club})`,
        value: p.slug,
      })),
    );
  },
  async execute(interaction, ctx) {
    if (interaction.user.id !== ctx.env.ownerId) {
      await interaction.reply({
        content: "🔒 Only the bot owner (`OWNER_ID`) can execute `/admin` commands.",
        ephemeral: true,
      });
      return;
    }

    const sub = interaction.options.getSubcommand(true);

    if (sub === "give") {
      const target = interaction.options.getUser("user", true);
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
        await interaction.reply({ content: `❌ Player \`${query}\` not found in catalog.`, ephemeral: true });
        return;
      }

      await ensureUser(ctx.prisma, target.id, target.username);
      await ctx.prisma.userPlayer.create({
        data: { userId: target.id, playerId: player.id, obtainedVia: "ADMIN" },
      });

      await interaction.reply({
        content: `👑 Granted **${player.name}** to <@${target.id}>.`,
        embeds: [buildPlayerCardEmbed(player, `Granted by owner to ${target.username}`)],
      });
      return;
    }

    if (sub === "give-manager") {
      const target = interaction.options.getUser("user", true);
      const query = interaction.options.getString("manager", true).trim();
      const mgr = await ctx.prisma.manager.findFirst({
        where: {
          OR: [
            { slug: query },
            { name: { equals: query, mode: "insensitive" } },
            { shortName: { equals: query, mode: "insensitive" } },
          ],
        },
      });
      if (!mgr) {
        await interaction.reply({ content: `❌ Manager \`${query}\` not found.`, ephemeral: true });
        return;
      }
      await ensureUser(ctx.prisma, target.id, target.username);
      await ctx.prisma.userManager.upsert({
        where: { userId_managerId: { userId: target.id, managerId: mgr.id } },
        update: {},
        create: { userId: target.id, managerId: mgr.id },
      });
      await interaction.reply(`👑 Granted Manager **${mgr.name}** (+${mgr.chemistryBoost}% Chem) to <@${target.id}>.`);
      return;
    }

    if (sub === "give-coins") {
      const target = interaction.options.getUser("user", true);
      const amount = interaction.options.getInteger("amount", true);
      await ensureUser(ctx.prisma, target.id, target.username);
      const updated = await ctx.prisma.user.update({
        where: { id: target.id },
        data: { coins: { increment: amount } },
      });
      await interaction.reply(`🪙 Granted **+${amount.toLocaleString()} Coins** to <@${target.id}> (Balance: \`${updated.coins.toLocaleString()}\`).`);
      return;
    }

    if (sub === "reset-cooldown") {
      const target = interaction.options.getUser("user", true);
      const pack = interaction.options.getString("pack", true);
      await ensureUser(ctx.prisma, target.id, target.username);

      await ctx.prisma.user.update({
        where: { id: target.id },
        data: {
          ...(pack === "daily" || pack === "all" ? { dailyClaimedAt: null } : {}),
          ...(pack === "weekly" || pack === "all" ? { weeklyClaimedAt: null } : {}),
        },
      });

      await interaction.reply({
        content: `♻️ Reset \`${pack}\` cooldown for **${target.username}**.`,
        ephemeral: true,
      });
      return;
    }

    if (sub === "spawn") {
      if (!interaction.channel || interaction.channel.type !== ChannelType.GuildText) {
        await interaction.reply({ content: "❌ Run this in a server text channel.", ephemeral: true });
        return;
      }
      const ok = await triggerChannelSpawn(interaction.channel, ctx);
      await interaction.reply({
        content: ok ? "⚽ Spawned a mystery footballer!" : "❌ No players in database to spawn.",
        ephemeral: true,
      });
      return;
    }

    if (sub === "stats") {
      const [users, cards, duels, catalog] = await Promise.all([
        ctx.prisma.user.count(),
        ctx.prisma.userPlayer.count(),
        ctx.prisma.duelMatch.count(),
        ctx.prisma.player.count(),
      ]);

      const embed = new EmbedBuilder()
        .setTitle("🐢 The Turtle — Owner Stats")
        .setColor(0x9b59b6)
        .addFields(
          { name: "Guilds", value: String(ctx.client.guilds.cache.size), inline: true },
          { name: "Users", value: String(users), inline: true },
          { name: "Catalog Players", value: String(catalog), inline: true },
          { name: "Owned Cards", value: String(cards), inline: true },
          { name: "Duels Simulated", value: String(duels), inline: true },
        );

      await interaction.reply({ embeds: [embed], ephemeral: true });
    }
  },
};

export const adminModule: BotModule = {
  id: "admin",
  name: "👑 Owner Admin",
  description: "Owner-ID locked administration utilities",
  commands: [adminCommand],
};
