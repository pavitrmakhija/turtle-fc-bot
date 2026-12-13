import { EmbedBuilder, SlashCommandBuilder } from "discord.js";
import type { BotContext, SlashCommand } from "../../core/types.js";
import { ensureUser } from "../../core/user-service.js";

export const managerCommand: SlashCommand = {
  name: "manager",
  description: "View, collect, and equip Managers with signature tactics",
  moduleId: "football",
  toJSON() {
    return new SlashCommandBuilder()
      .setName(this.name)
      .setDescription(this.description)
      .addSubcommand((sub) =>
        sub.setName("list").setDescription("View managers you own"),
      )
      .addSubcommand((sub) =>
        sub
          .setName("equip")
          .setDescription("Equip an owned manager to your /draft squad")
          .addStringOption((o) =>
            o.setName("name").setDescription("Manager name").setAutocomplete(true).setRequired(true),
          ),
      )
      .addSubcommand((sub) =>
        sub.setName("catalog").setDescription("Browse all 30 Managers & their signature tactics"),
      )
      .toJSON();
  },
  async autocomplete(interaction, ctx) {
    const focused = interaction.options.getFocused().trim();
    const owned = await ctx.prisma.userManager.findMany({
      where: {
        userId: interaction.user.id,
        ...(focused
          ? {
              manager: {
                OR: [
                  { name: { contains: focused, mode: "insensitive" } },
                  { tacticName: { contains: focused, mode: "insensitive" } },
                ],
              },
            }
          : {}),
      },
      include: { manager: true },
      take: 25,
    });
    await interaction.respond(
      owned.map((om) => ({
        name: `${om.manager.name} — ${om.manager.tacticName} (+${om.manager.chemistryBoost}% Chem)`,
        value: om.manager.slug,
      })),
    );
  },
  async execute(interaction, ctx) {
    const sub = interaction.options.getSubcommand(true);
    await ensureUser(ctx.prisma, interaction.user.id, interaction.user.username);

    if (sub === "list") {
      const owned = await ctx.prisma.userManager.findMany({
        where: { userId: interaction.user.id },
        include: { manager: true },
        orderBy: { manager: { overall: "desc" } },
      });

      const lines =
        owned.length > 0
          ? owned.map((om) => {
              const m = om.manager;
              return `👔 **${m.name}** (\`${m.overall}\`) — *${m.tacticName}* • \`${m.preferredFormation}\` • +${m.chemistryBoost}% Chem`;
            })
          : ["*You don't own any Managers yet. Open `/daily` or `/weekly` packs to pull Managers!*"];

      const embed = new EmbedBuilder()
        .setTitle(`${interaction.user.username}'s Managers (${owned.length})`)
        .setColor(0x38bdf8)
        .setDescription(lines.join("\n"));

      await interaction.reply({ embeds: [embed] });
      return;
    }

    if (sub === "catalog") {
      const all = await ctx.prisma.manager.findMany({
        orderBy: [{ overall: "desc" }, { name: "asc" }],
      });
      const lines = all.map(
        (m) => `**${m.name}** (\`${m.overall}\`) — *${m.tacticName}* • \`${m.preferredFormation}\` • +${m.chemistryBoost}%`,
      );
      const embed = new EmbedBuilder()
        .setTitle(`Managers & Signature Tactics (${all.length})`)
        .setColor(0x22c55e)
        .setDescription(lines.join("\n"));
      await interaction.reply({ embeds: [embed] });
      return;
    }

    if (sub === "equip") {
      const query = interaction.options.getString("name", true).trim();
      const owned = await ctx.prisma.userManager.findFirst({
        where: {
          userId: interaction.user.id,
          manager: {
            OR: [
              { slug: query },
              { name: { equals: query, mode: "insensitive" } },
              { shortName: { equals: query, mode: "insensitive" } },
            ],
          },
        },
        include: { manager: true },
      });

      if (!owned) {
        await interaction.reply({
          content: `❌ You don't own manager \`${query}\`. Open \`/daily\` or \`/weekly\` packs or check \`/manager list\`!`,
          ephemeral: true,
        });
        return;
      }

      await ctx.prisma.draftSquad.upsert({
        where: { userId: interaction.user.id },
        update: { userManagerId: owned.id },
        create: {
          userId: interaction.user.id,
          formation: owned.manager.preferredFormation,
          mentality: owned.manager.mentality,
          userManagerId: owned.id,
        },
      });

      await interaction.reply(
        `👔 Equipped **${owned.manager.name}** — *${owned.manager.tacticName}* (+${owned.manager.chemistryBoost}% Chem)! Check \`/team\` or \`/draft\`.`,
      );
    }
  },
};
