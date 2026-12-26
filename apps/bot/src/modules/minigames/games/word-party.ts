import { renderSvgToPng } from "@turtle/card-renderer";
import { AttachmentBuilder, EmbedBuilder } from "discord.js";
import { DRAW_PUZZLES, REPLICA_CATEGORIES, SEMANTLE_WORDS } from "../data/words-drawings.js";
import { awaitFirstMatch, awardGameWinner, normalizeGuess, sendInitialGameMessage, sleepCancellable } from "../helpers.js";
import { clearActiveGame, type FizboGameMeta, type GameLaunchEnv, registerActiveGame } from "../types.js";

function renderDrawingFrame(layers: string[], stage: number, caption: string): Buffer {
  const active = layers.slice(0, stage).join("");
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="280" viewBox="0 0 400 280">` +
    `<rect width="400" height="280" rx="16" fill="#0f172a"/>` +
    `<rect x="10" y="10" width="380" height="260" rx="12" fill="#1e293b" stroke="#334155" stroke-width="2"/>` +
    `<g transform="translate(0, 10)">${active}</g>` +
    `<text x="24" y="34" font-family="sans-serif" font-size="14" font-weight="700" fill="#94a3b8">${caption}</text>` +
    `</svg>`;
  return renderSvgToPng(svg);
}

/** Runs Fizbo's progressive multi-stage Guess The Draw game across 3 rounds. */
export async function runGuessDrawGame(env: GameLaunchEnv, meta: FizboGameMeta): Promise<void> {
  const session = registerActiveGame(env.channel.id, env.guildId, meta.key, env.starterId);
  try {
    const puzzles = [...DRAW_PUZZLES].sort(() => Math.random() - 0.5).slice(0, 3);
    const scores = new Map<string, { name: string; pts: number }>();

    await sendInitialGameMessage(env, {
      embeds: [
        new EmbedBuilder()
          .setColor(0xa855f7)
          .setTitle("🎨 Guess The Draw (3 Rounds)")
          .setDescription("Watch the sketch draw itself stage-by-stage and type the **word** in chat first!"),
      ],
    });

    for (let i = 0; i < puzzles.length; i++) {
      if (session.aborted) return;
      const p = puzzles[i]!;
      const valid = [normalizeGuess(p.word), ...p.aliases.map(normalizeGuess)];
      const png1 = renderDrawingFrame(p.layers, 1, `Round ${i + 1}/3 • Stage 1/3`);
      const embed = new EmbedBuilder()
        .setColor(0xa855f7)
        .setTitle(`🎨 Round ${i + 1}/3 — What is this drawing?`)
        .setFooter({ text: `Category Hint: ${p.hint}` })
        .setImage("attachment://draw1.png");

      const msg = await env.channel.send({ embeds: [embed], files: [new AttachmentBuilder(png1, { name: "draw1.png" })] });

      const t2 = setTimeout(() => {
        if (session.aborted) return;
        const png2 = renderDrawingFrame(p.layers, 2, `Round ${i + 1}/3 • Stage 2/3`);
        void msg.edit({
          embeds: [EmbedBuilder.from(embed).setImage("attachment://draw2.png")],
          files: [new AttachmentBuilder(png2, { name: "draw2.png" })],
        }).catch(() => undefined);
      }, 7_000);

      const t3 = setTimeout(() => {
        if (session.aborted) return;
        const png3 = renderDrawingFrame(p.layers, 3, `Round ${i + 1}/3 • Stage 3/3`);
        void msg.edit({
          embeds: [EmbedBuilder.from(embed).setImage("attachment://draw3.png")],
          files: [new AttachmentBuilder(png3, { name: "draw3.png" })],
        }).catch(() => undefined);
      }, 14_000);

      const hit = await awaitFirstMatch(env.channel, session, (m) => valid.includes(normalizeGuess(m.content)), 24_000);
      clearTimeout(t2);
      clearTimeout(t3);
      if (session.aborted) return;

      if (hit) {
        const cur = scores.get(hit.author.id) ?? { name: hit.author.username, pts: 0 };
        scores.set(hit.author.id, { name: hit.author.username, pts: cur.pts + 1 });
        await env.channel.send(`✅ <@${hit.author.id}> guessed **${p.word.toUpperCase()}**!`);
      } else {
        await env.channel.send(`⏰ Time's up! The drawing was **${p.word.toUpperCase()}**.`);
      }
      if (i < puzzles.length - 1 && !(await sleepCancellable(2000, session))) return;
    }

    const ranking = Array.from(scores.entries()).sort((a, b) => b[1].pts - a[1].pts);
    const champ = ranking[0];
    const bonus = champ
      ? await awardGameWinner(env.ctx, { id: champ[0], name: champ[1].name, isAi: false }, meta.rewardTuc)
      : "";
    await env.channel.send(
      ranking.length === 0
        ? "🎨 Match ended with no points scored!"
        : `🏆 **Guess The Draw Winner:** <@${champ![0]}> (${champ![1].pts} pts)${bonus}!`,
    );
  } finally {
    clearActiveGame(env.channel.id, session);
  }
}

/** Scores similarity (0–99) between a chat guess and Semantle target using semantic sets + character overlap. */
export function scoreWordCloseness(guess: string, item: (typeof SEMANTLE_WORDS)[number]): number {
  const g = normalizeGuess(guess);
  const t = normalizeGuess(item.word);
  if (g === t) return 100;
  if (item.hot.includes(g)) return 82 + (g.charCodeAt(0) % 15);
  if (item.warm.includes(g)) return 52 + (g.charCodeAt(0) % 22);

  // Compute Dice bigram similarity fallback so any word gets dynamic heat feedback
  const bigrams = (s: string) => new Set(Array.from({ length: Math.max(0, s.length - 1) }, (_, i) => s.slice(i, i + 2)));
  const bg1 = bigrams(g);
  const bg2 = bigrams(t);
  let overlap = 0;
  for (const b of bg1) if (bg2.has(b)) overlap++;
  const dice = bg1.size + bg2.size > 0 ? Math.round((2 * overlap * 48) / (bg1.size + bg2.size)) : 0;
  const lengthBonus = Math.abs(g.length - t.length) <= 1 ? 6 : 0;
  return Math.min(49, dice + lengthBonus);
}

/** Runs Fizbo's Semantle-style Guess The Word game with live hot/cold percentages. */
export async function runGuessWordGame(env: GameLaunchEnv, meta: FizboGameMeta): Promise<void> {
  const session = registerActiveGame(env.channel.id, env.guildId, meta.key, env.starterId);
  try {
    const item = SEMANTLE_WORDS[Math.floor(Math.random() * SEMANTLE_WORDS.length)]!;
    const target = normalizeGuess(item.word);
    const bestGuesses: Array<{ word: string; score: number; by: string }> = [];

    const msg = await sendInitialGameMessage(env, {
      embeds: [
        new EmbedBuilder()
          .setColor(0xec4899)
          .setTitle("🧠 Guess The Word (Semantle Hot/Cold)")
          .setDescription(
            `Type **single words** in chat! Every guess scores closeness from **0% to 100%**.\n` +
              `Hint: **${item.hint}** • Time limit: **45s**`,
          ),
      ],
    });

    const collector = env.channel.createMessageCollector({
      filter: (m: { author: { bot: boolean }; content: string }) =>
        !m.author.bot && !session.aborted && /^[a-zA-Z]{2,20}$/.test(m.content.trim()),
      time: 45_000,
    });

    let winner: { id: string; name: string } | null = null;
    await new Promise<void>((done) => {
      session.onStop = () => {
        collector.stop("aborted");
        done();
      };
      collector.on("collect", async (m: { author: { id: string; username: string }; content: string }) => {
        const w = normalizeGuess(m.content);
        const pct = scoreWordCloseness(w, item);
        if (pct === 100) {
          winner = { id: m.author.id, name: m.author.username };
          collector.stop("cracked");
          return;
        }
        const badge = pct >= 80 ? "🌋 BOILING" : pct >= 50 ? "🔥 HOT" : pct >= 25 ? "🌤️ WARM" : "🥶 COLD";
        if (!bestGuesses.some((b) => b.word === w)) {
          bestGuesses.push({ word: w, score: pct, by: m.author.username });
          bestGuesses.sort((a, b) => b.score - a.score);
        }
        const topLines = bestGuesses.slice(0, 6).map((b) => `• \`${b.word}\` — **${b.score}%** (${b.by})`).join("\n");
        await msg?.edit({
          embeds: [
            new EmbedBuilder()
              .setColor(pct >= 50 ? 0xf97316 : 0x3b82f6)
              .setTitle("🧠 Guess The Word — Live Heat Board")
              .setDescription(
                `Hint: **${item.hint}** | Latest: \`${w}\` **${pct}%** ${badge}\n\n**Top Closest Guesses:**\n${topLines}`,
              ),
          ],
        }).catch(() => undefined);
      });
      collector.on("end", () => done());
    });

    if (session.aborted) return;
    if (winner) {
      const won = winner as { id: string; name: string };
      const reward = await awardGameWinner(env.ctx, { id: won.id, name: won.name, isAi: false }, meta.rewardTuc);
      await env.channel.send(`🎉 <@${won.id}> cracked the secret word **${target.toUpperCase()}**${reward}!`);
    } else {
      await env.channel.send(`⏰ Time's up! The secret word was **${target.toUpperCase()}**.`);
    }
  } finally {
    clearActiveGame(env.channel.id, session);
  }
}

/** Runs Fizbo's Replica (Scattergories): Category + starting letter for 4 quick rounds. */
export async function runReplicaGame(env: GameLaunchEnv, meta: FizboGameMeta): Promise<void> {
  const session = registerActiveGame(env.channel.id, env.guildId, meta.key, env.starterId);
  try {
    const letters = "ABCDEFGHLMNPRST";
    const cats = [...REPLICA_CATEGORIES].sort(() => Math.random() - 0.5).slice(0, 4);
    const scores = new Map<string, { name: string; pts: number }>();

    await sendInitialGameMessage(env, {
      embeds: [
        new EmbedBuilder()
          .setColor(0x14b8a6)
          .setTitle("📝 Replica — Fast Category Challenge (4 Rounds)")
          .setDescription("Reply first with a valid word matching the **Category** & **Starting Letter**!"),
      ],
    });

    for (let i = 0; i < cats.length; i++) {
      if (session.aborted) return;
      const letter = letters[Math.floor(Math.random() * letters.length)]!;
      const cat = cats[i]!;
      await env.channel.send(`📝 **Round ${i + 1}/4:** Name a **${cat}** starting with letter **\`${letter}\`** (**15s**)!`);

      const match = await awaitFirstMatch(
        env.channel,
        session,
        (m) => {
          const clean = m.content.trim();
          return clean.length >= 2 && clean.length <= 32 && clean[0]!.toUpperCase() === letter && /^[a-zA-Z\s'-]+$/.test(clean);
        },
        15_000,
      );
      if (session.aborted) return;
      if (match) {
        const cur = scores.get(match.author.id) ?? { name: match.author.username, pts: 0 };
        scores.set(match.author.id, { name: match.author.username, pts: cur.pts + 1 });
        await env.channel.send(`✅ <@${match.author.id}> answered **${match.content.trim()}**! (+1 pt)`);
      } else {
        await env.channel.send("⏰ No valid answer in time!");
      }
      if (i < cats.length - 1 && !(await sleepCancellable(1500, session))) return;
    }

    const ranking = Array.from(scores.entries()).sort((a, b) => b[1].pts - a[1].pts);
    const champ = ranking[0];
    const reward = champ
      ? await awardGameWinner(env.ctx, { id: champ[0], name: champ[1].name, isAi: false }, meta.rewardTuc)
      : "";
    await env.channel.send(
      ranking.length === 0 ? "📝 Nobody scored in Replica!" : `🏆 **Replica Winner:** <@${champ![0]}> (${champ![1].pts} pts)${reward}!`,
    );
  } finally {
    clearActiveGame(env.channel.id, session);
  }
}
