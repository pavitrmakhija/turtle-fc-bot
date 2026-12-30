/**
 * Aligned box-card embeds for spawns & `/football player` inspection,
 * Deep Overview embeds with stat bars & player profile, and Rank Up / Training UI controls.
 */

import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  StringSelectMenuBuilder,
} from "discord.js";
import { RANK_STAGES, RARITY_META } from "./balance.js";
import { getPlayerSpawnGifUrl } from "./season01-gifs.js";
import { formatFullPosition, getNationFlag } from "./season01-meta.js";
import type { FootballWalletData, OwnedCardView, PlayerTemplateData } from "./types.js";

const BOX_INNER = 30;

const CATEGORY_EMOJI: Record<string, string> = {
  SILVER: "⚪",
  GOLD: "🟡",
  ICON: "🏺",
  TOTY: "🔵",
  HONORABLE_MENTION: "🟣",
  UTOTY: "💎",
  STANDARD: "⚪",
};

/** Masks player name into first + hyphens (preserving spaces) + last letter, e.g. `J------- --H`. */
export function maskCardDisplayName(name: string): string {
  const clean = name.trim().toUpperCase();
  if (clean.length <= 2) return `${clean[0] ?? "?"}-`;
  const first = clean[0]!;
  const last = clean[clean.length - 1]!;
  const middle = clean.slice(1, -1).replace(/[^\s]/g, "-");
  return `${first}${middle}${last}`;
}

/** Computes display column width matching Discord monospace (flag pairs render ~3 columns wide). */
export function visualWidth(text: string): number {
  let w = 0;
  const chars = Array.from(text);
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i]!;
    const cp = ch.codePointAt(0) ?? 0;
    if (cp >= 0x1f1e6 && cp <= 0x1f1ff) {
      w += 1.5;
      continue;
    }
    if (cp > 0x2b00) {
      w += 2;
      continue;
    }
    w += 1;
  }
  return Math.round(w);
}

function clipVisual(text: string, maxCols: number): string {
  if (visualWidth(text) <= maxCols) return text;
  let out = "";
  for (const ch of Array.from(text)) {
    if (visualWidth(out + ch) > maxCols - 1) return `${out}…`;
    out += ch;
  }
  return out;
}

function boxRow(inner: string): string {
  const clipped = clipVisual(inner, BOX_INNER);
  const pad = Math.max(0, BOX_INNER - visualWidth(clipped));
  return `│${clipped}${" ".repeat(pad)}│`;
}

function boxCenter(text: string): string {
  const clipped = clipVisual(text, BOX_INNER - 2);
  const w = visualWidth(clipped);
  const left = Math.floor((BOX_INNER - w) / 2);
  const right = Math.max(0, BOX_INNER - w - left);
  return `│${" ".repeat(left)}${clipped}${" ".repeat(right)}│`;
}

function boxLeftRight(leftText: string, rightText: string): string {
  const gap = Math.max(1, BOX_INNER - visualWidth(leftText) - visualWidth(rightText));
  return boxRow(`${leftText}${" ".repeat(gap)}${rightText}`);
}

function statPair(v1: number | null, l1: string, v2: number | null, l2: string): string {
  const left = `${String(v1 ?? 0).padStart(2, " ")} ${l1.padEnd(3, " ")}`;
  const right = `${String(v2 ?? 0).padStart(2, " ")} ${l2.padEnd(3, " ")}`;
  return boxRow(`    ${left}${" ".repeat(BOX_INNER - 8 - left.length - right.length)}${right}    `);
}

function statBar(value: number | null): string {
  const n = Math.max(0, Math.min(99, value ?? 0));
  const filled = Math.max(0, Math.min(10, Math.round(n / 10)));
  return `${"▰".repeat(filled)}${"▱".repeat(10 - filled)}`;
}

/** Renders the aligned ASCII card box string (`╭──────╮ ... ╰──────╯`). */
export function renderAlignedCardBox(
  tpl: PlayerTemplateData,
  owned?: Pick<OwnedCardView, "rank" | "trainingLevel" | "effectiveOvr" | "effectiveStats">,
  options?: { maskName?: boolean },
): string {
  const stats = owned?.effectiveStats ?? tpl;
  const ovr = owned?.effectiveOvr ?? tpl.baseOvr;
  const trainLv = owned?.trainingLevel ?? 0;
  const rankLv = owned?.rank ?? 0;
  const flag = getNationFlag(tpl.nationality);
  const displayName = options?.maskName ? maskCardDisplayName(tpl.name) : tpl.name.toUpperCase();
  const isGk = tpl.primaryPos === "GK";

  const statLines = isGk
    ? [
        statPair(stats.gkDiving, "DIV", stats.gkHandling, "HAN"),
        statPair(stats.gkDistribution, "KIC", stats.gkReflexes, "REF"),
        boxCenter(`${String(stats.gkPositioning ?? 0).padStart(2, " ")} POS`),
      ]
    : [
        statPair(stats.pac, "PAC", stats.sho, "SHO"),
        statPair(stats.pas, "PAS", stats.dri, "DRI"),
        statPair(stats.def, "DEF", stats.phy, "PHY"),
      ];

  const boxLines = [
    `╭${"─".repeat(BOX_INNER)}╮`,
    boxLeftRight(`  ${String(ovr).padStart(2, " ")}`, `${flag}  `),
    boxRow(`  ${tpl.primaryPos}`),
    boxRow(""),
    boxCenter("PLAYER PORTRAIT"),
    boxRow(""),
    boxRow(""),
    boxCenter(displayName),
    boxCenter(tpl.club),
    boxRow(`  ${"─".repeat(BOX_INNER - 4)}  `),
    ...statLines,
    boxCenter(tpl.category.replaceAll("_", " ")),
    `╰${"─".repeat(BOX_INNER)}╯`,
  ];

  return `Training Lvl - ${trainLv} , Ranked up - ${rankLv}\n\`\`\`\n${boxLines.join("\n")}\n\`\`\``;
}

/** Builds spawn embed (animated player GIF when available, falling back to card box) or `/fc info` inspect card. */
export function buildCardBoxEmbed(
  tpl: PlayerTemplateData,
  owned?: OwnedCardView,
  options?: { isSpawn?: boolean | undefined; ttlSec?: number | undefined; footerLabel?: string | undefined },
): EmbedBuilder {
  const meta = RARITY_META[tpl.rarity];
  const isSpawn = Boolean(options?.isSpawn);
  const spawnGifUrl = isSpawn ? getPlayerSpawnGifUrl(tpl.playerId) : null;

  if (isSpawn && spawnGifUrl) {
    const flag = getNationFlag(tpl.nationality);
    const catLabel = tpl.category.replaceAll("_", " ");
    const footerParts = [options?.footerLabel, options?.ttlSec ? `Expires in ${options.ttlSec}s` : null].filter(Boolean);
    const embed = new EmbedBuilder()
      .setTitle(`⚽ A Footballer Has Appeared! • ${catLabel}`)
      .setColor(meta.color)
      .setDescription(
        `Guess this footballer from the clip!\n\n` +
          `**Position:** \`${tpl.primaryPos}\` • **Club:** ${tpl.club} • ${flag} ${tpl.nationality}\n` +
          `**Name Hint:** \`${maskCardDisplayName(tpl.name)}\`\n\n` +
          `Click **Catch Player** or run \`/fc catch <name>\` to catch this card!`,
      )
      .setImage(spawnGifUrl);
    if (footerParts.length > 0) embed.setFooter({ text: footerParts.join(" • ") });
    return embed;
  }

  const cardBody = renderAlignedCardBox(tpl, owned, { maskName: isSpawn });

  const embed = new EmbedBuilder()
    .setColor(meta.color)
    .setDescription(
      isSpawn
        ? `${cardBody}\nClick **Catch Player** or run \`/fc catch <name>\` to catch this card!`
        : `${cardBody}${owned?.reservedReason ? `\n🔒 Reserved: \`${owned.reservedReason}\`` : ""}`,
    );

  if (isSpawn) {
    embed.setTitle("⚽ A Footballer Has Appeared!");
    const footerParts = [options?.footerLabel, options?.ttlSec ? `Expires in ${options.ttlSec}s` : null].filter(Boolean);
    if (footerParts.length > 0) embed.setFooter({ text: footerParts.join(" • ") });
  } else if (owned) {
    const rankInfo = RANK_STAGES[owned.rank] ?? RANK_STAGES[0]!;
    embed.setFooter({ text: `Card ID: ${owned.id} • Rank: ${rankInfo.name} (${owned.rank}/5) • Train Lv.${owned.trainingLevel}` });
  } else {
    embed.setFooter({ text: `Catalog Preview • How to obtain: ${tpl.obtainHint}` });
  }
  return embed;
}

/** Builds the Deep Overview embed with attribute progress bars and full player profile. */
export function buildDeepOverviewEmbed(tpl: PlayerTemplateData, owned?: OwnedCardView): EmbedBuilder {
  const meta = RARITY_META[tpl.rarity];
  const catEmoji = CATEGORY_EMOJI[tpl.category] ?? meta.emoji;
  const stats = owned?.effectiveStats ?? tpl;
  const ovr = owned?.effectiveOvr ?? tpl.baseOvr;
  const flag = getNationFlag(tpl.nationality);
  const isGk = tpl.primaryPos === "GK";

  const attrRows = isGk
    ? [
        ` DIV  ${String(stats.gkDiving ?? 0).padStart(3, " ")}  ${statBar(stats.gkDiving)}`,
        ` HAN  ${String(stats.gkHandling ?? 0).padStart(3, " ")}  ${statBar(stats.gkHandling)}`,
        ` KIC  ${String(stats.gkDistribution ?? 0).padStart(3, " ")}  ${statBar(stats.gkDistribution)}`,
        ` REF  ${String(stats.gkReflexes ?? 0).padStart(3, " ")}  ${statBar(stats.gkReflexes)}`,
        ` POS  ${String(stats.gkPositioning ?? 0).padStart(3, " ")}  ${statBar(stats.gkPositioning)}`,
      ]
    : [
        ` PAC  ${String(stats.pac ?? 0).padStart(3, " ")}  ${statBar(stats.pac)}`,
        ` SHO  ${String(stats.sho ?? 0).padStart(3, " ")}  ${statBar(stats.sho)}`,
        ` PAS  ${String(stats.pas ?? 0).padStart(3, " ")}  ${statBar(stats.pas)}`,
        ` DRI  ${String(stats.dri ?? 0).padStart(3, " ")}  ${statBar(stats.dri)}`,
        ` DEF  ${String(stats.def ?? 0).padStart(3, " ")}  ${statBar(stats.def)}`,
        ` PHY  ${String(stats.phy ?? 0).padStart(3, " ")}  ${statBar(stats.phy)}`,
      ];

  const stars = (n: number) => `${"★".repeat(Math.max(0, Math.min(5, n)))}${"☆".repeat(Math.max(0, 5 - Math.min(5, n)))}`;
  const divider = "━━━━━━━━━━━━━━━━━━━━━━━━━━";
  const desc = [
    `### ${catEmoji} ${ovr} OVR | ${tpl.primaryPos}`,
    `# ${tpl.name.toUpperCase()}`,
    `> **${tpl.club}** • ${tpl.league}`,
    `> ${flag} ${tpl.nationality}`,
    "",
    `\`${tpl.category}\` · \`${tpl.cardVersion}\` · \`${tpl.rarity}\``,
    divider,
    "",
    "### PLAYER ATTRIBUTES",
    "```",
    ...attrRows,
    "```",
    divider,
    "",
    "### PLAYER PROFILE",
    `> **Position** · ${formatFullPosition(tpl.primaryPos)}`,
    `> **Alternate Positions** · ${tpl.secondaryPositions.join(", ") || "None"}`,
    `> **Preferred Foot** · ${tpl.preferredFoot}`,
    `> **Weak Foot** · ${stars(tpl.weakFoot)}`,
    `> **Skill Moves** · ${stars(tpl.skillRating)}`,
    `> **Work Rates** · ${tpl.workRateAtt} / ${tpl.workRateDef}`,
    `> **PlayStyle** · ${tpl.playstyles.join(", ") || "Balanced"}`,
  ].join("\n");

  const embed = new EmbedBuilder().setColor(meta.color).setDescription(desc);
  if (owned) {
    const rankInfo = RANK_STAGES[owned.rank] ?? RANK_STAGES[0]!;
    embed.setFooter({ text: `Card ID: ${owned.id} • Rank: ${rankInfo.name} (${owned.rank}/5) • Train Lv.${owned.trainingLevel}` });
  } else {
    embed.setFooter({ text: `Catalog Preview • How to obtain: ${tpl.obtainHint}` });
  }
  return embed;
}

/** Builds conditional Rank Up (if rankTokens > 0), Training (if trainingXp > 0), and Deep Overview buttons. */
export function buildPlayerInspectComponents(
  tpl: PlayerTemplateData,
  owned: OwnedCardView | undefined,
  wallet: FootballWalletData,
  viewMode: "card" | "deep",
  showTrainPicker = false,
): Array<ActionRowBuilder<ButtonBuilder> | ActionRowBuilder<StringSelectMenuBuilder>> {
  const buttons: ButtonBuilder[] = [];
  const targetId = owned?.id ?? tpl.id;
  const maxTrain = owned ? (RANK_STAGES[owned.rank]?.maxTrainingLevel ?? 5) : 0;

  if (owned && owned.rank < 5 && wallet.rankTokens > 0) {
    buttons.push(
      new ButtonBuilder()
        .setCustomId(`fbu:p:rank:${owned.id}:${viewMode}`)
        .setLabel(`Rank Up (${wallet.rankTokens} 🎟️)`)
        .setEmoji("⬆️")
        .setStyle(ButtonStyle.Primary),
    );
  }
  if (owned && owned.trainingLevel < maxTrain && wallet.trainingXp > 0) {
    buttons.push(
      new ButtonBuilder()
        .setCustomId(`fbu:p:train:${owned.id}:${viewMode}`)
        .setLabel(`Training (${wallet.trainingXp} 📚)`)
        .setEmoji("💪")
        .setStyle(ButtonStyle.Success),
    );
  }
  buttons.push(
    new ButtonBuilder()
      .setCustomId(viewMode === "card" ? `fbu:p:deep:${targetId}` : `fbu:p:card:${targetId}`)
      .setLabel(viewMode === "card" ? "Deep Overview" : "Back to Card")
      .setEmoji(viewMode === "card" ? "📊" : "🃏")
      .setStyle(ButtonStyle.Secondary),
  );

  const rows: Array<ActionRowBuilder<ButtonBuilder> | ActionRowBuilder<StringSelectMenuBuilder>> = [
    new ActionRowBuilder<ButtonBuilder>().addComponents(buttons),
  ];

  if (showTrainPicker && owned && tpl.primaryPos !== "GK") {
    const picker = new StringSelectMenuBuilder()
      .setCustomId(`fbu:p:trainsel:${owned.id}:${viewMode}`)
      .setPlaceholder("Choose attribute focus to boost...")
      .addOptions(
        { label: `Pace (Current ${owned.effectiveStats.pac})`, value: "PACE" },
        { label: `Shooting (Current ${owned.effectiveStats.sho})`, value: "SHOOTING" },
        { label: `Passing (Current ${owned.effectiveStats.pas})`, value: "PASSING" },
        { label: `Dribbling (Current ${owned.effectiveStats.dri})`, value: "DRIBBLING" },
        { label: `Defending (Current ${owned.effectiveStats.def})`, value: "DEFENDING" },
        { label: `Physical (Current ${owned.effectiveStats.phy})`, value: "PHYSICAL" },
      );
    rows.push(new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(picker));
  }

  return rows;
}
