import { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, type ButtonInteraction } from "discord.js";
import type { Manager, Player } from "@turtle/database";

export type DuelTeamSize = 1 | 2 | 3 | 4 | 5;
export type DuelGameplayMode = "simulation" | "real_duel";

export const DUEL_COIN_REWARDS: Record<DuelTeamSize, number> = {
  1: 50,
  2: 75,
  3: 100,
  4: 125,
  5: 150,
};

export const DRAFT_VOTE_SECONDS = 10;

export interface LobbyParticipant {
  userId: string;
  username: string;
}

export interface DraftChoice {
  id: number;
  name: string;
  meta: string;
  raw: Player | Manager;
}

export interface ActiveDraftRound {
  roundIndex: number; // 0..10 = 4-3-3 slots, 11 = Manager
  label: string;
  deadlineUnix: number;
  homeChoices: DraftChoice[];
  awayChoices: DraftChoice[];
  homeVotes: Map<string, number>; // userId -> choiceIndex (0..2)
  awayVotes: Map<string, number>;
  timer?: NodeJS.Timeout;
  locked?: boolean;
}

export interface DuelLobbySession {
  id: string;
  guildId: string;
  channelId: string;
  messageId: string;
  hostId: string;
  teamSize: DuelTeamSize;
  gameplay: DuelGameplayMode;
  status: "LOBBY" | "DRAFTING" | "FINISHED";
  homeTeam: LobbyParticipant[];
  awayTeam: LobbyParticipant[];
  homePicks: Array<{ role: "GK" | "DEF" | "MID" | "FWD"; player: Player }>;
  awayPicks: Array<{ role: "GK" | "DEF" | "MID" | "FWD"; player: Player }>;
  homeManager: Manager | null;
  awayManager: Manager | null;
  currentRound: ActiveDraftRound | null;
  userHooks?: Map<string, ButtonInteraction>;
}

/**
 * Formats visual vote slots matching the number of players in a team.
 * Filled votes render as green ticks (`✅`) and remaining slots as (`⬜`).
 */
export function formatVoteSlots(voteCount: number, teamPlayerCount: number): string {
  if (teamPlayerCount <= 0) return "🤖 *AI Auto-Pick*";
  const filled = Math.max(0, Math.min(voteCount, teamPlayerCount));
  const empty = Math.max(0, teamPlayerCount - filled);
  const slots = [
    ...Array.from({ length: filled }, () => "✅"),
    ...Array.from({ length: empty }, () => "⬜"),
  ];
  return slots.join(" ");
}

function formatTeamRoster(list: LobbyParticipant[], size: number): string {
  const filled = list.map((m) => `🟢 <@${m.userId}>`);
  while (filled.length < size) filled.push("⬜ *Open Slot*");
  return filled.join("\n");
}

/** Builds the clean lobby embed and Join/Start/Cancel action row. */
export function buildLobbyView(session: DuelLobbySession) {
  const reward = DUEL_COIN_REWARDS[session.teamSize];
  const modeLabel = `${session.teamSize}v${session.teamSize}`;
  const gameplayLabel = session.gameplay === "real_duel" ? "Real-Duel (RPS + Set-Pieces)" : "Simulation (3s Live Match)";
  const gameplayDesc =
    session.gameplay === "real_duel"
      ? `then battle manually with **secret DM / private RPS tactics & visual Penalty/Freekick corners**!`
      : `then battle in a **minute-by-minute live simulation**.`;
  const totalJoined = session.homeTeam.length + session.awayTeam.length;
  const maxTotal = session.teamSize * 2;

  const embed = new EmbedBuilder()
    .setTitle(`🏟️ Stadium Duel Lobby  •  ${modeLabel}  •  ${gameplayLabel}`)
    .setColor(session.gameplay === "real_duel" ? 0xf97316 : 0x22c55e)
    .setDescription(
      `Type **` + "`-j`" + `** or click **Join** below to enter the stadium!\n` +
        `Draft **11 Players + 1 Manager** (10s green-tick voting) ${gameplayDesc}\n\n` +
        `**Win Reward:** 🪙 \`${reward} Coins\` per winner`,
    )
    .addFields(
      { name: `🔵 Team Home (${session.homeTeam.length}/${session.teamSize})`, value: formatTeamRoster(session.homeTeam, session.teamSize), inline: true },
      { name: `🔴 Team Away (${session.awayTeam.length}/${session.teamSize})`, value: formatTeamRoster(session.awayTeam, session.teamSize), inline: true },
    )
    .setFooter({ text: `Lobby: ${totalJoined}/${maxTotal} joined • Host can start early anytime` });

  const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId(`football:duellobby:join:${session.id}`)
      .setLabel("Join (-j)")
      .setEmoji("⚽")
      .setStyle(ButtonStyle.Success),
    new ButtonBuilder()
      .setCustomId(`football:duellobby:start:${session.id}`)
      .setLabel("Start Draft")
      .setStyle(ButtonStyle.Primary),
    new ButtonBuilder()
      .setCustomId(`football:duellobby:cancel:${session.id}`)
      .setLabel("Cancel")
      .setStyle(ButtonStyle.Danger),
  );

  return { embeds: [embed], components: [row] };
}

function countByChoice(votes: Iterable<number>): [number, number, number] {
  const counts: [number, number, number] = [0, 0, 0];
  for (const v of votes) {
    if (v === 0 || v === 1 || v === 2) counts[v]++;
  }
  return counts;
}

function renderTeamChoiceBlock(
  choices: DraftChoice[],
  votes: Map<string, number>,
  teamCount: number,
): string {
  const counts = countByChoice(votes.values());
  return choices
    .map((c, idx) => {
      const count = counts[idx] ?? 0;
      const isVoted = count > 0;
      const marker = isVoted ? "🟢" : "▫️";
      const title = isVoted ? `**${idx + 1}. ${c.name}**` : `**${idx + 1}.** ${c.name}`;
      const ticks = teamCount > 0 ? formatVoteSlots(count, teamCount) : idx === 0 ? "🤖 *AI Pick*" : "⬜";
      return `${marker} ${title} • \`${c.meta}\`\n   ↳ ${ticks}`;
    })
    .join("\n");
}

/**
 * Builds the upgraded Stadium Draft voting UI:
 * - Automatic team-sized slots (`✅` tick per vote, `⬜` empty)
 * - Highlights voted choices green in both the embed (`🟢`) and buttons (`ButtonStyle.Success`)
 */
export function buildDraftRoundView(
  session: DuelLobbySession,
  round: ActiveDraftRound,
  lockedNote?: string,
) {
  const homeCounts = countByChoice(round.homeVotes.values());
  const awayCounts = countByChoice(round.awayVotes.values());

  const homeReady = formatVoteSlots(round.homeVotes.size, session.homeTeam.length);
  const awayReady = formatVoteSlots(round.awayVotes.size, session.awayTeam.length);

  const recentHome = session.homePicks.slice(-4).map((p) => p.player.shortName).join(" · ");
  const recentAway = session.awayPicks.slice(-4).map((p) => p.player.shortName).join(" · ");
  const progressText =
    session.homePicks.length > 0
      ? `Drafted (${session.homePicks.length}/11) — 🔵 ${recentHome || "—"}  |  🔴 ${recentAway || "—"}`
      : "Drafting 4-3-3 Starting XI + Manager";

  const embed = new EmbedBuilder()
    .setTitle(
      lockedNote
        ? `✅ Pick Locked (${round.roundIndex + 1}/12)  •  ${round.label}`
        : `📋 Live Draft (${round.roundIndex + 1}/12)  •  ${round.label}`,
    )
    .setColor(lockedNote ? 0x22c55e : 0xf97316)
    .setDescription(
      lockedNote
        ? `**${lockedNote}**\n*Loading next pick...*`
        : `⏳ Vote ends <t:${round.deadlineUnix}:R> • Click **1️⃣**, **2️⃣**, or **3️⃣** to cast a ✅ vote!`,
    )
    .addFields(
      {
        name: `🔵 Team Home  •  Votes: ${homeReady}`,
        value: renderTeamChoiceBlock(round.homeChoices, round.homeVotes, session.homeTeam.length),
        inline: false,
      },
      {
        name: `🔴 Team Away  •  Votes: ${awayReady}`,
        value: renderTeamChoiceBlock(round.awayChoices, round.awayVotes, session.awayTeam.length),
        inline: false,
      },
    )
    .setFooter({ text: progressText });

  const emojis = ["1️⃣", "2️⃣", "3️⃣"] as const;
  const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
    [0, 1, 2].map((idx) => {
      const totalVotesForIdx = (homeCounts[idx] ?? 0) + (awayCounts[idx] ?? 0);
      const isVoted = totalVotesForIdx > 0;
      return new ButtonBuilder()
        .setCustomId(`football:duellobby:vote:${session.id}:${round.roundIndex}:${idx}`)
        .setEmoji(emojis[idx]!)
        .setLabel(isVoted ? `Voted ✓` : `Option ${idx + 1}`)
        .setStyle(isVoted ? ButtonStyle.Success : ButtonStyle.Secondary)
        .setDisabled(Boolean(round.locked));
    }),
  );

  return { embeds: [embed], components: [row] };
}

/** Builds a compact locked summary embed kept in chat after a Draft round finishes. */
export function buildLockedRoundSummaryEmbed(
  roundIndex: number,
  label: string,
  homePickName: string,
  awayPickName: string,
): EmbedBuilder {
  return new EmbedBuilder()
    .setColor(0x22c55e)
    .setDescription(`🔒 **Draft ${roundIndex + 1}/12 (${label}) Locked:** 🔵 **${homePickName}**  vs  🔴 **${awayPickName}**`);
}
