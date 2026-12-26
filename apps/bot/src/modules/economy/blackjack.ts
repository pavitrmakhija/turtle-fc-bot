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

export interface PlayingCard {
  rank: string;
  suit: string;
}

interface BjState {
  bet: number;
  deck: PlayingCard[];
  player: PlayingCard[];
  dealer: PlayingCard[];
  doubled: boolean;
}

const RANKS = ["A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"];
const SUITS = ["♠", "♥", "♦", "♣"];

/** Builds a cryptographically shuffled 52-card Blackjack deck. */
export function createShuffledDeck(): PlayingCard[] {
  const deck: PlayingCard[] = [];
  for (const suit of SUITS) {
    for (const rank of RANKS) deck.push({ rank, suit });
  }
  for (let i = deck.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    const tmp = deck[i]!;
    deck[i] = deck[j]!;
    deck[j] = tmp;
  }
  return deck;
}

/** Evaluates a Blackjack hand with soft-Ace reduction (11 -> 1). */
export function scoreBlackjackHand(hand: readonly PlayingCard[]): number {
  let total = 0;
  let aces = 0;
  for (const card of hand) {
    if (card.rank === "A") {
      total += 11;
      aces++;
    } else if (card.rank === "K" || card.rank === "Q" || card.rank === "J") {
      total += 10;
    } else {
      total += Number.parseInt(card.rank, 10);
    }
  }
  while (total > 21 && aces > 0) {
    total -= 10;
    aces--;
  }
  return total;
}

function formatHand(hand: readonly PlayingCard[], hideSecond = false): string {
  return hand
    .map((c, idx) => (hideSecond && idx === 1 ? "`[ ?? ]`" : `\`[${c.rank}${c.suit}]\``))
    .join(" ");
}

function buildActiveBjView(ownerId: string, state: BjState, canDouble: boolean) {
  const pScore = scoreBlackjackHand(state.player);
  const dVisible = scoreBlackjackHand([state.dealer[0]!]);
  const embed = new EmbedBuilder()
    .setTitle("🃏 Blackjack (TUC)")
    .setColor(0x38bdf8)
    .setDescription(`${CARDS_EMOJI} **Bet:** ${formatTuc(state.bet)}`)
    .addFields(
      { name: `Your Hand (${pScore})`, value: formatHand(state.player), inline: false },
      { name: `Dealer Hand (${dVisible} + ?)`, value: formatHand(state.dealer, true), inline: false },
    )
    .setFooter({ text: "Choose Hit, Stand, or Double Down" });

  const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId(`econ:bj:${ownerId}:hit`).setLabel("Hit").setEmoji("🃏").setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId(`econ:bj:${ownerId}:stand`).setLabel("Stand").setEmoji("✋").setStyle(ButtonStyle.Success),
    new ButtonBuilder()
      .setCustomId(`econ:bj:${ownerId}:double`)
      .setLabel("Double Down")
      .setEmoji("⏫")
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(!canDouble),
  );
  return { embed, components: [row] };
}

async function finishBjGame(
  ctx: BotContext,
  ownerId: string,
  username: string,
  state: BjState,
  naturalPlayer: boolean,
) {
  const pScore = scoreBlackjackHand(state.player);
  if (pScore <= 21 && !naturalPlayer) {
    while (scoreBlackjackHand(state.dealer) < 17 && state.deck.length > 0) {
      state.dealer.push(state.deck.pop()!);
    }
  }
  const dScore = scoreBlackjackHand(state.dealer);
  const naturalDealer = state.dealer.length === 2 && dScore === 21;

  let outcomeTitle = "😔 Dealer Wins!";
  let color = 0xef4444;
  let payout = 0;

  if (naturalPlayer && !naturalDealer) {
    outcomeTitle = "🃏 NATURAL BLACKJACK! (2.5x)";
    color = 0xfacc15;
    payout = Math.floor(state.bet * 2.5);
  } else if (pScore > 21) {
    outcomeTitle = "💥 Bust! You Lost";
  } else if (dScore > 21 || pScore > dScore) {
    outcomeTitle = "🎉 You Beat the Dealer! (2x)";
    color = 0x22c55e;
    payout = state.bet * 2;
  } else if (pScore === dScore && !(naturalDealer && !naturalPlayer)) {
    outcomeTitle = "🤝 Push — Bet Returned";
    color = 0x94a3b8;
    payout = state.bet;
  }

  const balance =
    payout > 0
      ? await creditTuc(ctx, ownerId, username, payout)
      : (await ensureEconomyUser(ctx, ownerId, username)).coins;

  trackChecklist(ctx, ownerId, "gamble");
  if (payout > state.bet) trackChecklist(ctx, ownerId, "win_bet");

  const baseBet = state.doubled ? Math.floor(state.bet / 2) : state.bet;
  const embed = new EmbedBuilder()
    .setTitle(`🃏 Blackjack — ${outcomeTitle}`)
    .setColor(color)
    .addFields(
      { name: `Your Hand (${pScore})`, value: formatHand(state.player), inline: false },
      { name: `Dealer Hand (${dScore})`, value: formatHand(state.dealer), inline: false },
    )
    .setDescription(
      `${CARDS_EMOJI} Bet: ${formatTuc(state.bet)}  •  Payout: ${formatTuc(payout)}\n` +
        `${TUC_EMOJI} **Balance:** ${formatTuc(balance)}`,
    );

  const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId(`econ:bj:${ownerId}:again:${baseBet}`)
      .setLabel(`Play Again (${baseBet.toLocaleString()} TUC)`)
      .setEmoji("🔄")
      .setStyle(ButtonStyle.Primary),
  );
  return { embed, components: [row] };
}

async function startBlackjack(ctx: BotContext, userId: string, username: string, rawBet: string) {
  const user = await ensureEconomyUser(ctx, userId, username);
  const parsed = resolveBetInput(rawBet, user.coins);
  if (!parsed.ok) return { error: parsed.error };

  const debit = await debitTuc(ctx, userId, username, parsed.bet);
  if (!debit.ok) return { error: `Insufficient balance (${formatTuc(debit.balance)}).` };

  const deck = createShuffledDeck();
  const state: BjState = {
    bet: parsed.bet,
    deck,
    player: [deck.pop()!, deck.pop()!],
    dealer: [deck.pop()!, deck.pop()!],
    doubled: false,
  };

  if (scoreBlackjackHand(state.player) === 21 || scoreBlackjackHand(state.dealer) === 21) {
    return finishBjGame(ctx, userId, username, state, scoreBlackjackHand(state.player) === 21);
  }

  await ctx.store.set(`econ:bj_state:${userId}`, JSON.stringify(state), 300);
  return buildActiveBjView(userId, state, debit.balance >= parsed.bet);
}

/** Shared Blackjack starter used by /bj and `tuc bj <amount>`. */
export async function runBlackjack(ctx: BotContext, inv: EconInvocation, rawBet: string) {
  const view = await startBlackjack(ctx, inv.user.id, inv.user.username, rawBet);
  if ("error" in view) {
    await inv.reply({ content: `❌ ${view.error}` });
    return;
  }
  await inv.reply({ embeds: [view.embed], components: view.components });
}

export const bjCommand: SlashCommand = {
  name: "bj",
  description: "Play OwO-style Blackjack against the dealer using TUC (tuc bj)",
  moduleId: "economy",
  toJSON() {
    return new SlashCommandBuilder()
      .setName(this.name)
      .setDescription(this.description)
      .addStringOption((o) => o.setName("amount").setDescription("TUC bet (e.g. 500, 10k, all — max 250k)").setRequired(true))
      .toJSON();
  },
  async execute(interaction: ChatInputCommandInteraction, ctx: BotContext) {
    const inv = await econInvDeferred(interaction);
    await runBlackjack(ctx, inv, interaction.options.getString("amount", true));
  },
};

/** Handles Hit, Stand, Double Down, and Play Again Blackjack button clicks. */
export async function handleBjButton(interaction: ButtonInteraction, ctx: BotContext): Promise<boolean> {
  if (!interaction.customId.startsWith("econ:bj:")) return false;
  const [, , ownerId, action, arg] = interaction.customId.split(":");
  if (ownerId !== interaction.user.id) {
    await interaction.reply({ content: "Start your own table with `/bj <amount>`!", ephemeral: true });
    return true;
  }

  await interaction.deferUpdate();
  if (action === "again") {
    const view = await startBlackjack(ctx, ownerId, interaction.user.username, arg ?? "0");
    if ("error" in view) {
      await interaction.followUp({ content: `❌ ${view.error}`, ephemeral: true });
      return true;
    }
    await updateSafe(interaction, { embeds: [view.embed], components: view.components });
    return true;
  }

  const raw = await ctx.store.get(`econ:bj_state:${ownerId}`);
  if (!raw) {
    await interaction.followUp({ content: "⏰ This Blackjack hand already finished or expired.", ephemeral: true });
    return true;
  }
  await ctx.store.del(`econ:bj_state:${ownerId}`);
  const state = JSON.parse(raw) as BjState;

  if (action === "hit") {
    state.player.push(state.deck.pop()!);
    if (scoreBlackjackHand(state.player) >= 21) {
      const done = await finishBjGame(ctx, ownerId, interaction.user.username, state, false);
      await updateSafe(interaction, { embeds: [done.embed], components: done.components });
      return true;
    }
    await ctx.store.set(`econ:bj_state:${ownerId}`, JSON.stringify(state), 300);
    const view = buildActiveBjView(ownerId, state, false);
    await updateSafe(interaction, { embeds: [view.embed], components: view.components });
    return true;
  }

  if (action === "double") {
    const debit = await debitTuc(ctx, ownerId, interaction.user.username, state.bet);
    if (!debit.ok) {
      await ctx.store.set(`econ:bj_state:${ownerId}`, JSON.stringify(state), 300);
      await interaction.followUp({ content: "❌ Insufficient TUC to Double Down!", ephemeral: true });
      return true;
    }
    state.bet *= 2;
    state.doubled = true;
    state.player.push(state.deck.pop()!);
  }

  const done = await finishBjGame(ctx, ownerId, interaction.user.username, state, false);
  await updateSafe(interaction, { embeds: [done.embed], components: done.components });
  return true;
}
