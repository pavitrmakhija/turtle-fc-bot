import { AttachmentBuilder, EmbedBuilder } from "discord.js";
import { GEO_SPOTS, fetchGeoPhoto, type GeoSpot } from "../data/countries.js";
import { awardGameWinner, distanceKm, normalizeGuess, sendInitialGameMessage, sleepCancellable } from "../helpers.js";
import { clearActiveGame, type FizboGameMeta, type GameLaunchEnv, registerActiveGame } from "../types.js";

function findMatchingCountry(input: string): GeoSpot | null {
  const clean = normalizeGuess(input);
  if (!clean || clean.length < 2) return null;
  return (
    GEO_SPOTS.find(
      (s) =>
        normalizeGuess(s.country) === clean ||
        s.aliases.some((a) => normalizeGuess(a) === clean),
    ) ?? null
  );
}

/** Runs Fizbo's GeoGuessr-style multi-round Guess The Country challenge using real street/landmark photos. */
export async function runGuessCountryGame(env: GameLaunchEnv, meta: FizboGameMeta, rounds = 4): Promise<void> {
  const session = registerActiveGame(env.channel.id, env.guildId, meta.key, env.starterId);
  try {
    const picked = [...GEO_SPOTS].sort(() => Math.random() - 0.5).slice(0, rounds);
    const scores = new Map<string, { name: string; pts: number }>();

    await sendInitialGameMessage(env, {
      embeds: [
        new EmbedBuilder()
          .setColor(0x0ea5e9)
          .setTitle("🌍 Guess The Country (GeoGuessr Mode)")
          .setDescription(
            `**${rounds} rounds** starting now!\n` +
              "• Type the **country name** in chat (**25s per round**)\n" +
              "• Exact match = **+3 pts** | Closest distance (km) = **+1 pt**!",
          ),
      ],
    });

    for (let i = 0; i < picked.length; i++) {
      if (session.aborted) return;
      const spot = picked[i]!;
      const photo = await fetchGeoPhoto(spot);
      const embed = new EmbedBuilder()
        .setColor(0x0284c7)
        .setTitle(`🌍 Round ${i + 1}/${rounds} — Where in the world is this?`)
        .setDescription("Type your **country** guess in chat within **25 seconds**!")
        .setFooter({ text: "Hint drops after 12 seconds if unguessed" });

      const files: AttachmentBuilder[] = [];
      if (photo) {
        files.push(new AttachmentBuilder(photo.buffer, { name: photo.filename }));
        embed.setImage(`attachment://${photo.filename}`);
      } else {
        embed.setDescription(`Region clue: **${spot.region}** — *${spot.clue}*\nType your **country** guess in chat!`);
      }

      const roundMsg = await env.channel.send({ embeds: [embed], files });
      const guesses = new Map<string, { name: string; spot: GeoSpot; km: number }>();
      let exactWinner: { id: string; name: string } | null = null;

      const hintTimer = setTimeout(() => {
        if (!session.aborted && !exactWinner) {
          void roundMsg.edit({
            embeds: [embed.setFooter({ text: `💡 Clue: ${spot.region} — ${spot.clue}` })],
          }).catch(() => undefined);
        }
      }, 12_000);

      try {
        const collector = env.channel.createMessageCollector({
          filter: (m: { author: { bot: boolean } }) => !m.author.bot && !session.aborted,
          time: 25_000,
        });

        await new Promise<void>((done) => {
          session.onStop = () => {
            collector.stop("aborted");
            done();
          };
          collector.on("collect", (m: { author: { id: string; username: string }; content: string; react?: Function }) => {
            const matched = findMatchingCountry(m.content);
            if (!matched) return;
            const km = matched.country === spot.country ? 0 : distanceKm(matched.lat, matched.lon, spot.lat, spot.lon);
            guesses.set(m.author.id, { name: m.author.username, spot: matched, km });
            if (km === 0 && !exactWinner) {
              exactWinner = { id: m.author.id, name: m.author.username };
              collector.stop("exact");
            }
          });
          collector.on("end", () => done());
        });
      } finally {
        clearTimeout(hintTimer);
      }

      if (session.aborted) return;

      if (exactWinner) {
        const winner = exactWinner as { id: string; name: string };
        const prev = scores.get(winner.id) ?? { name: winner.name, pts: 0 };
        scores.set(winner.id, { name: winner.name, pts: prev.pts + 3 });
        await env.channel.send(
          `🎯 <@${winner.id}> nailed it! Answer: **${spot.country}** (${spot.city}) **+3 pts**!`,
        );
      } else {
        const closest = Array.from(guesses.entries()).sort((a, b) => a[1].km - b[1].km)[0];
        if (closest) {
          const [cid, g] = closest;
          const prev = scores.get(cid) ?? { name: g.name, pts: 0 };
          scores.set(cid, { name: g.name, pts: prev.pts + 1 });
          await env.channel.send(
            `⏰ Time's up! Answer was **${spot.country}** (${spot.city}).\n` +
              `📍 Closest guess: <@${cid}> with **${g.spot.country}** (**${g.km.toLocaleString()} km** away) **+1 pt**!`,
          );
        } else {
          await env.channel.send(`⏰ Time's up! Answer was **${spot.country}** (${spot.city}).`);
        }
      }

      if (i < picked.length - 1 && !(await sleepCancellable(2500, session))) return;
    }

    const ranking = Array.from(scores.entries()).sort((a, b) => b[1].pts - a[1].pts);
    const champ = ranking[0];
    const reward = champ
      ? await awardGameWinner(env.ctx, { id: champ[0], name: champ[1].name, isAi: false }, meta.rewardTuc)
      : "";

    await env.channel.send({
      embeds: [
        new EmbedBuilder()
          .setColor(0x22c55e)
          .setTitle("🏆 Guess The Country — Final Standings")
          .setDescription(
            ranking.length === 0
              ? "Nobody scored this game!"
              : ranking
                  .map(([id, s], idx) => `${idx === 0 ? "🥇" : idx === 1 ? "🥈" : "🥉"} <@${id}> — **${s.pts} pts**${idx === 0 ? reward : ""}`)
                  .join("\n"),
          ),
      ],
    });
  } finally {
    clearActiveGame(env.channel.id, session);
  }
}
