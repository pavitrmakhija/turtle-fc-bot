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
import { CARDS_EMOJI, creditTuc, debitTuc, econInvDeferred, type EconInvocation, ensureEconomyUser, formatTuc, resolveBetInput, trackChecklist, TUC_EMOJI, updateSafe } from "./helpers.js";

interface HighLowState {
  bet: number;
  hint: number;
  secret: number;
}

/** Shared High-Low starter used by /highlow and `tuc hl <amount>`. */
export async function runHighLow(ctx: BotContext, inv: EconInvocation, rawBet: string) {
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

  const state: HighLowState = {
    bet: parsed.bet,
    hint: crypto.randomInt(5, 96),
    secret: crypto.randomInt(1, 101),
  };
  await ctx.store.set(`econ:hl_state:${inv.user.id}`, JSON.stringify(state), 180);

  const embed = new EmbedBuilder()
    .setTitle("🃏 Higher or Lower?")
    .setColor(0x38bdf8)
    .setDescription(
      `${CARDS_EMOJI} A secret number between **1 and 100** was drawn!\n\n` +
        `🔍 **Hint Number:** **${state.hint}**\n` +
        `${TUC_EMOJI} **Bet:** ${formatTuc(parsed.bet)}  •  Higher/Lower pays **1.8x**, Same pays **5x**!`,
    );

  const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId(`econ:hl:${inv.user.id}:high`).setLabel("Higher (1.8x)").setEmoji("⬆️").setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId(`econ:hl:${inv.user.id}:same`).setLabel("Same (5x)").setEmoji("🎯").setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId(`econ:hl:${inv.user.id}:low`).setLabel("Lower (1.8x)").setEmoji("⬇️").setStyle(ButtonStyle.Danger),
  );
  await inv.reply({ embeds: [embed], components: [row] });
}

export const highlowCommand: SlashCommand = {
  name: "highlow",
  description: "Guess if the hidden number (1–100) is Higher, Lower, or Same (tuc hl)",
  moduleId: "economy",
  toJSON() {
    return new SlashCommandBuilder()
      .setName(this.name)
      .setDescription(this.description)
      .addStringOption((o) => o.setName("amount").setDescription("TUC bet (max 250k)").setRequired(true))
      .toJSON();
  },
  async execute(interaction: ChatInputCommandInteraction, ctx: BotContext) {
    const inv = await econInvDeferred(interaction);
    await runHighLow(ctx, inv, interaction.options.getString("amount", true));
  },
};

/** Handles Higher, Lower, and Same button choices for High-Low. */
export async function handleHighLowButton(interaction: ButtonInteraction, ctx: BotContext): Promise<boolean> {
  if (!interaction.customId.startsWith("econ:hl:")) return false;
  const [, , ownerId, guess] = interaction.customId.split(":");
  if (ownerId !== interaction.user.id) {
    await interaction.reply({ content: "Start your own game with `/highlow <amount>`!", ephemeral: true });
    return true;
  }

  await interaction.deferUpdate();
  const raw = await ctx.store.get(`econ:hl_state:${ownerId}`);
  if (!raw) {
    await interaction.followUp({ content: "⏰ This High-Low game expired or already finished.", ephemeral: true });
    return true;
  }
  await ctx.store.del(`econ:hl_state:${ownerId}`);
  const state = JSON.parse(raw) as HighLowState;

  const won =
    (guess === "high" && state.secret > state.hint) ||
    (guess === "low" && state.secret < state.hint) ||
    (guess === "same" && state.secret === state.hint);
  const mult = guess === "same" ? 5 : 1.8;
  const payout = won ? Math.floor(state.bet * mult) : 0;
  const balance =
    payout > 0
      ? await creditTuc(ctx, ownerId, interaction.user.username, payout)
      : (await ensureEconomyUser(ctx, ownerId, interaction.user.username)).coins;

  trackChecklist(ctx, ownerId, "gamble");
  if (won) trackChecklist(ctx, ownerId, "win_bet");

  const embed = new EmbedBuilder()
    .setTitle(`🃏 Higher or Lower — ${won ? "YOU WON!" : "Wrong Guess!"}`)
    .setColor(won ? 0x22c55e : 0xef4444)
    .setDescription(
      `${CARDS_EMOJI} Hint: **${state.hint}**  •  Secret Number: **${state.secret}**\n` +
        `Your Guess: **${(guess ?? "").toUpperCase()}**  •  ${won ? `Won ${formatTuc(payout)}!` : `Lost ${formatTuc(state.bet)}`}\n` +
        `${TUC_EMOJI} **Balance:** ${formatTuc(balance)}`,
    );
  await updateSafe(interaction, { embeds: [embed], components: [] });
  return true;
}
