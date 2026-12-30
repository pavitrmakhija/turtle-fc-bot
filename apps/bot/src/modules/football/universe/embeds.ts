/**
 * Mobile-readable Discord embeds and component builders for Football Club Universe.
 */

import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
} from "discord.js";
import {
  ACHIEVEMENT_DEFS,
  DIVISION_LADDER,
  RARITY_META,
  RANK_STAGES,
} from "./balance.js";
import type { DexSummary } from "./club-service.js";
import type { SquadEvaluation } from "./squad-service.js";
import { ATTACK_CHOICES, DEFENSE_CHOICES, type LiveMatchState } from "./match-engine.js";
import { CIRCUIT_ACTIONS, type CircuitRunState } from "./circuit-engine.js";
import { getClubBadge, getCountryFlagEmoji } from "./season01-emojis.js";
import type {
  AchievementData,
  FootballClubData,
  FootballMatchRecord,
  FootballTradeData,
  FootballWalletData,
  OwnedCardView,
  PlayerTemplateData,
} from "./types.js";

/** Renders the polished Football Club profile embed. */
export function buildClubProfileEmbed(
  club: FootballClubData,
  wallet: FootballWalletData,
  squadOvr: number,
  chemistry: number,
  formation: string,
  dexPct: number,
  achievements: AchievementData[],
  recentMatches: FootballMatchRecord[],
): EmbedBuilder {
  const div = DIVISION_LADDER.find((d) => d.division === club.division) ?? DIVISION_LADDER[0]!;
  const achText = achievements.length > 0
    ? achievements.slice(0, 6).map((a) => ACHIEVEMENT_DEFS[a.key]?.label ?? a.key).join(" • ")
    : "*Play matches to unlock badges!*";
  const recent = recentMatches.slice(0, 3).map((m) => {
    const won = m.winnerUserId === club.userId;
    const draw = m.status === "FINISHED" && m.winnerUserId === null;
    const tag = m.status !== "FINISHED" ? "LIVE" : won ? "W" : draw ? "D" : "L";
    return `\`${tag}\` ${m.homeScore}–${m.awayScore} (${m.mode})`;
  });

  return new EmbedBuilder()
    .setTitle(`${club.badge} ${club.name} [${club.abbreviation}]`)
    .setColor(0x22c55e)
    .addFields(
      { name: "Club Level", value: `Lv.${club.level} (${club.xp} XP)`, inline: true },
      { name: "Squad OVR / Chem", value: `\`${squadOvr}\` • \`${chemistry}/100\` (${formation})`, inline: true },
      { name: "Division", value: `${div.emoji} ${div.label} (\`${club.mmr} MMR\`)`, inline: true },
      { name: "Record", value: `${club.wins}W-${club.draws}D-${club.losses}L • ${club.goalsFor}:${club.goalsAgainst}`, inline: true },
      { name: "Football Dex", value: `\`${dexPct}%\` discovered`, inline: true },
      { name: "Season Stars", value: `\`${club.seasonStars}\` ⭐`, inline: true },
      { name: "Wallet", value: `🪙 \`${wallet.coins}\` • 💎 \`${wallet.gems}\` • 🎟️ \`${wallet.rankTokens}\` • 📚 \`${wallet.trainingXp} XP\``, inline: false },
      { name: "Achievements", value: achText, inline: false },
      { name: "Recent Form", value: recent.length > 0 ? recent.join("  |  ") : "*No matches yet — try `/fcmatch cpu`!*", inline: false },
    )
    .setFooter({ text: `Football Club Universe • Trophies: ${club.trophies.length} • Circuit Wins: ${club.circuitWins}` });
}

/** Builds a clean player template or owned card embed. */
export function buildUniversePlayerEmbed(tpl: PlayerTemplateData, owned?: OwnedCardView): EmbedBuilder {
  const meta = RARITY_META[tpl.rarity];
  const stats = owned?.effectiveStats ?? tpl;
  const ovr = owned?.effectiveOvr ?? tpl.baseOvr;
  const rank = owned ? RANK_STAGES[owned.rank] : RANK_STAGES[0];
  const isGk = tpl.primaryPos === "GK";

  const embed = new EmbedBuilder()
    .setTitle(`${meta.emoji} ${tpl.name} — ${ovr} ${tpl.primaryPos}`)
    .setColor(meta.color)
    .setDescription(
      `${getClubBadge(tpl.club)} • ${tpl.league} • ${getCountryFlagEmoji(tpl.nationality)}\n` +
        `Version: \`${tpl.cardVersion.replaceAll("_", " ")}\` • Rarity: **${meta.label}**\n` +
        `PlayStyles: *${tpl.playstyles.join(", ") || "None"}*`,
    )
    .addFields(
      {
        name: isGk ? "Goalkeeping Attributes" : "Attributes",
        value: isGk
          ? `\`REF ${stats.gkReflexes}\` \`DIV ${stats.gkDiving}\` \`HAN ${stats.gkHandling}\` \`POS ${stats.gkPositioning}\` \`DIS ${stats.gkDistribution}\``
          : `\`PAC ${stats.pac}\` \`SHO ${stats.sho}\` \`PAS ${stats.pas}\` \`DRI ${stats.dri}\` \`DEF ${stats.def}\` \`PHY ${stats.phy}\``,
        inline: false,
      },
      {
        name: "Profile",
        value: `Alt: ${tpl.secondaryPositions.join(", ") || "None"} • Foot: ${tpl.preferredFoot} (${tpl.weakFoot}★ WF / ${tpl.skillRating}★ SM) • WR: ${tpl.workRateAtt}/${tpl.workRateDef}`,
        inline: false,
      },
    );
  if (owned) {
    embed.addFields({
      name: "Owned Card Details",
      value: `ID: \`${owned.id}\` • Rank: ${rank?.emoji} **${rank?.name}** (${owned.rank}/5) • Train Lv.\`${owned.trainingLevel}\` • Pity: \`${owned.breakthroughPity}\`${owned.reservedReason ? ` • 🔒 \`${owned.reservedReason}\`` : ""}`,
      inline: false,
    });
  } else {
    embed.setFooter({ text: `How to obtain: ${tpl.obtainHint}` });
  }
  return embed;
}

/** Builds a paginated Football Dex embed. */
export function buildDexEmbed(dex: DexSummary, page = 0): EmbedBuilder {
  const pageSize = 10;
  const start = page * pageSize;
  const slice = dex.entries.slice(start, start + pageSize);
  const lines = slice.map((e) => {
    const tag = e.discovered ? (e.ownedCount > 0 ? "✅" : "📖") : "⬛";
    return `${tag} **${e.template.name}** — \`${e.template.baseOvr} ${e.template.primaryPos}\` • ${e.template.rarity}${e.ownedCount > 1 ? ` (×${e.ownedCount})` : ""}`;
  });
  const topLeagues = dex.byLeague.slice(0, 4).map((l) => `${l.name}: \`${l.pct}%\``).join(" • ");
  return new EmbedBuilder()
    .setTitle("📖 Football Dex")
    .setColor(0x38bdf8)
    .setDescription(
      `Discovered: **${dex.discoveredCount}/${dex.totalTemplates}** (\`${dex.completionPct}%\`) • Unique Owned: **${dex.ownedUniqueCount}** • Total Cards: **${dex.totalInstances}**\n` +
        `${topLeagues}\n\n${lines.join("\n") || "*No cards match that filter.*"}`,
    )
    .setFooter({
      text: `Page ${page + 1}/${Math.max(1, Math.ceil(dex.entries.length / pageSize))} • Claimable milestones: ${dex.claimableMilestones.length}`,
    });
}

/** Builds the Squad Builder overview embed with separate XI vs Bench OVR and chemistry links. */
export function buildSquadEmbed(teamName: string, ev: SquadEvaluation, hasImage: boolean): EmbedBuilder {
  const xiLines = ev.starters.map(
    (s) => `\`${s.slot.label.padEnd(3)}\` ${s.card.template.name} (\`${s.card.effectiveOvr}\`${s.suitability.status !== "NATURAL" ? ` • ${s.suitability.status}` : ""})`,
  );
  const benchLines = ev.bench.map((b) => `\`SUB\` ${b.card.template.name} (\`${b.card.effectiveOvr} ${b.card.template.primaryPos}\`)`);
  const embed = new EmbedBuilder()
    .setTitle(`📋 ${teamName} — ${ev.preset.name} (${ev.preset.formation})`)
    .setColor(ev.isMatchReady ? 0x22c55e : 0xf59e0b)
    .setDescription(
      `**Starting XI OVR:** \`${ev.startingXiOvr}\` • **Bench OVR:** \`${ev.benchOvr}\` • **Chemistry:** \`${ev.chemistry.total}/100\`\n` +
        `Tactics: \`${ev.preset.mentality}\` • \`${ev.preset.buildUp}\` • \`${ev.preset.defensiveApproach}\` • \`${ev.preset.width}\` • \`${ev.preset.defensiveLine}\``,
    )
    .addFields(
      { name: `Starting XI (${ev.starters.length}/11)`, value: xiLines.join("\n") || "*Empty*", inline: true },
      { name: `Substitutes (${ev.bench.length}/5)`, value: benchLines.join("\n") || "*Empty*", inline: true },
      { name: "Chemistry Links", value: ev.chemistry.explanations.join(" • ") || "None yet", inline: false },
    );
  if (hasImage) embed.setImage("attachment://squad.png");
  return embed;
}

/** Builds live match scoreboard + interactive choice rows (attack/defense, Dilemma, Sub, and Penalties). */
export function buildLiveMatchView(match: FootballMatchRecord, state: LiveMatchState) {
  const recent = state.lastEvents.slice(-4).map((e) => e.description).join("\n") || "*Kickoff! Lock your opening tactical move.*";
  const avgStam = (s: typeof state.home) =>
    Math.round(s.starters.reduce((sum, p) => sum + p.stamina, 0) / Math.max(1, s.starters.length));
  const penScore = state.penLog.length > 0 ? ` (Pens: ${state.homePens}–${state.awayPens})` : "";

  const embed = new EmbedBuilder()
    .setTitle(`⚽ ${state.home.teamName} ${state.home.score} — ${state.away.score} ${state.away.teamName}${penScore}`)
    .setColor(state.status === "FINISHED" ? 0xfacc15 : state.status === "PENALTIES" ? 0xef4444 : 0x22c55e)
    .setDescription(
      `**${state.minute}'** • Phase ${state.phase}/${state.maxPhases} • Possession: **${state.possession === "HOME" ? state.home.teamName : state.away.teamName}**\n` +
        `Stamina: \`${avgStam(state.home)}%\` vs \`${avgStam(state.away)}%\` • Subs left: \`${5 - state.home.subsUsed}\` vs \`${5 - state.away.subsUsed}\`\n\n` +
        `${state.currentPrompt}\n\n${recent}` +
        (state.status === "PENALTIES" && state.penLog.length > 0 ? `\n\n🥅 ${state.penLog.slice(-4).join("\n🥅 ")}` : "") +
        (state.activeDilemma ? `\n\n🧠 **MANAGER DECISION:** ${state.activeDilemma.prompt}` : ""),
    )
    .setFooter({ text: `Match ID: ${match.id} • Mode: ${match.mode} • Pending picks stay hidden until both lock` });

  if (state.status === "FINISHED") return { embed, components: [] };

  if (state.status === "PENALTIES") {
    const shooterSide = state.penLog.length % 2 === 0 ? "HOME" : "AWAY";
    const penRow = new ActionRowBuilder<ButtonBuilder>().addComponents(
      (["left", "center", "right"] as const).map((dir) =>
        new ButtonBuilder()
          .setCustomId(`fbu:mp:${match.id}:${dir}`)
          .setLabel(`🥅 ${dir[0]!.toUpperCase()}${dir.slice(1)} (${shooterSide === "HOME" ? "Shoot/Dive" : "Dive/Shoot"})`)
          .setStyle(ButtonStyle.Danger),
      ),
    );
    return { embed, components: [penRow] };
  }

  const atkRow = new ActionRowBuilder<ButtonBuilder>().addComponents(
    ATTACK_CHOICES.map((c) =>
      new ButtonBuilder().setCustomId(`fbu:m:${match.id}:${c.id}`).setLabel(c.label).setStyle(ButtonStyle.Primary),
    ),
  );
  const defRow = new ActionRowBuilder<ButtonBuilder>().addComponents(
    DEFENSE_CHOICES.map((c) =>
      new ButtonBuilder().setCustomId(`fbu:m:${match.id}:${c.id}`).setLabel(c.label).setStyle(ButtonStyle.Secondary),
    ),
  );
  const rows: ActionRowBuilder<ButtonBuilder>[] = [atkRow, defRow];
  const canSub = (state.home.subsUsed < 5 && state.home.bench.length > 0) || (!state.away.isCpu && state.away.subsUsed < 5 && state.away.bench.length > 0);
  const subBtn = new ButtonBuilder().setCustomId(`fbu:msub:${match.id}`).setLabel("🔄 Make Sub").setStyle(ButtonStyle.Secondary);

  if (state.activeDilemma) {
    const dilemmaRow = new ActionRowBuilder<ButtonBuilder>().addComponents(
      state.activeDilemma.choices.map((ch) =>
        new ButtonBuilder().setCustomId(`fbu:md:${match.id}:${ch.id}`).setLabel(ch.label).setStyle(ButtonStyle.Success),
      ),
    );
    if (canSub && dilemmaRow.components.length < 5) dilemmaRow.addComponents(subBtn);
    rows.push(dilemmaRow);
  } else if (canSub) {
    rows.push(new ActionRowBuilder<ButtonBuilder>().addComponents(subBtn));
  }
  return { embed, components: rows };
}

/** Builds a Chance Circuit interactive view. */
export function buildCircuitView(ownerId: string, runId: string, run: CircuitRunState) {
  const scenario = run.scenarios[run.cursor];
  const recent = run.log.slice(-3).join("\n");
  const embed = new EmbedBuilder()
    .setTitle(`⚡ Chance Circuit — Goals: ${run.goals} (${run.attempts} shots)`)
    .setColor(run.finished ? 0xfacc15 : 0x38bdf8)
    .setDescription(
      (run.finished
        ? `**Final Score:** \`${run.goals}/${run.attempts}\` • Saves: ${run.saves} • Blocks: ${run.blocks} • Misses: ${run.misses} • Best Reads: ${run.bestDecisionHits}`
        : `**${scenario?.prompt}**`) + (recent ? `\n\n${recent}` : ""),
    );
  if (run.finished) return { embed, components: [] };
  const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
    CIRCUIT_ACTIONS.map((a) =>
      new ButtonBuilder().setCustomId(`fbu:cc:${ownerId}:${runId}:${a.id}`).setLabel(a.label).setStyle(ButtonStyle.Primary),
    ),
  );
  return { embed, components: [row] };
}

/** Builds a direct trade summary embed. */
export function buildTradeSummaryEmbed(trade: FootballTradeData): EmbedBuilder {
  const initCards = trade.offers.filter((o) => o.side === "INITIATOR").map((o) => `\`${o.ownedCardId}\``);
  const targCards = trade.offers.filter((o) => o.side === "TARGET").map((o) => `\`${o.ownedCardId}\``);
  return new EmbedBuilder()
    .setTitle(`🤝 Direct Trade \`${trade.id}\` (${trade.status})`)
    .setColor(trade.status === "COMPLETED" ? 0x22c55e : 0x38bdf8)
    .addFields(
      {
        name: `Initiator (<@${trade.initiatorId}>) ${trade.initiatorConfirmed ? "✅" : "⏳"}`,
        value: `Cards: ${initCards.join(", ") || "None"}\nCoins: \`${trade.initiatorCoins}\` • Tokens: \`${trade.initiatorTokens}\``,
        inline: true,
      },
      {
        name: `Target (<@${trade.targetId}>) ${trade.targetConfirmed ? "✅" : "⏳"}`,
        value: `Cards: ${targCards.join(", ") || "None"}\nCoins: \`${trade.targetCoins}\` • Tokens: \`${trade.targetTokens}\``,
        inline: true,
      },
    )
    .setFooter({ text: `Revision v${trade.version} • Any edit resets both confirmations` });
}
