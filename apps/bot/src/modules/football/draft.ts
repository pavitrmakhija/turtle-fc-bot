import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  SlashCommandBuilder,
  StringSelectMenuBuilder,
  type ButtonInteraction,
  type StringSelectMenuInteraction,
} from "discord.js";
import type { BotContext, SlashCommand } from "../../core/types.js";
import { ensureUser } from "../../core/user-service.js";
import {
  FORMATIONS,
  MENTALITIES,
  isPlayerEligibleForSlot,
  selectBestEleven,
} from "./catalog.js";
import { buildDraftSquadView } from "./embeds.js";

async function loadOrCreateSquad(ctx: BotContext, userId: string, username: string) {
  const user = await ensureUser(ctx.prisma, userId, username);
  let squad = await ctx.prisma.draftSquad.findUnique({
    where: { userId },
    include: {
      manager: { include: { manager: true } },
      slots: { include: { userPlayer: { include: { player: true } } }, orderBy: { slotIndex: "asc" } },
    },
  });
  if (!squad) {
    squad = await ctx.prisma.draftSquad.create({
      data: { userId, formation: "4-2-3-1", mentality: "Balanced" },
      include: {
        manager: { include: { manager: true } },
        slots: { include: { userPlayer: { include: { player: true } } }, orderBy: { slotIndex: "asc" } },
      },
    });
  }
  return { squad, teamName: user.clubName || `${username} FC` };
}

function buildDraftComponents(userId: string, formation: string, mentality: string) {
  const slots = FORMATIONS[formation] ?? FORMATIONS["4-2-3-1"]!;

  const formationRow = new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
    new StringSelectMenuBuilder()
      .setCustomId(`football:draft:formation:${userId}`)
      .setPlaceholder(`Formation: ${formation}`)
      .addOptions(
        Object.keys(FORMATIONS).map((f) => ({
          label: `Formation ${f}`,
          value: f,
          default: f === formation,
        })),
      ),
  );

  const mentalityRow = new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
    new StringSelectMenuBuilder()
      .setCustomId(`football:draft:mentality:${userId}`)
      .setPlaceholder(`Tactical Style: ${mentality}`)
      .addOptions(
        MENTALITIES.map((m) => ({
          label: `Tactic: ${m}`,
          value: m,
          default: m === mentality,
        })),
      ),
  );

  const slotRow = new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
    new StringSelectMenuBuilder()
      .setCustomId(`football:draft:slot:${userId}`)
      .setPlaceholder("Pick a pitch slot to swap or assign an eligible player...")
      .addOptions(
        slots.map((s) => ({
          label: `Slot ${s.index + 1}: ${s.label} (${s.role})`,
          value: String(s.index),
        })),
      ),
  );

  const buttonRow = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId(`football:draft:autofill:${userId}`)
      .setLabel("Auto-Fill Best XI")
      .setEmoji("⚡")
      .setStyle(ButtonStyle.Success),
    new ButtonBuilder()
      .setCustomId(`football:draft:clear:${userId}`)
      .setLabel("Clear Squad")
      .setStyle(ButtonStyle.Danger),
  );

  return [formationRow, mentalityRow, slotRow, buttonRow];
}

export const draftCommand: SlashCommand = {
  name: "draft",
  description: "Build and view your FC Mobile-style 11-player tactical formation",
  moduleId: "football",
  toJSON() {
    return new SlashCommandBuilder()
      .setName(this.name)
      .setDescription(this.description)
      .toJSON();
  },
  async execute(interaction, ctx) {
    await interaction.deferReply();
    const { squad, teamName } = await loadOrCreateSquad(ctx, interaction.user.id, interaction.user.username);
    const view = buildDraftSquadView(teamName, squad.formation, squad.mentality, squad.slots, squad.manager?.manager);
    const components = buildDraftComponents(interaction.user.id, squad.formation, squad.mentality);
    await interaction.editReply({ embeds: [view.embed], components, files: [view.attachment] });
  },
};

export const teamCommand: SlashCommand = {
  name: "team",
  description: "Inspect your (or another manager's) 11-player tactical formation pitch",
  moduleId: "football",
  toJSON() {
    return new SlashCommandBuilder()
      .setName(this.name)
      .setDescription(this.description)
      .addUserOption((o) => o.setName("user").setDescription("Manager to inspect").setRequired(false))
      .toJSON();
  },
  async execute(interaction, ctx) {
    await interaction.deferReply();
    const target = interaction.options.getUser("user") ?? interaction.user;
    const { squad, teamName } = await loadOrCreateSquad(ctx, target.id, target.username);
    const view = buildDraftSquadView(teamName, squad.formation, squad.mentality, squad.slots, squad.manager?.manager);
    await interaction.editReply({ embeds: [view.embed], files: [view.attachment] });
  },
};

export async function handleDraftButton(
  interaction: ButtonInteraction,
  ctx: BotContext,
): Promise<boolean> {
  if (!interaction.customId.startsWith("football:draft:")) return false;
  const [, , action, ownerId] = interaction.customId.split(":");
  if (ownerId !== interaction.user.id) {
    await interaction.reply({ content: "❌ Run `/draft` to manage your own squad.", ephemeral: true });
    return true;
  }

  await interaction.deferUpdate();
  const { squad } = await loadOrCreateSquad(ctx, ownerId, interaction.user.username);

  if (action === "clear") {
    await ctx.prisma.draftSquadSlot.deleteMany({ where: { squadId: squad.id } });
  } else if (action === "autofill") {
    const owned = await ctx.prisma.userPlayer.findMany({
      where: { userId: ownerId },
      include: { player: true },
    });
    const best = selectBestEleven(owned, squad.formation);
    await ctx.prisma.$transaction(async (tx) => {
      await tx.draftSquadSlot.deleteMany({ where: { squadId: squad.id } });
      if (best.length > 0) {
        await tx.draftSquadSlot.createMany({
          data: best.map(({ slot, card }) => ({
            squadId: squad.id,
            slotIndex: slot.index,
            slotRole: slot.role,
            userPlayerId: card.id,
          })),
        });
      }
    });
  }

  const refreshed = await loadOrCreateSquad(ctx, ownerId, interaction.user.username);
  const view = buildDraftSquadView(
    refreshed.teamName,
    refreshed.squad.formation,
    refreshed.squad.mentality,
    refreshed.squad.slots,
    refreshed.squad.manager?.manager,
  );
  await interaction.editReply({
    embeds: [view.embed],
    components: buildDraftComponents(ownerId, refreshed.squad.formation, refreshed.squad.mentality),
    files: [view.attachment],
  });
  return true;
}

export async function handleDraftSelect(
  interaction: StringSelectMenuInteraction,
  ctx: BotContext,
): Promise<boolean> {
  if (!interaction.customId.startsWith("football:draft:")) return false;
  const parts = interaction.customId.split(":");
  const action = parts[2];
  const ownerId = parts[3];

  if (ownerId !== interaction.user.id) {
    await interaction.reply({ content: "❌ Run `/draft` to manage your own squad.", ephemeral: true });
    return true;
  }

  const { squad } = await loadOrCreateSquad(ctx, ownerId, interaction.user.username);

  if (action === "formation" || action === "mentality") {
    await interaction.deferUpdate();
    if (action === "formation") {
      const nextFormation = interaction.values[0] ?? "4-2-3-1";
      const slotDefs = FORMATIONS[nextFormation] ?? FORMATIONS["4-2-3-1"]!;
      await ctx.prisma.$transaction(async (tx) => {
        await tx.draftSquad.update({ where: { id: squad.id }, data: { formation: nextFormation } });
        for (const existingSlot of squad.slots) {
          const targetDef = slotDefs[existingSlot.slotIndex];
          if (!targetDef || !isPlayerEligibleForSlot(existingSlot.userPlayer.player, targetDef.label)) {
            await tx.draftSquadSlot.delete({ where: { id: existingSlot.id } });
          } else {
            await tx.draftSquadSlot.update({
              where: { id: existingSlot.id },
              data: { slotRole: targetDef.role },
            });
          }
        }
      });
    } else {
      const nextMentality = interaction.values[0] ?? "Balanced";
      await ctx.prisma.draftSquad.update({ where: { id: squad.id }, data: { mentality: nextMentality } });
    }

    const refreshed = await loadOrCreateSquad(ctx, ownerId, interaction.user.username);
    const view = buildDraftSquadView(
      refreshed.teamName,
      refreshed.squad.formation,
      refreshed.squad.mentality,
      refreshed.squad.slots,
      refreshed.squad.manager?.manager,
    );
    await interaction.editReply({
      embeds: [view.embed],
      components: buildDraftComponents(ownerId, refreshed.squad.formation, refreshed.squad.mentality),
      files: [view.attachment],
    });
    return true;
  }

  if (action === "slot") {
    const slotIndex = Number.parseInt(interaction.values[0] ?? "0", 10);
    const slotDef = (FORMATIONS[squad.formation] ?? FORMATIONS["4-2-3-1"]!)[slotIndex];
    if (!slotDef) return true;

    const owned = await ctx.prisma.userPlayer.findMany({
      where: { userId: ownerId },
      include: { player: true },
      orderBy: { player: { overall: "desc" } },
    });

    // Enforce strict eligibility: only players whose exactPos or altPositions match this slot!
    const eligible = owned
      .filter((c) => isPlayerEligibleForSlot(c.player, slotDef.label))
      .slice(0, 25);

    if (eligible.length === 0) {
      await interaction.reply({
        content: `❌ None of your owned players can play **${slotDef.label}** (must have \`${slotDef.label}\` as their primary or alternate position). Open \`/daily\` or \`/trade\`!`,
        ephemeral: true,
      });
      return true;
    }

    const pickMenu = new StringSelectMenuBuilder()
      .setCustomId(`football:draft:pick:${ownerId}:${slotIndex}:${interaction.message.id}`)
      .setPlaceholder(`Choose eligible player for ${slotDef.label}`)
      .addOptions(
        eligible.map((c) => {
          const alts = c.player.altPositions.length > 0 ? ` • Alt: ${c.player.altPositions.join("/")}` : "";
          return {
            label: `${c.player.name} (${c.player.overall} ${c.player.exactPos})`,
            description: `${c.player.club} • ${c.player.playStyle}${alts}`.slice(0, 100),
            value: c.id,
          };
        }),
      );

    await interaction.reply({
      content: `Select an eligible footballer for **${slotDef.label}**:`,
      components: [new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(pickMenu)],
      ephemeral: true,
    });
    return true;
  }

  if (action === "pick") {
    const slotIndex = Number.parseInt(parts[4] ?? "0", 10);
    const panelMsgId = parts[5];
    const userPlayerId = interaction.values[0];
    if (!userPlayerId) return true;

    const slotDef = (FORMATIONS[squad.formation] ?? FORMATIONS["4-2-3-1"]!)[slotIndex];
    if (!slotDef) return true;

    const chosen = await ctx.prisma.userPlayer.findFirst({
      where: { id: userPlayerId, userId: ownerId },
      include: { player: true },
    });
    if (!chosen) {
      await interaction.update({ content: "❌ You no longer own that card.", components: [] });
      return true;
    }

    if (!isPlayerEligibleForSlot(chosen.player, slotDef.label)) {
      await interaction.update({
        content: `❌ **${chosen.player.name}** (${chosen.player.exactPos}) cannot play **${slotDef.label}** because they don't have that alternate position.`,
        components: [],
      });
      return true;
    }

    await ctx.prisma.$transaction(async (tx) => {
      await tx.draftSquadSlot.deleteMany({
        where: {
          squadId: squad.id,
          OR: [{ slotIndex }, { userPlayerId }],
        },
      });
      await tx.draftSquadSlot.create({
        data: {
          squadId: squad.id,
          slotIndex,
          slotRole: slotDef.role,
          userPlayerId,
        },
      });
    });

    const refreshed = await loadOrCreateSquad(ctx, ownerId, interaction.user.username);
    if (panelMsgId && interaction.channel?.isTextBased()) {
      const panelMsg = await interaction.channel.messages.fetch(panelMsgId).catch(() => null);
      if (panelMsg) {
        const view = buildDraftSquadView(
          refreshed.teamName,
          refreshed.squad.formation,
          refreshed.squad.mentality,
          refreshed.squad.slots,
          refreshed.squad.manager?.manager,
        );
        await panelMsg
          .edit({
            embeds: [view.embed],
            components: buildDraftComponents(ownerId, refreshed.squad.formation, refreshed.squad.mentality),
            files: [view.attachment],
          })
          .catch(() => undefined);
      }
    }

    await interaction.update({
      content: `✅ Placed **${chosen.player.name}** into **${slotDef.label}**!`,
      components: [],
    });
    return true;
  }

  return false;
}
