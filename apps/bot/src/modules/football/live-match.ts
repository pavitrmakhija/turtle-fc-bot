import { setTimeout as delay } from "node:timers/promises";
import { EmbedBuilder, type ActionRowBuilder, type ButtonBuilder } from "discord.js";
import { fetchPlayerHighlightGif, VERIFIED_FOOTBALL_GIFS } from "../../core/tenor-gifs.js";
import type { EphemeralStore } from "../../core/types.js";
import { buildDuelResultEmbed, type MatchSimulationResult } from "./embeds.js";

/** Delay between each minute update during a live match simulation. */
export const LIVE_MATCH_TICK_MS = 6000;

export interface MatchTimelineStep {
  minute: number;
  headline: string;
  eventText: string;
  homeScore: number;
  awayScore: number;
  isGoal: boolean;
  isHalfTime: boolean;
  playerName?: string;
  gifUrl: string;
}

const GOAL_GIFS = [
  VERIFIED_FOOTBALL_GIFS.finesse,
  VERIFIED_FOOTBALL_GIFS.power,
  VERIFIED_FOOTBALL_GIFS.driven,
  VERIFIED_FOOTBALL_GIFS.bellingham,
  VERIFIED_FOOTBALL_GIFS.goalDefault,
] as const;

const TENSE_MOMENTS = [
  { text: "🔥 End-to-end tempo — both midfields fighting for every inch!", gif: VERIFIED_FOOTBALL_GIFS.kickoff },
  { text: "⚡ Quick counter-attack sparks cheers across the stadium!", gif: VERIFIED_FOOTBALL_GIFS.trivela },
  { text: "🛡️ Crunch tackle on the edge of the box stops a dangerous run!", gif: VERIFIED_FOOTBALL_GIFS.tackle },
  { text: "🎯 Sharp through-ball forces the defence to scramble back!", gif: VERIFIED_FOOTBALL_GIFS.chip },
];

/** Builds chronological 90-minute live commentary beats + matched GIFs from match-engine output. */
export function buildMatchTimelineSteps(sim: MatchSimulationResult): MatchTimelineStep[] {
  const sorted = [...sim.events].sort((a, b) => a.minute - b.minute);
  const steps: MatchTimelineStep[] = [];
  let homeScore = 0;
  let awayScore = 0;
  let insertedHalfTime = false;
  let goalCount = 0;

  const pushBeat = (
    minute: number,
    headline: string,
    eventText: string,
    gifUrl: string,
    isGoal = false,
    isHalfTime = false,
    playerName?: string,
  ) => {
    steps.push({
      minute,
      headline,
      eventText,
      homeScore,
      awayScore,
      isGoal,
      isHalfTime,
      ...(playerName ? { playerName } : {}),
      gifUrl,
    });
  };

  for (let i = 0; i < sorted.length; i++) {
    const ev = sorted[i]!;
    if (!insertedHalfTime && ev.minute > 45) {
      insertedHalfTime = true;
      pushBeat(
        45,
        "HALF TIME",
        "⏸️ **45' — HALF TIME!** Managers deliver urgent touchline instructions.",
        VERIFIED_FOOTBALL_GIFS.halftime,
        false,
        true,
      );
    }

    if (ev.type === "GOAL") {
      if (ev.team === "HOME") homeScore++;
      else if (ev.team === "AWAY") awayScore++;
    }

    const headline =
      ev.type === "GOAL"
        ? "GOOOAAALLL!"
        : ev.type === "CARD"
          ? "RED CARD!"
          : ev.type === "SAVE"
            ? "MASSIVE SAVE!"
            : ev.type === "WOODWORK"
              ? "OFF THE BAR!"
              : "KEY MOMENT";

    const gifUrl =
      ev.type === "GOAL"
        ? GOAL_GIFS[goalCount++ % GOAL_GIFS.length]!
        : ev.type === "CARD"
          ? VERIFIED_FOOTBALL_GIFS.redCard
          : ev.type === "SAVE"
            ? VERIFIED_FOOTBALL_GIFS.save
            : ev.type === "WOODWORK"
              ? VERIFIED_FOOTBALL_GIFS.woodwork
              : VERIFIED_FOOTBALL_GIFS.tackle;

    pushBeat(ev.minute, headline, ev.description, gifUrl, ev.type === "GOAL", false, ev.playerName);
  }

  // Ensure a tense multi-minute flow even in tight 0-0 / low-event games.
  if (steps.length < 4) {
    const fillMinutes = [18, 45, 67, 83];
    for (let idx = 0; idx < fillMinutes.length; idx++) {
      const m = fillMinutes[idx]!;
      if (steps.some((s) => Math.abs(s.minute - m) < 8)) continue;
      if (m === 45 && !insertedHalfTime) {
        insertedHalfTime = true;
        pushBeat(
          45,
          "HALF TIME",
          "⏸️ **45' — HALF TIME!** Deadlock holds at the break.",
          VERIFIED_FOOTBALL_GIFS.halftime,
          false,
          true,
        );
      } else {
        const moment = TENSE_MOMENTS[idx % TENSE_MOMENTS.length]!;
        pushBeat(m, "TENSE SPELL", `⏱️ **${m}'** — ${moment.text}`, moment.gif);
      }
    }
    steps.sort((a, b) => a.minute - b.minute);
  }

  return steps;
}

function formatClockMinute(minute: number): string {
  if (minute > 90) return `90+${minute - 90}'`;
  return `${minute}'`;
}

function buildMinuteBar(minute: number): string {
  const filled = Math.max(0, Math.min(10, Math.round((Math.min(90, minute) / 90) * 10)));
  return "`[" + "█".repeat(filled) + "░".repeat(10 - filled) + "]`";
}

function buildLiveTickEmbed(
  homeName: string,
  awayName: string,
  step: MatchTimelineStep | null,
  history: string[],
  sim: MatchSimulationResult,
): EmbedBuilder {
  const minute = step ? step.minute : 0;
  const hScore = step ? step.homeScore : 0;
  const aScore = step ? step.awayScore : 0;
  const clockLabel = formatClockMinute(minute);
  const statusTag = step?.isHalfTime ? "HT" : minute === 0 ? "KICKOFF" : clockLabel;
  const color = step?.isGoal ? 0x22c55e : step?.isHalfTime ? 0x38bdf8 : 0xf97316;

  const spotlight = step
    ? `**${step.headline}**\n${step.eventText}`
    : "🔔 **0' — KICKOFF!** The referee blows the whistle and the stadium erupts!";

  const feedLines = history.slice(-6).join("\n") || "*Waiting for the opening action...*";

  return new EmbedBuilder()
    .setTitle(`🔴 LIVE (${statusTag})  •  ${homeName}  ${hScore} — ${aScore}  ${awayName}`)
    .setColor(color)
    .setDescription(
      `⏱️ **${clockLabel} / 90'**  ${buildMinuteBar(minute)}  •  Poss \`${sim.homePossession}% - ${sim.awayPossession}%\`\n\n` +
        `> ${spotlight.replaceAll("\n", "\n> ")}`,
    )
    .addFields({ name: "🎙️ Live Commentary", value: feedLines, inline: false })
    .setImage(step ? step.gifUrl : VERIFIED_FOOTBALL_GIFS.kickoff)
    .setFooter({ text: "Next minute update in 6 seconds..." });
}

export type MessageEditor = (payload: {
  content?: string | null;
  embeds: EmbedBuilder[];
  components: ActionRowBuilder<ButtonBuilder>[];
}) => Promise<void>;

/**
 * Streams a 90-minute match simulation step by step (every 3s per minute milestone)
 * with a live football GIF on every minute update before the full-time scoreboard.
 */
export async function streamLiveMatchSimulation(options: {
  homeName: string;
  awayName: string;
  sim: MatchSimulationResult;
  editMessage: MessageEditor;
  store?: EphemeralStore;
  extraFinalFields?: Array<{ name: string; value: string; inline?: boolean }>;
  tickMs?: number;
}): Promise<void> {
  const { homeName, awayName, sim, editMessage, store, extraFinalFields = [], tickMs = LIVE_MATCH_TICK_MS } = options;
  const steps = buildMatchTimelineSteps(sim);

  // Pre-fetch real scorer GIFs in parallel so 3-second beats never stall mid-match.
  let motmGif: string = VERIFIED_FOOTBALL_GIFS.finesse;
  if (store) {
    await Promise.allSettled([
      ...steps.map(async (step) => {
        if (step.isGoal && step.playerName) {
          step.gifUrl = await fetchPlayerHighlightGif(store, step.playerName, step.gifUrl);
        }
      }),
      fetchPlayerHighlightGif(store, sim.motm.playerName, motmGif).then((url) => {
        motmGif = url;
      }),
    ]);
  }

  const history: string[] = [];
  await editMessage({
    content: null,
    embeds: [buildLiveTickEmbed(homeName, awayName, null, history, sim)],
    components: [],
  });

  for (const step of steps) {
    await delay(tickMs);
    history.push(step.eventText);
    await editMessage({
      content: null,
      embeds: [buildLiveTickEmbed(homeName, awayName, step, history, sim)],
      components: [],
    });
  }

  await delay(tickMs);
  const finalEmbed = buildDuelResultEmbed(homeName, awayName, sim).setImage(motmGif);
  if (extraFinalFields.length > 0) {
    finalEmbed.addFields(...extraFinalFields);
  }
  await editMessage({
    content: null,
    embeds: [finalEmbed],
    components: [],
  });
}
