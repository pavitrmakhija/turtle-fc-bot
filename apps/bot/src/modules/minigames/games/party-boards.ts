import { ActionRowBuilder, ButtonBuilder, ButtonStyle, ComponentType, EmbedBuilder } from "discord.js";
import { awardGameWinner, runGameLobby, sleepCancellable } from "../helpers.js";
import { clearActiveGame, type ActiveGameSession, type FizboGameMeta, type GameLaunchEnv, type GamePlayer, registerActiveGame } from "../types.js";

const WIN_LINES = [
  [0, 1, 2], [3, 4, 5], [6, 7, 8],
  [0, 3, 6], [1, 4, 7], [2, 5, 8],
  [0, 4, 8], [2, 4, 6],
];

/** Evaluates winner (`X` | `O`) or `draw` / `null` for XO and Hot XO. */
export function evaluateXoBoard(board: Array<"X" | "O" | null>, hotMode: boolean): "X" | "O" | "draw" | null {
  for (const [a, b, c] of WIN_LINES) {
    if (board[a!] && board[a!] === board[b!] && board[a!] === board[c!]) return board[a!] ?? null;
  }
  if (!hotMode && board.every((v) => v !== null)) return "draw";
  return null;
}

async function playXoDuel(
  env: GameLaunchEnv,
  session: ActiveGameSession,
  p1: GamePlayer,
  p2: GamePlayer,
  hotMode: boolean,
): Promise<GamePlayer> {
  const board: Array<"X" | "O" | null> = Array(9).fill(null);
  const queue: Record<"X" | "O", number[]> = { X: [], O: [] };
  let turn: "X" | "O" = "X";

  const makePlace = (mark: "X" | "O", cell: number) => {
    if (hotMode && queue[mark].length >= 3) {
      const oldest = queue[mark].shift()!;
      board[oldest] = null;
    }
    board[cell] = mark;
    queue[mark].push(cell);
  };

  const buildRows = (disabled = false) => {
    const oldestNext = hotMode && queue[turn].length >= 3 ? queue[turn][0] : -1;
    const rows: ActionRowBuilder<ButtonBuilder>[] = [];
    for (let r = 0; r < 3; r++) {
      rows.push(
        new ActionRowBuilder<ButtonBuilder>().addComponents(
          [0, 1, 2].map((c) => {
            const idx = r * 3 + c;
            const mark = board[idx];
            const vanishing = idx === oldestNext;
            return new ButtonBuilder()
              .setCustomId(`mg:xo:${session.channelId}:${idx}`)
              .setLabel(mark ? (vanishing ? `${mark}⏳` : mark) : "·")
              .setStyle(mark === "X" ? ButtonStyle.Danger : mark === "O" ? ButtonStyle.Primary : ButtonStyle.Secondary)
              .setDisabled(disabled || mark !== null);
          }),
        ),
      );
    }
    return rows;
  };

  const activePlayer = () => (turn === "X" ? p1 : p2);
  const buildEmbed = (status?: string) =>
    new EmbedBuilder()
      .setColor(hotMode ? 0xf97316 : 0x3b82f6)
      .setTitle(hotMode ? "🔥 Hot XO (Oldest Mark Vanishes!)" : "❌ XO — Tic-Tac-Toe")
      .setDescription(
        status ??
          `❌ **${p1.name}** vs ⭕ **${p2.name}**\nTurn: **${turn}** (${activePlayer().name})`,
      );

  const msg = await env.channel.send({ embeds: [buildEmbed()], components: buildRows(false) });

  return new Promise<GamePlayer>((resolve) => {
    let settled = false;
    const finish = (winner: GamePlayer) => {
      if (settled) return;
      settled = true;
      resolve(winner);
    };

    const pickAiCell = (): number => {
      const empties = board.map((v, i) => (v === null ? i : -1)).filter((i) => i !== -1);
      return empties[Math.floor(Math.random() * empties.length)] ?? 0;
    };

    const stepAiIfNeeded = async (): Promise<void> => {
      if (settled || session.aborted || !activePlayer().isAi) return;
      if (!(await sleepCancellable(700, session))) { finish(p1); return; }
      makePlace(turn, pickAiCell());
      const res = evaluateXoBoard(board, hotMode);
      if (res === "X" || res === "O") {
        const w = res === "X" ? p1 : p2;
        await msg.edit({ embeds: [buildEmbed(`🏆 **${w.name}** wins!`)], components: buildRows(true) }).catch(() => undefined);
        collector.stop();
        finish(w);
        return;
      }
      if (res === "draw") {
        await msg.edit({ embeds: [buildEmbed(`🤝 Draw! Random tiebreak: **${p1.name}** advances!`)], components: buildRows(true) }).catch(() => undefined);
        collector.stop();
        finish(p1);
        return;
      }
      turn = turn === "X" ? "O" : "X";
      await msg.edit({ embeds: [buildEmbed()], components: buildRows(false) }).catch(() => undefined);
      if (activePlayer().isAi) await stepAiIfNeeded();
    };

    const collector = msg.createMessageComponentCollector({ componentType: ComponentType.Button, time: 120_000 });
    session.onStop = () => {
      collector.stop();
      finish(p1);
    };

    collector.on("collect", async (btn) => {
      const curr = activePlayer();
      if (btn.user.id !== curr.id) {
        await btn.reply({ content: `It's **${curr.name}**'s turn!`, ephemeral: true });
        return;
      }
      const cell = Number(btn.customId.split(":")[3]);
      if (board[cell] !== null) return;
      makePlace(turn, cell);
      const res = evaluateXoBoard(board, hotMode);
      if (res === "X" || res === "O") {
        const w = res === "X" ? p1 : p2;
        await btn.update({ embeds: [buildEmbed(`🏆 **${w.name}** wins!`)], components: buildRows(true) });
        collector.stop();
        finish(w);
        return;
      }
      if (res === "draw") {
        const tie = Math.random() < 0.5 ? p1 : p2;
        await btn.update({ embeds: [buildEmbed(`🤝 Draw! Tiebreak winner: **${tie.name}**`)], components: buildRows(true) });
        collector.stop();
        finish(tie);
        return;
      }
      turn = turn === "X" ? "O" : "X";
      await btn.update({ embeds: [buildEmbed()], components: buildRows(false) });
      if (activePlayer().isAi) void stepAiIfNeeded();
    });

    collector.on("end", () => {
      if (!settled) finish(p1);
    });
    if (activePlayer().isAi) void stepAiIfNeeded();
  });
}

/** Runs XO or Hot XO knockout tournament across lobby entrants. */
export async function runXoTournamentGame(env: GameLaunchEnv, meta: FizboGameMeta, hotMode: boolean): Promise<void> {
  const session = registerActiveGame(env.channel.id, env.guildId, meta.key, env.starterId);
  try {
    let bracket = await runGameLobby(env, meta, session, 20);
    if (!bracket || session.aborted) return;

    while (bracket.length > 1 && !session.aborted) {
      const next: GamePlayer[] = [];
      for (let i = 0; i < bracket.length; i += 2) {
        const a = bracket[i]!;
        const b = bracket[i + 1];
        if (!b) { next.push(a); continue; }
        next.push(await playXoDuel(env, session, a, b, hotMode));
        if (session.aborted) return;
      }
      bracket = next;
    }

    const champ = bracket[0];
    if (champ && !session.aborted) {
      const bonus = await awardGameWinner(env.ctx, champ, meta.rewardTuc);
      await env.channel.send(`🏆 **${champ.name}** won the **${meta.name}** tournament${bonus}!`);
    }
  } finally {
    clearActiveGame(env.channel.id, session);
  }
}

/** Runs Fizbo RPS knockout tournament (secret button picks + AI support). */
export async function runRpsTournamentGame(env: GameLaunchEnv, meta: FizboGameMeta): Promise<void> {
  const session = registerActiveGame(env.channel.id, env.guildId, meta.key, env.starterId);
  try {
    let alive = (await runGameLobby(env, meta, session, 20)) ?? [];
    if (alive.length === 0 || session.aborted) return;
    const moves = ["rock", "paper", "scissors"] as const;
    const icon = { rock: "🪨", paper: "📄", scissors: "✂️" } as const;

    let round = 1;
    while (alive.length > 1 && !session.aborted) {
      const next: GamePlayer[] = [];
      for (let i = 0; i < alive.length; i += 2) {
        const p1 = alive[i]!;
        const p2 = alive[i + 1];
        if (!p2) { next.push(p1); continue; }

        const picks = new Map<string, (typeof moves)[number]>();
        if (p1.isAi) picks.set(p1.id, moves[Math.floor(Math.random() * 3)]!);
        if (p2.isAi) picks.set(p2.id, moves[Math.floor(Math.random() * 3)]!);

        if (!p1.isAi || !p2.isAi) {
          const msg = await env.channel.send({
            embeds: [new EmbedBuilder().setColor(0x6366f1).setTitle(`✊ Round ${round}: ${p1.name} vs ${p2.name}`).setDescription("Pick your secret move within **12s**!")],
            components: [
              new ActionRowBuilder<ButtonBuilder>().addComponents(
                moves.map((m) => new ButtonBuilder().setCustomId(`mg:rps:${session.channelId}:${m}`).setEmoji(icon[m]).setLabel(m.toUpperCase()).setStyle(ButtonStyle.Primary)),
              ),
            ],
          });
          const col = msg.createMessageComponentCollector({ componentType: ComponentType.Button, time: 12_000 });
          col.on("collect", async (btn) => {
            if (btn.user.id !== p1.id && btn.user.id !== p2.id) {
              await btn.reply({ content: "Not your match!", ephemeral: true });
              return;
            }
            const mv = btn.customId.split(":")[3] as (typeof moves)[number];
            picks.set(btn.user.id, mv);
            await btn.reply({ content: `Locked ${icon[mv]} **${mv.toUpperCase()}**`, ephemeral: true });
            if (picks.has(p1.id) && picks.has(p2.id)) col.stop("both");
          });
          await new Promise<void>((r) => col.on("end", () => r()));
          await msg.edit({ components: [] }).catch(() => undefined);
        }

        const m1 = picks.get(p1.id) ?? moves[Math.floor(Math.random() * 3)]!;
        const m2 = picks.get(p2.id) ?? moves[Math.floor(Math.random() * 3)]!;
        const p1Wins =
          m1 === m2 ? Math.random() < 0.5 : (m1 === "rock" && m2 === "scissors") || (m1 === "paper" && m2 === "rock") || (m1 === "scissors" && m2 === "paper");
        const w = p1Wins ? p1 : p2;
        await env.channel.send(`${icon[m1]} **${p1.name}** vs **${p2.name}** ${icon[m2]} → **${w.name}** advances!`);
        next.push(w);
      }
      alive = next;
      round++;
    }

    const champ = alive[0];
    if (champ && !session.aborted) {
      const bonus = await awardGameWinner(env.ctx, champ, meta.rewardTuc);
      await env.channel.send(`🏆 **${champ.name}** won the **RPS Tournament**${bonus}!`);
    }
  } finally {
    clearActiveGame(env.channel.id, session);
  }
}

/** Runs Fizbo 2-team 3-round Dice showdown. */
export async function runTeamDiceGame(env: GameLaunchEnv, meta: FizboGameMeta): Promise<void> {
  const session = registerActiveGame(env.channel.id, env.guildId, meta.key, env.starterId);
  try {
    const players = await runGameLobby(env, meta, session, 20);
    if (!players || session.aborted) return;

    const red = players.filter((_, i) => i % 2 === 0);
    const blue = players.filter((_, i) => i % 2 === 1);
    let redTotal = 0;
    let blueTotal = 0;

    for (let r = 1; r <= 3; r++) {
      if (session.aborted) return;
      const rolls = new Map<string, number>();
      for (const p of players.filter((x) => x.isAi)) rolls.set(p.id, 1 + Math.floor(Math.random() * 6));

      const msg = await env.channel.send({
        embeds: [new EmbedBuilder().setColor(0xf59e0b).setTitle(`🎲 Team Dice — Round ${r}/3`).setDescription(`🔴 **Red:** ${redTotal} pts | 🔵 **Blue:** ${blueTotal} pts\nClick **🎲 Roll** within **12s**!`)],
        components: [new ActionRowBuilder<ButtonBuilder>().addComponents(new ButtonBuilder().setCustomId(`mg:dice:${session.channelId}:${r}`).setLabel("🎲 Roll Dice").setStyle(ButtonStyle.Success))],
      });

      const col = msg.createMessageComponentCollector({ componentType: ComponentType.Button, time: 12_000 });
      col.on("collect", async (btn) => {
        if (!players.some((p) => p.id === btn.user.id)) { await btn.reply({ content: "You aren't in this match.", ephemeral: true }); return; }
        if (rolls.has(btn.user.id)) { await btn.reply({ content: `Already rolled **${rolls.get(btn.user.id)}** this round!`, ephemeral: true }); return; }
        const val = 1 + Math.floor(Math.random() * 6);
        rolls.set(btn.user.id, val);
        await btn.reply({ content: `🎲 You rolled a **${val}**!`, ephemeral: true });
      });

      if (!(await sleepCancellable(12_500, session))) return;
      col.stop();
      await msg.edit({ components: [] }).catch(() => undefined);
      for (const p of players) if (!rolls.has(p.id)) rolls.set(p.id, 1 + Math.floor(Math.random() * 6));
      const rSum = red.reduce((acc, p) => acc + (rolls.get(p.id) ?? 0), 0);
      const bSum = blue.reduce((acc, p) => acc + (rolls.get(p.id) ?? 0), 0);
      redTotal += rSum;
      blueTotal += bSum;
      await env.channel.send(`📊 Round ${r}: 🔴 Red **+${rSum}** | 🔵 Blue **+${bSum}**`);
    }

    const winningTeam = redTotal >= blueTotal ? red : blue;
    const perHuman = Math.max(80, Math.floor(meta.rewardTuc / Math.max(1, winningTeam.filter((x) => !x.isAi).length)));
    const lines: string[] = [];
    for (const w of winningTeam) lines.push(`${w.name}${await awardGameWinner(env.ctx, w, perHuman)}`);
    await env.channel.send(`🏆 **${redTotal >= blueTotal ? "🔴 Red" : "🔵 Blue"} Team Wins** (${redTotal} vs ${blueTotal})!\nWinners: ${lines.join(", ")}`);
  } finally {
    clearActiveGame(env.channel.id, session);
  }
}
