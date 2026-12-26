import { renderSvgToPng } from "@turtle/card-renderer";
import { ActionRowBuilder, AttachmentBuilder, ButtonBuilder, ButtonStyle, ComponentType, EmbedBuilder } from "discord.js";
import { EXTRA_FLAGS, GEO_SPOTS } from "../data/countries.js";
import { COLOR_SWATCHES, FAST_TYPE_PHRASES, FIND_EMOJI_POOL, WORD_PUZZLES } from "../data/words-drawings.js";
import { awaitFirstMatch, awardGameWinner, normalizeGuess, sendInitialGameMessage, sleepCancellable } from "../helpers.js";
import { clearActiveGame, type FizboGameMeta, type GameLaunchEnv, registerActiveGame } from "../types.js";

/** Runs Fizbo's signature Fast Click 4x4 reflex button mini-game with exact ms tracking. */
async function runFastClick(env: GameLaunchEnv, meta: FizboGameMeta, sid: string) {
  const target = Math.floor(Math.random() * 16);
  const buildGrid = (revealed: boolean, disabled = false) =>
    [0, 1, 2, 3].map((r) =>
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        [0, 1, 2, 3].map((c) => {
          const idx = r * 4 + c;
          const isGreen = revealed && idx === target;
          return new ButtonBuilder()
            .setCustomId(`mg:fc:${sid}:${idx}`)
            .setLabel(isGreen ? "CLICK!" : "·")
            .setStyle(isGreen ? ButtonStyle.Success : ButtonStyle.Secondary)
            .setDisabled(disabled);
        }),
      ),
    );

  const msg = await sendInitialGameMessage(env, {
    content: "⏳ **Fast Click:** Wait for the **GREEN** button...",
    components: buildGrid(false, false),
  });
  if (!msg) return;

  let greenAt = 0;
  let winner: { id: string; name: string; ms: number } | null = null;
  const col = msg.createMessageComponentCollector({ componentType: ComponentType.Button, time: 15_000 });
  const disqualified = new Set<string>();

  const greenTimer = setTimeout(() => {
    greenAt = Date.now();
    void msg.edit({ content: "🟢 **CLICK THE GREEN BUTTON NOW!**", components: buildGrid(true, false) }).catch(() => undefined);
  }, 1500 + Math.floor(Math.random() * 2300));

  await new Promise<void>((done) => {
    col.on("collect", async (btn) => {
      if (disqualified.has(btn.user.id)) {
        await btn.reply({ content: "Disqualified for false-start!", ephemeral: true });
        return;
      }
      if (!greenAt) {
        disqualified.add(btn.user.id);
        await btn.reply({ content: "❌ Too early! Wait until it turns green.", ephemeral: true });
        return;
      }
      const idx = Number(btn.customId.split(":")[3]);
      if (idx !== target) {
        await btn.reply({ content: "Wrong square!", ephemeral: true });
        return;
      }
      winner = { id: btn.user.id, name: btn.user.username, ms: Date.now() - greenAt };
      await btn.update({ components: buildGrid(true, true) });
      col.stop("won");
    });
    col.on("end", () => done());
  });
  clearTimeout(greenTimer);

  if (winner) {
    const w = winner as { id: string; name: string; ms: number };
    const reward = await awardGameWinner(env.ctx, { id: w.id, name: w.name, isAi: false }, meta.rewardTuc);
    await env.channel.send(`⚡ <@${w.id}> reacted in **${w.ms}ms** and won${reward}!`);
  } else {
    await msg.edit({ content: "⏰ Nobody clicked in time!", components: buildGrid(true, true) }).catch(() => undefined);
  }
}

/** Runs Fizbo's rendered PNG Guess The Color mini-game. */
async function runGuessColor(env: GameLaunchEnv, meta: FizboGameMeta, sid: string) {
  const pool = [...COLOR_SWATCHES].sort(() => Math.random() - 0.5).slice(0, 4);
  const target = pool[Math.floor(Math.random() * pool.length)]!;
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="360" height="160" viewBox="0 0 360 160">` +
    `<rect width="360" height="160" rx="18" fill="${target.hex}"/>` +
    `</svg>`;
  const png = renderSvgToPng(svg);

  const msg = await sendInitialGameMessage(env, {
    embeds: [
      new EmbedBuilder()
        .setColor(0x6366f1)
        .setTitle("🌈 Guess The Color")
        .setDescription("Pick the exact name for this color within **15s**!")
        .setImage("attachment://swatch.png"),
    ],
    files: [new AttachmentBuilder(png, { name: "swatch.png" })],
    components: [
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        pool.map((c) => new ButtonBuilder().setCustomId(`mg:col:${sid}:${c.name}`).setLabel(c.name).setStyle(ButtonStyle.Secondary)),
      ),
    ],
  });
  if (!msg) return;

  let won: { id: string; name: string } | null = null;
  const col = msg.createMessageComponentCollector({ componentType: ComponentType.Button, time: 15_000 });
  await new Promise<void>((done) => {
    col.on("collect", async (btn) => {
      const pick = btn.customId.split(":")[3];
      if (pick === target.name) {
        won = { id: btn.user.id, name: btn.user.username };
        await btn.update({ components: [] });
        col.stop("won");
      } else {
        await btn.reply({ content: "❌ Wrong shade!", ephemeral: true });
      }
    });
    col.on("end", () => done());
  });

  if (won) {
    const w = won as { id: string; name: string };
    const reward = await awardGameWinner(env.ctx, { id: w.id, name: w.name, isAi: false }, meta.rewardTuc);
    await env.channel.send(`🌈 <@${w.id}> matched **${target.name}** (\`${target.hex}\`)${reward}!`);
  } else {
    await msg.edit({ components: [] }).catch(() => undefined);
    await env.channel.send(`⏰ Time's up! The color was **${target.name}** (\`${target.hex}\`).`);
  }
}

/** Runs all 11 fast-paced Fizbo Mini-Games cleanly. */
export async function runQuickMiniGame(env: GameLaunchEnv, meta: FizboGameMeta): Promise<void> {
  const session = registerActiveGame(env.channel.id, env.guildId, meta.key, env.starterId);
  const sid = `${env.channel.id}_${Date.now()}`;
  try {
    if (meta.key === "fast-click") return await runFastClick(env, meta, sid);
    if (meta.key === "guess-color") return await runGuessColor(env, meta, sid);

    if (meta.key === "guess-flag") {
      const allFlags = [...GEO_SPOTS, ...EXTRA_FLAGS];
      const f = allFlags[Math.floor(Math.random() * allFlags.length)]!;
      const valid = [normalizeGuess(f.country), ...f.aliases.map(normalizeGuess)];
      await sendInitialGameMessage(env, {
        embeds: [
          new EmbedBuilder()
            .setColor(0x0ea5e9)
            .setTitle("🏳️ Guess The Flag")
            .setDescription("Name this country in chat within **20 seconds**!")
            .setImage(`https://flagcdn.com/w640/${f.iso}.png`),
        ],
      });
      const hit = await awaitFirstMatch(env.channel, session, (m) => valid.includes(normalizeGuess(m.content)), 20_000);
      if (hit) {
        const bonus = await awardGameWinner(env.ctx, { id: hit.author.id, name: hit.author.username, isAi: false }, meta.rewardTuc);
        await env.channel.send(`✅ <@${hit.author.id}> named **${f.country}**${bonus}!`);
      } else if (!session.aborted) {
        await env.channel.send(`⏰ Time's up! That flag is **${f.country}**.`);
      }
      return;
    }

    let prompt = "";
    let answer = "";
    let display = "";
    let checkExactEmoji = false;

    if (meta.key === "find-emoji") {
      const target = FIND_EMOJI_POOL[Math.floor(Math.random() * FIND_EMOJI_POOL.length)]!;
      answer = target;
      checkExactEmoji = true;
      prompt = `😎 **Find the Emoji:** Send this exact emoji first → ${target}`;
    } else if (meta.key === "fast-type") {
      const phrase = FAST_TYPE_PHRASES[Math.floor(Math.random() * FAST_TYPE_PHRASES.length)]!;
      answer = phrase;
      // Insert zero-width space between characters in embed preview so copy-paste can't cheat
      display = phrase.split("").join("\u200B");
      prompt = `⌨️ **Fast Type:** Type this exact sentence cleanly:\n\`${display}\``;
    } else if (meta.key === "text-split") {
      const phrase = FAST_TYPE_PHRASES[Math.floor(Math.random() * FAST_TYPE_PHRASES.length)]!;
      answer = phrase;
      prompt = `✂️ **Text Split:** Add spaces back into:\n\`${phrase.replace(/\s+/g, "")}\``;
    } else if (meta.key === "merge-text") {
      const word = WORD_PUZZLES[Math.floor(Math.random() * WORD_PUZZLES.length)]!;
      const mid = Math.ceil(word.length / 2);
      answer = word;
      prompt = `🧩 **Merge Text:** Combine into one word:\n\`${word.slice(0, mid).toUpperCase()}\` + \`${word.slice(mid).toUpperCase()}\``;
    } else if (meta.key === "text-reverse") {
      const word = WORD_PUZZLES[Math.floor(Math.random() * WORD_PUZZLES.length)]!;
      answer = word;
      prompt = `🔄 **Text Reverse:** Unreverse this word:\n\`${word.split("").reverse().join("")}\``;
    } else if (meta.key === "find-letter") {
      const pairs = [["O", "0"], ["I", "l"], ["B", "8"], ["S", "5"], ["Z", "2"]] as const;
      const [odd, fill] = pairs[Math.floor(Math.random() * pairs.length)]!;
      const cells = Array(35).fill(fill);
      cells[Math.floor(Math.random() * 35)] = odd;
      const grid = [0, 7, 14, 21, 28].map((s) => cells.slice(s, s + 7).join(" ")).join("\n");
      answer = odd;
      prompt = `🔍 **Find Letter:** Find the 1 odd character hidden in this grid and send it in chat!\n\`\`\`\n${grid}\n\`\`\``;
    } else if (meta.key === "correct-letter") {
      const word = WORD_PUZZLES[Math.floor(Math.random() * WORD_PUZZLES.length)]!;
      const masked = word
        .split("")
        .map((ch, i) => (i === 0 || i === word.length - 1 || i % 3 === 0 ? ch.toUpperCase() : "_"))
        .join(" ");
      answer = word;
      prompt = `🅰️ **Correct Letter:** Complete the full word:\n\`${masked}\``;
    } else {
      // sort-numbers
      const nums = Array.from({ length: 6 }, () => 5 + Math.floor(Math.random() * 90));
      answer = [...nums].sort((a, b) => a - b).join(" ");
      prompt = `🔢 **Sort Numbers (low → high):** Reply separated by spaces:\n\`${nums.join("  ")}\``;
    }

    await sendInitialGameMessage(env, {
      embeds: [new EmbedBuilder().setColor(0x22c55e).setTitle(`${meta.emoji} ${meta.name}`).setDescription(`${prompt}\n\n⏳ **20 seconds!**`)],
    });
    if (!(await sleepCancellable(50, session))) return;

    const hit = await awaitFirstMatch(
      env.channel,
      session,
      (m) => {
        const clean = m.content.replace(/\u200B/g, "").trim();
        if (checkExactEmoji) return clean === answer;
        if (meta.key === "find-letter") return clean === answer || clean.toLowerCase() === answer.toLowerCase();
        if (meta.key === "sort-numbers") return clean.replace(/[\s,]+/g, " ") === answer;
        return normalizeGuess(clean) === normalizeGuess(answer);
      },
      20_000,
    );

    if (hit) {
      const reward = await awardGameWinner(env.ctx, { id: hit.author.id, name: hit.author.username, isAi: false }, meta.rewardTuc);
      await env.channel.send(`✅ <@${hit.author.id}> got **${answer}** first${reward}!`);
    } else if (!session.aborted) {
      await env.channel.send(`⏰ Time's up! Answer: **${answer}**`);
    }
  } finally {
    clearActiveGame(env.channel.id, session);
  }
}
