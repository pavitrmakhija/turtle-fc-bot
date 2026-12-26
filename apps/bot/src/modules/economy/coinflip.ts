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
import {
  COIN_BUTTON_EMOJI,
  creditTuc,
  debitTuc,
  econInvDeferred,
  type EconInvocation,
  type EditableReply,
  ensureEconomyUser,
  FLIP_EMOJI,
  formatTuc,
  resolveBetInput,
  trackChecklist,
  TUC_EMOJI,
  TUC_NAME,
  updateSafe,
} from "./helpers.js";

export type CoinSide = "heads" | "tails";

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Flips a fair coin cryptographically (50/50 heads or tails). */
export function flipCoin(): CoinSide {
  return crypto.randomInt(0, 2) === 0 ? "heads" : "tails";
}

async function animateCoinflip(
  ctx: BotContext,
  userId: string,
  username: string,
  rawBet: string,
  side: CoinSide,
  sendFrame: (payload: {
    content?: string;
    embeds: EmbedBuilder[];
    components: ActionRowBuilder<ButtonBuilder>[];
  }) => Promise<EditableReply | unknown>,
) {
  const user = await ensureEconomyUser(ctx, userId, username);
  const parsed = resolveBetInput(rawBet, user.coins);
  if (!parsed.ok) return { error: parsed.error };

  const debit = await debitTuc(ctx, userId, username, parsed.bet);
  if (!debit.ok) return { error: `Insufficient balance (${formatTuc(debit.balance)}).` };

  const result = flipCoin();
  const won = result === side;
  const payout = won ? parsed.bet * 2 : 0;
  const newBalance = won ? await creditTuc(ctx, userId, username, payout) : debit.balance;

  trackChecklist(ctx, userId, "gamble");
  if (won) trackChecklist(ctx, userId, "win_bet");

  const makeRow = (disabled: boolean) =>
    new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder()
        .setCustomId(`econ:cf:${userId}:${parsed.bet}:${side}`)
        .setLabel(`Flip Again (${parsed.bet.toLocaleString()} ${side.toUpperCase()})`)
        .setEmoji(COIN_BUTTON_EMOJI)
        .setStyle(ButtonStyle.Primary)
        .setDisabled(disabled),
    );

  const spinningEmbed = new EmbedBuilder()
    .setTitle("🪙 Coinflip — Flipping...")
    .setColor(0xfacc15)
    .setDescription(
      `${FLIP_EMOJI} **${username}** tossed ${formatTuc(parsed.bet)} on **${side.toUpperCase()}**!\n` +
        "The coin spins in mid-air...",
    );

  const sent = (await sendFrame({
    content: "",
    embeds: [spinningEmbed],
    components: [makeRow(true)],
  })) as EditableReply | undefined;

  await sleep(1300);

  const finalEmbed = new EmbedBuilder()
    .setTitle(`🪙 Coinflip — ${won ? "YOU WON!" : "You Lost!"}`)
    .setColor(won ? 0x22c55e : 0xef4444)
    .setDescription(
      `${FLIP_EMOJI} Picked: **${side.toUpperCase()}**  •  Landed: **${result.toUpperCase()}**\n` +
        `Wager: ${formatTuc(parsed.bet)}  •  ${won ? `Won: ${formatTuc(payout)} (+${parsed.bet.toLocaleString()} ${TUC_NAME})` : `Lost ${formatTuc(parsed.bet)}`}\n` +
        `${TUC_EMOJI} **Balance:** ${formatTuc(newBalance)}`,
    );

  if (sent && typeof sent.edit === "function") {
    await sent.edit({ embeds: [finalEmbed], components: [makeRow(false)] }).catch(() => undefined);
  }
  return { ok: true as const };
}

/** Shared animated coinflip entry used by /coinflip, `t cf`, and `tuc cf`. */
export async function runCoinflip(ctx: BotContext, inv: EconInvocation, rawBet: string, side: CoinSide = "heads") {
  const res = await animateCoinflip(ctx, inv.user.id, inv.user.username, rawBet, side, (p) => inv.reply(p));
  if ("error" in res) {
    await inv.reply({ content: `❌ ${res.error}` });
  }
}

export const coinflipCommand: SlashCommand = {
  name: "coinflip",
  description: "Bet TUC on a 50/50 animated Heads or Tails coinflip (t cf)",
  moduleId: "economy",
  toJSON() {
    return new SlashCommandBuilder()
      .setName(this.name)
      .setDescription(this.description)
      .addStringOption((o) => o.setName("amount").setDescription("TUC bet (e.g. 500, 10k, all — max 250k)").setRequired(true))
      .addStringOption((o) =>
        o
          .setName("side")
          .setDescription("Heads or Tails (defaults to Heads)")
          .addChoices({ name: "Heads", value: "heads" }, { name: "Tails", value: "tails" })
          .setRequired(false),
      )
      .toJSON();
  },
  async execute(interaction: ChatInputCommandInteraction, ctx: BotContext) {
    const rawBet = interaction.options.getString("amount", true);
    const side = (interaction.options.getString("side") as CoinSide | null) ?? "heads";
    const inv = await econInvDeferred(interaction);
    await runCoinflip(ctx, inv, rawBet, side);
  },
};

/** Handles Coinflip Flip Again button clicks with animation. */
export async function handleCoinflipButton(interaction: ButtonInteraction, ctx: BotContext): Promise<boolean> {
  if (!interaction.customId.startsWith("econ:cf:")) return false;
  const parts = interaction.customId.split(":");
  const ownerId = parts[2];
  if (ownerId !== interaction.user.id) {
    await interaction.reply({ content: "Start your own flip using `/coinflip` or `t cf`!", ephemeral: true });
    return true;
  }

  await interaction.deferUpdate();
  const res = await animateCoinflip(
    ctx,
    ownerId,
    interaction.user.username,
    parts[3] ?? "0",
    (parts[4] as CoinSide) ?? "heads",
    (payload) => updateSafe(interaction, payload),
  );
  if ("error" in res) {
    await interaction.followUp({ content: `❌ ${res.error}`, ephemeral: true });
  }
  return true;
}
