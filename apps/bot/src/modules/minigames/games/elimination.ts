import { ActionRowBuilder, ButtonBuilder, ButtonStyle, ComponentType, EmbedBuilder } from "discord.js";
import { awardGameWinner, runGameLobby, sleepCancellable } from "../helpers.js";
import { clearActiveGame, type FizboGameMeta, type GameLaunchEnv, type GamePlayer, registerActiveGame } from "../types.js";

/** Runs Fizbo's Roulette elimination showdown: random shooter knocks out 1 rival per round. */
export async function runRouletteGame(env: GameLaunchEnv, meta: FizboGameMeta): Promise<void> {
  const session = registerActiveGame(env.channel.id, env.guildId, meta.key, env.starterId);
  try {
    const lobby = await runGameLobby(env, meta, session, 20);
    if (!lobby || session.aborted) return;
    let alive: GamePlayer[] = lobby;

    let round = 1;
    while (alive.length > 1 && !session.aborted) {
      const shooter = alive[Math.floor(Math.random() * alive.length)]!;
      const targets = alive.filter((p) => p.id !== shooter.id);
      let victim: GamePlayer = targets[Math.floor(Math.random() * targets.length)]!;

      if (!shooter.isAi) {
        const msg = await env.channel.send({
          embeds: [
            new EmbedBuilder()
              .setColor(0xdc2626)
              .setTitle(`🔫 Roulette — Round ${round}`)
              .setDescription(`**${shooter.name}** holds the trigger!\nPick someone to eliminate within **15s**:`),
          ],
          components: [
            new ActionRowBuilder<ButtonBuilder>().addComponents(
              targets.slice(0, 5).map((t) =>
                new ButtonBuilder().setCustomId(`mg:rr:${session.channelId}:${t.id}`).setLabel(t.name.slice(0, 20)).setStyle(ButtonStyle.Danger),
              ),
            ),
          ],
        });
        const col = msg.createMessageComponentCollector({ componentType: ComponentType.Button, time: 15_000 });
        col.on("collect", async (btn) => {
          if (btn.user.id !== shooter.id) {
            await btn.reply({ content: `Only **${shooter.name}** holds the trigger!`, ephemeral: true });
            return;
          }
          const picked = targets.find((t) => t.id === btn.customId.split(":")[3]);
          if (picked) victim = picked;
          await btn.update({ components: [] });
          col.stop("shot");
        });
        await new Promise<void>((r) => col.on("end", () => r()));
        await msg.edit({ components: [] }).catch(() => undefined);
      } else if (!(await sleepCancellable(1500, session))) return;

      alive = alive.filter((p) => p.id !== victim.id);
      await env.channel.send(`💥 **${shooter.name}** eliminated **${victim.name}**! (${alive.length} remaining)`);
      round++;
      if (alive.length > 1 && !(await sleepCancellable(1500, session))) return;
    }

    const winner = alive[0];
    if (winner && !session.aborted) {
      const reward = await awardGameWinner(env.ctx, winner, meta.rewardTuc);
      await env.channel.send(`🏆 **${winner.name}** survived Roulette and won${reward}!`);
    }
  } finally {
    clearActiveGame(env.channel.id, session);
  }
}

/** Runs Fizbo's Musical Chairs race with trap chairs & button scramble. */
export async function runChairsGame(env: GameLaunchEnv, meta: FizboGameMeta): Promise<void> {
  const session = registerActiveGame(env.channel.id, env.guildId, meta.key, env.starterId);
  try {
    const lobby = await runGameLobby(env, meta, session, 20);
    if (!lobby || session.aborted) return;
    let alive: GamePlayer[] = lobby;

    let round = 1;
    while (alive.length > 1 && !session.aborted) {
      const seats = Math.max(1, alive.length - 1);
      const trapSeat = Math.floor(Math.random() * Math.min(5, seats + 1));

      const waitMsg = await env.channel.send(`🎵 **Round ${round}** (${alive.length} players) — Walking around **${seats} chairs**...`);
      if (!(await sleepCancellable(1800 + Math.floor(Math.random() * 2000), session))) return;

      const safeSeated: GamePlayer[] = [];
      const trapped: GamePlayer[] = [];
      const totalButtons = Math.min(5, seats + 1);

      const raceMsg = await waitMsg.edit({
        content: `🚨 **MUSIC STOPPED! GRAB A SAFE CHAIR!** (One chair is a secret 💥 trap!)`,
        components: [
          new ActionRowBuilder<ButtonBuilder>().addComponents(
            Array.from({ length: totalButtons }, (_, idx) =>
              new ButtonBuilder().setCustomId(`mg:chair:${session.channelId}:${round}:${idx}`).setEmoji("🪑").setLabel(`Chair ${idx + 1}`).setStyle(ButtonStyle.Primary),
            ),
          ),
        ],
      });

      const col = raceMsg.createMessageComponentCollector({ componentType: ComponentType.Button, time: 9_000 });
      col.on("collect", async (btn) => {
        const p = alive.find((x) => x.id === btn.user.id);
        if (!p || safeSeated.some((s) => s.id === p.id) || trapped.some((t) => t.id === p.id)) {
          await btn.reply({ content: p ? "Already picked!" : "Not active this round.", ephemeral: true });
          return;
        }
        const idx = Number(btn.customId.split(":")[4]);
        if (idx === trapSeat) {
          trapped.push(p);
          await btn.reply({ content: "💥 OUCH! Trap chair — you're eliminated!", ephemeral: true });
        } else if (safeSeated.length < seats) {
          safeSeated.push(p);
          await btn.reply({ content: `🪑 Seated safely (#${safeSeated.length}/${seats})!`, ephemeral: true });
          if (safeSeated.length >= seats) col.stop("full");
        } else {
          await btn.reply({ content: "Too late — chairs filled up!", ephemeral: true });
        }
      });

      await new Promise<void>((r) => col.on("end", () => r()));
      await raceMsg.edit({ components: [] }).catch(() => undefined);

      // AI bots claim remaining open safe chairs smoothly
      for (const p of alive) {
        if (p.isAi && !safeSeated.some((s) => s.id === p.id) && safeSeated.length < seats) {
          if (Math.random() < 0.85) safeSeated.push(p);
        }
      }
      if (safeSeated.length === 0 && alive.length > 0) safeSeated.push(alive[0]!);
      alive = safeSeated;
      await env.channel.send(`🪑 **Survivors (${alive.length}):** ${alive.map((p) => p.name).join(", ")}!`);
      round++;
      if (alive.length > 1 && !(await sleepCancellable(1500, session))) return;
    }

    const winner = alive[0];
    if (winner && !session.aborted) {
      const reward = await awardGameWinner(env.ctx, winner, meta.rewardTuc);
      await env.channel.send(`🏆 **${winner.name}** claimed the final chair${reward}!`);
    }
  } finally {
    clearActiveGame(env.channel.id, session);
  }
}

/** Runs Fizbo's Death Wheel: wheel picks a victim who chooses 1 of 4 mystery boxes. */
export async function runDeathWheelGame(env: GameLaunchEnv, meta: FizboGameMeta): Promise<void> {
  const session = registerActiveGame(env.channel.id, env.guildId, meta.key, env.starterId);
  try {
    const lobby = await runGameLobby(env, meta, session, 20);
    if (!lobby || session.aborted) return;
    let alive: GamePlayer[] = lobby;

    while (alive.length > 1 && !session.aborted) {
      const target: GamePlayer = alive[Math.floor(Math.random() * alive.length)]!;
      const outcomes = ["SURVIVE", "SURVIVE", "SAFE", "BOMB"].sort(() => Math.random() - 0.5);
      let choiceIdx = Math.floor(Math.random() * 4);

      if (!target.isAi) {
        const msg = await env.channel.send({
          embeds: [new EmbedBuilder().setColor(0xeab308).setTitle("🎡 Death Wheel Spun!").setDescription(`The wheel landed on **${target.name}**! Pick 1 of 4 Mystery Boxes (**12s**):`)],
          components: [
            new ActionRowBuilder<ButtonBuilder>().addComponents(
              [0, 1, 2, 3].map((i) => new ButtonBuilder().setCustomId(`mg:box:${session.channelId}:${i}`).setEmoji("🎁").setLabel(`Box ${i + 1}`).setStyle(ButtonStyle.Secondary)),
            ),
          ],
        });
        const col = msg.createMessageComponentCollector({ componentType: ComponentType.Button, time: 12_000 });
        col.on("collect", async (btn) => {
          if (btn.user.id !== target.id) {
            await btn.reply({ content: `Only **${target.name}** opens the boxes!`, ephemeral: true });
            return;
          }
          choiceIdx = Number(btn.customId.split(":")[3]);
          await btn.update({ components: [] });
          col.stop("opened");
        });
        await new Promise<void>((r) => col.on("end", () => r()));
        await msg.edit({ components: [] }).catch(() => undefined);
      } else if (!(await sleepCancellable(1500, session))) return;

      const box = outcomes[choiceIdx] ?? "BOMB";
      if (box === "BOMB") {
        alive = alive.filter((p) => p.id !== target.id);
        await env.channel.send(`💣 Box ${choiceIdx + 1} had the **BOMB**! **${target.name}** is out! (${alive.length} left)`);
      } else {
        await env.channel.send(`🛡️ Box ${choiceIdx + 1} was **SAFE** — **${target.name}** survives!`);
      }
      if (alive.length > 1 && !(await sleepCancellable(1500, session))) return;
    }

    const winner = alive[0];
    if (winner && !session.aborted) {
      const reward = await awardGameWinner(env.ctx, winner, meta.rewardTuc);
      await env.channel.send(`🏆 **${winner.name}** outlived the Death Wheel${reward}!`);
    }
  } finally {
    clearActiveGame(env.channel.id, session);
  }
}

/** Runs Fizbo's Hide & Seek: 1 Seeker hunts Hiders across 5 hiding spots for 3 rounds. */
export async function runHideSeekGame(env: GameLaunchEnv, meta: FizboGameMeta): Promise<void> {
  const session = registerActiveGame(env.channel.id, env.guildId, meta.key, env.starterId);
  try {
    const players = await runGameLobby(env, meta, session, 20);
    if (!players || session.aborted) return;

    const spots = ["🌲 Bushes", "🚪 Closet", "🏠 Attic", "🚗 Trunk", "🛏️ Bed"];
    const seeker = players[Math.floor(Math.random() * players.length)]!;
    let hiders = players.filter((p) => p.id !== seeker.id);

    for (let round = 1; round <= 3 && hiders.length > 0 && !session.aborted; round++) {
      const hidingMap = new Map<string, number>();
      for (const ai of hiders.filter((h) => h.isAi)) hidingMap.set(ai.id, Math.floor(Math.random() * 5));

      const hideMsg = await env.channel.send({
        embeds: [
          new EmbedBuilder()
            .setColor(0x10b981)
            .setTitle(`🙈 Hide & Seek — Round ${round}/3`)
            .setDescription(`🔎 Seeker: **${seeker.name}**\nHiders (${hiders.length}): pick a spot within **12s**!`),
        ],
        components: [
          new ActionRowBuilder<ButtonBuilder>().addComponents(
            spots.map((s, idx) => new ButtonBuilder().setCustomId(`mg:hide:${session.channelId}:${round}:${idx}`).setLabel(s).setStyle(ButtonStyle.Secondary)),
          ),
        ],
      });

      const hc = hideMsg.createMessageComponentCollector({ componentType: ComponentType.Button, time: 12_000 });
      hc.on("collect", async (btn) => {
        if (!hiders.some((h) => h.id === btn.user.id)) {
          await btn.reply({ content: btn.user.id === seeker.id ? "You're the Seeker! Wait for your turn." : "Not an active hider.", ephemeral: true });
          return;
        }
        const idx = Number(btn.customId.split(":")[4]);
        hidingMap.set(btn.user.id, idx);
        await btn.reply({ content: `🫥 Hidden in **${spots[idx]}**`, ephemeral: true });
      });

      if (!(await sleepCancellable(12_500, session))) return;
      hc.stop();
      await hideMsg.edit({ components: [] }).catch(() => undefined);
      for (const h of hiders) if (!hidingMap.has(h.id)) hidingMap.set(h.id, Math.floor(Math.random() * 5));

      let checkSpot = Math.floor(Math.random() * 5);
      if (!seeker.isAi) {
        const seekMsg = await env.channel.send({
          content: `🔎 **${seeker.name}**, pick which spot to check (**10s**):`,
          components: [
            new ActionRowBuilder<ButtonBuilder>().addComponents(
              spots.map((s, idx) => new ButtonBuilder().setCustomId(`mg:seek:${session.channelId}:${round}:${idx}`).setLabel(s).setStyle(ButtonStyle.Danger)),
            ),
          ],
        });
        const sc = seekMsg.createMessageComponentCollector({ componentType: ComponentType.Button, time: 10_000 });
        sc.on("collect", async (btn) => {
          if (btn.user.id !== seeker.id) {
            await btn.reply({ content: "Only the Seeker picks!", ephemeral: true });
            return;
          }
          checkSpot = Number(btn.customId.split(":")[4]);
          await btn.update({ components: [] });
          sc.stop("searched");
        });
        await new Promise<void>((r) => sc.on("end", () => r()));
        await seekMsg.edit({ components: [] }).catch(() => undefined);
      }

      const caught = hiders.filter((h) => hidingMap.get(h.id) === checkSpot);
      hiders = hiders.filter((h) => hidingMap.get(h.id) !== checkSpot);
      await env.channel.send(
        `🔎 **${seeker.name}** searched **${spots[checkSpot]}** — ${
          caught.length > 0 ? `caught **${caught.map((c) => c.name).join(", ")}**!` : "nobody was there!"
        }`,
      );
    }

    if (session.aborted) return;
    if (hiders.length === 0) {
      const bonus = await awardGameWinner(env.ctx, seeker, meta.rewardTuc);
      await env.channel.send(`🔎 Seeker **${seeker.name}** found everyone and won${bonus}!`);
    } else {
      const split = Math.max(100, Math.floor(meta.rewardTuc / Math.max(1, hiders.filter((h) => !h.isAi).length)));
      const out: string[] = [];
      for (const h of hiders) out.push(`${h.name}${await awardGameWinner(env.ctx, h, split)}`);
      await env.channel.send(`🙈 **Hiders Win!** Survivors: ${out.join(", ")}`);
    }
  } finally {
    clearActiveGame(env.channel.id, session);
  }
}
