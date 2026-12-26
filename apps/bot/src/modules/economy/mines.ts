import crypto from "node:crypto";
import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  SlashCommandBuilder,
  type ButtonInteraction,
  type ChatInputCommandInteraction,
} from "discord.js";
import type { BotContext, SlashCommand } from "../../core/types.js";
import { COIN_BUTTON_EMOJI, creditTuc, debitTuc, econInvDeferred, type EconInvocation, ensureEconomyUser, formatTuc, GEM_BUTTON_EMOJI, GEM_EMOJI, resolveBetInput, trackChecklist, TUC_EMOJI, updateSafe } from "./helpers.js";

const GRID_SIZE = 16;

interface MinesState {
  bet: number;
  bombs: number[];
  opened: number[];
}

/** Computes progressive Mines multiplier with 97% RTP combinatorial odds. */
export function computeMinesMultiplier(openedSafe: number, bombCount: number): number {
  if (openedSafe <= 0) return 1;
  let prob = 1;
  for (let i = 0; i < openedSafe; i++) {
    prob *= (GRID_SIZE - bombCount - i) / (GRID_SIZE - i);
  }
  const fairMult = (0.97 / prob);
  return Math.max(1.05, Math.floor(fairMult * 100) / 100);
}

function buildMinesComponents(ownerId: string, state: MinesState, revealedAll: boolean) {
  const bombSet = new Set(state.bombs);
  const openedSet = new Set(state.opened);
  const rows: ActionRowBuilder<ButtonBuilder>[] = [];

  for (let r = 0; r < 4; r++) {
    const row = new ActionRowBuilder<ButtonBuilder>();
    for (let c = 0; c < 4; c++) {
      const idx = r * 4 + c;
      const isBomb = bombSet.has(idx);
      const isOpen = openedSet.has(idx);

      let emoji: string | typeof GEM_BUTTON_EMOJI = "⬜";
      let style = ButtonStyle.Secondary;
      if (isOpen && !isBomb) {
        emoji = GEM_BUTTON_EMOJI;
        style = ButtonStyle.Success;
      } else if (revealedAll && isBomb) {
        emoji = "💣";
        style = isOpen ? ButtonStyle.Danger : ButtonStyle.Secondary;
      } else if (revealedAll) {
        emoji = "🔹";
      }

      row.addComponents(
        new ButtonBuilder()
          .setCustomId(`econ:mines:${ownerId}:pick:${idx}`)
          .setEmoji(emoji)
          .setStyle(style)
          .setDisabled(revealedAll || isOpen),
      );
    }
    rows.push(row);
  }

  if (!revealedAll) {
    const mult = computeMinesMultiplier(state.opened.length, state.bombs.length);
    const cashVal = Math.floor(state.bet * mult);
    rows.push(
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
          .setCustomId(`econ:mines:${ownerId}:cash`)
          .setLabel(state.opened.length > 0 ? `Cash Out ${cashVal.toLocaleString()} TUC (${mult}x)` : "Pick a Tile First")
          .setEmoji(COIN_BUTTON_EMOJI)
          .setStyle(state.opened.length > 0 ? ButtonStyle.Primary : ButtonStyle.Secondary)
          .setDisabled(state.opened.length === 0),
      ),
    );
  }
  return rows;
}

/** Shared Mines starter used by /mines and `tuc mines <amount> [bombs]`. */
export async function runMines(ctx: BotContext, inv: EconInvocation, rawBet: string, rawBombs = 4) {
  const user = await ensureEconomyUser(ctx, inv.user.id, inv.user.username);
  const parsed = resolveBetInput(rawBet, user.coins);
  if (!parsed.ok) {
    await inv.reply({ content: `❌ ${parsed.error}` });
    return;
  }

  const debit = await debitTuc(ctx, inv.user.id, inv.user.username, parsed.bet);
  if (!debit.ok) {
    await inv.reply({ content: `❌ Insufficient balance (${formatTuc(debit.balance)}).` });
    return;
  }

  const bombCount = Math.min(10, Math.max(3, rawBombs));
  const pool = Array.from({ length: GRID_SIZE }, (_, i) => i);
  const bombs: number[] = [];
  for (let i = 0; i < bombCount; i++) {
    const pick = crypto.randomInt(0, pool.length);
    bombs.push(pool.splice(pick, 1)[0]!);
  }

  const state: MinesState = { bet: parsed.bet, bombs, opened: [] };
  await ctx.store.set(`econ:mines_state:${inv.user.id}`, JSON.stringify(state), 300);

  const embed = new EmbedBuilder()
    .setTitle(`💣 TUC Mines (${bombCount} Bombs)`)
    .setColor(0x38bdf8)
    .setDescription(`Bet: ${formatTuc(parsed.bet)}  •  Multiplier: **1.00x**\nTap safe tiles for ${GEM_EMOJI}, or Cash Out anytime!`);

  await inv.reply({ embeds: [embed], components: buildMinesComponents(inv.user.id, state, false) });
}

export const minesCommand: SlashCommand = {
  name: "mines",
  description: "Clear safe gems on a 4x4 grid while avoiding bombs (tuc mines)",
  moduleId: "economy",
  toJSON() {
    return new SlashCommandBuilder()
      .setName(this.name)
      .setDescription(this.description)
      .addStringOption((o) => o.setName("amount").setDescription("TUC bet (e.g. 500, 10k, all — max 250k)").setRequired(true))
      .addIntegerOption((o) =>
        o.setName("bombs").setDescription("Number of hidden bombs (3–10, default 4)").setMinValue(3).setMaxValue(10).setRequired(false),
      )
      .toJSON();
  },
  async execute(interaction: ChatInputCommandInteraction, ctx: BotContext) {
    const inv = await econInvDeferred(interaction);
    await runMines(
      ctx,
      inv,
      interaction.options.getString("amount", true),
      interaction.options.getInteger("bombs") ?? 4,
    );
  },
};

/** Handles tile reveals and cash-outs for TUC Mines. */
export async function handleMinesButton(interaction: ButtonInteraction, ctx: BotContext): Promise<boolean> {
  if (!interaction.customId.startsWith("econ:mines:")) return false;
  const [, , ownerId, action, arg] = interaction.customId.split(":");
  if (ownerId !== interaction.user.id) {
    await interaction.reply({ content: "Start your own board with `/mines <amount>`!", ephemeral: true });
    return true;
  }

  await interaction.deferUpdate();
  const raw = await ctx.store.get(`econ:mines_state:${ownerId}`);
  if (!raw) {
    await interaction.followUp({ content: "⏰ This Mines game has expired or already ended.", ephemeral: true });
    return true;
  }
  await ctx.store.del(`econ:mines_state:${ownerId}`);
  const state = JSON.parse(raw) as MinesState;

  if (action === "cash") {
    const mult = computeMinesMultiplier(state.opened.length, state.bombs.length);
    const payout = Math.floor(state.bet * mult);
    const balance = await creditTuc(ctx, ownerId, interaction.user.username, payout);
    trackChecklist(ctx, ownerId, "gamble");
    trackChecklist(ctx, ownerId, "win_bet");

    const embed = new EmbedBuilder()
      .setTitle(`💰 Mines Cashed Out! (${mult}x)`)
      .setColor(0x22c55e)
      .setDescription(`${GEM_EMOJI} Bet: ${formatTuc(state.bet)}  •  Won: ${formatTuc(payout)}\n${TUC_EMOJI} **Balance:** ${formatTuc(balance)}`);
    await updateSafe(interaction, { embeds: [embed], components: buildMinesComponents(ownerId, state, true) });
    return true;
  }

  const tileIdx = Number.parseInt(arg ?? "-1", 10);
  if (tileIdx < 0 || tileIdx >= GRID_SIZE || state.opened.includes(tileIdx)) {
    await ctx.store.set(`econ:mines_state:${ownerId}`, JSON.stringify(state), 300);
    return true;
  }

  state.opened.push(tileIdx);
  if (state.bombs.includes(tileIdx)) {
    const balance = (await ensureEconomyUser(ctx, ownerId, interaction.user.username)).coins;
    trackChecklist(ctx, ownerId, "gamble");

    const embed = new EmbedBuilder()
      .setTitle("💥 BOOM! You Hit a Mine!")
      .setColor(0xef4444)
      .setDescription(`Lost ${formatTuc(state.bet)}!\n${TUC_EMOJI} **Balance:** ${formatTuc(balance)}`);
    await updateSafe(interaction, { embeds: [embed], components: buildMinesComponents(ownerId, state, true) });
    return true;
  }

  const safeRemaining = GRID_SIZE - state.bombs.length - state.opened.length;
  const mult = computeMinesMultiplier(state.opened.length, state.bombs.length);
  if (safeRemaining <= 0) {
    const payout = Math.floor(state.bet * mult);
    const balance = await creditTuc(ctx, ownerId, interaction.user.username, payout);
    trackChecklist(ctx, ownerId, "gamble");
    trackChecklist(ctx, ownerId, "win_bet");

    const embed = new EmbedBuilder()
      .setTitle(`🏆 FULL BOARD CLEAR! (${mult}x)`)
      .setColor(0xfacc15)
      .setDescription(`${GEM_EMOJI} Won ${formatTuc(payout)}!\n${TUC_EMOJI} **Balance:** ${formatTuc(balance)}`);
    await updateSafe(interaction, { embeds: [embed], components: buildMinesComponents(ownerId, state, true) });
    return true;
  }

  await ctx.store.set(`econ:mines_state:${ownerId}`, JSON.stringify(state), 300);
  const embed = new EmbedBuilder()
    .setTitle(`💣 TUC Mines (${state.bombs.length} Bombs)`)
    .setColor(0x22c55e)
    .setDescription(
      `${GEM_EMOJI} Safe Tiles: **${state.opened.length}**  •  Live Multiplier: **${mult}x**\n` +
        `Potential Payout: ${formatTuc(Math.floor(state.bet * mult))}`,
    );
  await updateSafe(interaction, { embeds: [embed], components: buildMinesComponents(ownerId, state, false) });
  return true;
}
