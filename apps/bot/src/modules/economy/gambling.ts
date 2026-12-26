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
  creditTuc,
  debitTuc,
  econInvDeferred,
  type EconInvocation,
  type EditableReply,
  ensureEconomyUser,
  formatTuc,
  resolveBetInput,
  SLOT_SPIN_EMOJI,
  trackChecklist,
  TUC_EMOJI,
  TUC_NAME,
  updateSafe,
} from "./helpers.js";

export type CoinSide = "heads" | "tails";
export type SlotSymbol = "🐢" | "💎" | "🪙" | "🍀" | "🔔" | "🍒";

const SLOT_TABLE: readonly { symbol: SlotSymbol; weight: number }[] = [
  { symbol: "🍒", weight: 32 },
  { symbol: "🔔", weight: 26 },
  { symbol: "🍀", weight: 18 },
  { symbol: "🪙", weight: 12 },
  { symbol: "💎", weight: 8 },
  { symbol: "🐢", weight: 4 },
];

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Flips a fair coin cryptographically (50/50 heads or tails). */
export function flipCoin(): CoinSide {
  return crypto.randomInt(0, 2) === 0 ? "heads" : "tails";
}

function spinOneReel(): SlotSymbol {
  const total = SLOT_TABLE.reduce((acc, s) => acc + s.weight, 0);
  let roll = crypto.randomInt(0, total);
  for (const item of SLOT_TABLE) {
    if (roll < item.weight) return item.symbol;
    roll -= item.weight;
  }
  return "🍒";
}

/** Spins 3 weighted OwO-style slot reels. */
export function spinSlotReels(): [SlotSymbol, SlotSymbol, SlotSymbol] {
  return [spinOneReel(), spinOneReel(), spinOneReel()];
}

/** Evaluates a 3-reel OwO-style slot outcome and returns payout + multiplier label. */
export function evaluateSlotSpin(
  reels: [SlotSymbol, SlotSymbol, SlotSymbol],
  bet: number,
): { multiplier: number; payout: number; title: string } {
  const [a, b, c] = reels;
  if (a === b && b === c) {
    const mult = a === "🐢" ? 10 : a === "💎" ? 5 : a === "🪙" ? 3 : a === "🍀" ? 2 : 1.5;
    return {
      multiplier: mult,
      payout: Math.floor(bet * mult),
      title: a === "🐢" ? "🐢 TURTLE JACKPOT!" : `Triple ${a}! (${mult}x)`,
    };
  }

  const pairSymbol = a === b || a === c ? a : b === c ? b : null;
  if (pairSymbol === "🐢" || pairSymbol === "💎" || pairSymbol === "🪙") {
    return { multiplier: 1, payout: bet, title: `Nice Pair (${pairSymbol}) — Money Back!` };
  }

  return { multiplier: 0, payout: 0, title: "No Match — Better Luck Next Spin!" };
}

/** Renders the classic OwO `___SLOTS___` ASCII slot machine frame cleanly. */
export function formatSlotsContent(
  username: string,
  bet: number,
  displayedReels: readonly [string, string, string],
  statusText: string,
): string {
  return (
    "**`___SLOTS___`**\n" +
    `\` \` ${displayedReels[0]} ${displayedReels[1]} ${displayedReels[2]} \` \` **${username}** bet ${TUC_EMOJI} **${bet.toLocaleString("en-US")}**\n` +
    `  \`|         |\`   ${statusText}\n` +
    "  `|         |`"
  );
}

async function runCoinflipGame(ctx: BotContext, userId: string, username: string, rawBet: string, side: CoinSide) {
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

  const embed = new EmbedBuilder()
    .setTitle(`🪙 Coinflip — ${won ? "YOU WON!" : "You Lost!"}`)
    .setColor(won ? 0x22c55e : 0xef4444)
    .setDescription(
      `Picked: **${side.toUpperCase()}**  •  Landed: **${result.toUpperCase()}**\n` +
        `Wager: ${formatTuc(parsed.bet)}  •  ${won ? `Payout: ${formatTuc(payout)} (+${parsed.bet.toLocaleString()} ${TUC_NAME})` : `Lost ${formatTuc(parsed.bet)}`}\n` +
        `💰 **Balance:** ${formatTuc(newBalance)}`,
    );

  const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId(`econ:cf:${userId}:${parsed.bet}:${side}`)
      .setLabel(`Flip Again (${parsed.bet.toLocaleString()} ${side.toUpperCase()})`)
      .setEmoji("🪙")
      .setStyle(ButtonStyle.Primary),
  );
  return { embed, components: [row] };
}

async function animateAndFinishSlots(
  ctx: BotContext,
  userId: string,
  username: string,
  rawBet: string,
  sendFrame: (payload: {
    content: string;
    embeds: EmbedBuilder[];
    components: ActionRowBuilder<ButtonBuilder>[];
  }) => Promise<EditableReply | unknown>,
) {
  const user = await ensureEconomyUser(ctx, userId, username);
  const parsed = resolveBetInput(rawBet, user.coins);
  if (!parsed.ok) return { error: parsed.error };

  const debit = await debitTuc(ctx, userId, username, parsed.bet);
  if (!debit.ok) return { error: `Insufficient balance (${formatTuc(debit.balance)}).` };

  const reels = spinSlotReels();
  const res = evaluateSlotSpin(reels, parsed.bet);
  const newBalance = res.payout > 0 ? await creditTuc(ctx, userId, username, res.payout) : debit.balance;

  trackChecklist(ctx, userId, "gamble");
  if (res.payout > parsed.bet) trackChecklist(ctx, userId, "win_bet");

  const buildRow = (disabled: boolean) =>
    new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder()
        .setCustomId(`econ:slots:${userId}:${parsed.bet}`)
        .setLabel(`Spin Again (${parsed.bet.toLocaleString()})`)
        .setEmoji("🎰")
        .setStyle(ButtonStyle.Primary)
        .setDisabled(disabled),
    );

  const sent = (await sendFrame({
    content: formatSlotsContent(username, parsed.bet, [SLOT_SPIN_EMOJI, SLOT_SPIN_EMOJI, SLOT_SPIN_EMOJI], "and spinning..."),
    embeds: [],
    components: [buildRow(true)],
  })) as EditableReply | undefined;

  const editFrame = async (display: [string, string, string], status: string, done: boolean) => {
    const payload = {
      content: formatSlotsContent(username, parsed.bet, display, status),
      embeds: [],
      components: [buildRow(!done)],
    };
    if (sent && typeof sent.edit === "function") {
      await sent.edit(payload).catch(() => undefined);
    }
  };

  await sleep(700);
  await editFrame([reels[0], SLOT_SPIN_EMOJI, SLOT_SPIN_EMOJI], "and spinning...", false);
  await sleep(700);
  await editFrame([reels[0], reels[1], SLOT_SPIN_EMOJI], "and spinning...", false);
  await sleep(700);

  const statusText =
    res.payout > parsed.bet
      ? `and won ${TUC_EMOJI} **${res.payout.toLocaleString("en-US")}**! (**${res.multiplier}x** • Bal: **${newBalance.toLocaleString("en-US")}**)`
      : res.payout === parsed.bet
        ? `and broke even (${TUC_EMOJI} **${res.payout.toLocaleString("en-US")}** • Bal: **${newBalance.toLocaleString("en-US")}**)`
        : `and lost everything... (Bal: **${newBalance.toLocaleString("en-US")}**)`;

  await editFrame(reels, statusText, true);
  return { ok: true as const };
}

/** Shared coinflip entry used by /coinflip and `tuc cf <amount> [h|t]`. */
export async function runCoinflip(ctx: BotContext, inv: EconInvocation, rawBet: string, side: CoinSide = "heads") {
  const out = await runCoinflipGame(ctx, inv.user.id, inv.user.username, rawBet, side);
  if ("error" in out) {
    await inv.reply({ content: `❌ ${out.error}` });
    return;
  }
  await inv.reply({ embeds: [out.embed], components: out.components });
}

/** Shared animated slots entry used by /slots and `tuc slots <amount>`. */
export async function runSlots(ctx: BotContext, inv: EconInvocation, rawBet: string) {
  const res = await animateAndFinishSlots(ctx, inv.user.id, inv.user.username, rawBet, (payload) => inv.reply(payload));
  if ("error" in res) {
    await inv.reply({ content: `❌ ${res.error}` });
  }
}

export const coinflipCommand: SlashCommand = {
  name: "coinflip",
  description: "Bet TUC on a 50/50 Heads or Tails coinflip (tuc cf)",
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

export const slotsCommand: SlashCommand = {
  name: "slots",
  description: "Spin the animated OwO-style 3-reel TUC slot machine up to 10x (tuc slots)",
  moduleId: "economy",
  toJSON() {
    return new SlashCommandBuilder()
      .setName(this.name)
      .setDescription(this.description)
      .addStringOption((o) => o.setName("amount").setDescription("TUC bet (e.g. 250, 5k, all — max 250k)").setRequired(true))
      .toJSON();
  },
  async execute(interaction: ChatInputCommandInteraction, ctx: BotContext) {
    const inv = await econInvDeferred(interaction);
    await runSlots(ctx, inv, interaction.options.getString("amount", true));
  },
};

/** Handles Coinflip and Slots repeat-bet button clicks. */
export async function handleSimpleBetButtons(interaction: ButtonInteraction, ctx: BotContext): Promise<boolean> {
  const id = interaction.customId;
  if (!id.startsWith("econ:cf:") && !id.startsWith("econ:slots:")) return false;

  const parts = id.split(":");
  const kind = parts[1];
  const ownerId = parts[2];
  if (ownerId !== interaction.user.id) {
    await interaction.reply({ content: "Start your own bet using `/coinflip` or `/slots`!", ephemeral: true });
    return true;
  }

  await interaction.deferUpdate();
  if (kind === "cf") {
    const out = await runCoinflipGame(ctx, ownerId, interaction.user.username, parts[3] ?? "0", (parts[4] as CoinSide) ?? "heads");
    if ("error" in out) {
      await interaction.followUp({ content: `❌ ${out.error}`, ephemeral: true });
      return true;
    }
    await updateSafe(interaction, { embeds: [out.embed], components: out.components });
    return true;
  }

  const res = await animateAndFinishSlots(ctx, ownerId, interaction.user.username, parts[3] ?? "0", (payload) =>
    updateSafe(interaction, payload),
  );
  if ("error" in res) {
    await interaction.followUp({ content: `❌ ${res.error}`, ephemeral: true });
  }
  return true;
}
