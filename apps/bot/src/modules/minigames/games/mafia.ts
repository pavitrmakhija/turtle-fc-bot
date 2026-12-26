import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ComponentType,
  EmbedBuilder,
} from "discord.js";
import { awardGameWinner, runGameLobby, sleepCancellable } from "../helpers.js";
import { clearActiveGame, type FizboGameMeta, type GameLaunchEnv, type GamePlayer, registerActiveGame } from "../types.js";

type MafiaRole = "mafia" | "doctor" | "detective" | "citizen";

interface MafiaParticipant extends GamePlayer {
  role: MafiaRole;
  alive: boolean;
}

const ROLE_LABEL: Record<MafiaRole, string> = {
  mafia: "🔪 Mafia — Eliminate Town players at night without getting caught.",
  doctor: "🩺 Doctor — Protect one alive player from elimination each night.",
  detective: "🔎 Detective — Inspect one player each night to learn their alignment.",
  citizen: "🏡 Citizen — Find and vote out the Mafia during the day.",
};

function assignRoles(players: GamePlayer[]): MafiaParticipant[] {
  const shuffled = [...players].sort(() => Math.random() - 0.5);
  const mafiaCount = players.length >= 7 ? 2 : 1;
  return shuffled.map((p, idx) => {
    let role: MafiaRole = "citizen";
    if (idx < mafiaCount) role = "mafia";
    else if (idx === mafiaCount) role = "doctor";
    else if (idx === mafiaCount + 1) role = "detective";
    return { ...p, role, alive: true };
  });
}

function buildTargetButtons(prefix: string, candidates: MafiaParticipant[], style: ButtonStyle): ActionRowBuilder<ButtonBuilder>[] {
  const rows: ActionRowBuilder<ButtonBuilder>[] = [];
  for (let i = 0; i < Math.min(candidates.length, 15); i += 5) {
    rows.push(
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        candidates.slice(i, i + 5).map((p) =>
          new ButtonBuilder().setCustomId(`${prefix}:${p.id}`).setLabel(p.name.slice(0, 20)).setStyle(style),
        ),
      ),
    );
  }
  return rows;
}

/** Runs a complete multiplayer Fizbo-style Mafia game with secret night actions and day voting. */
export async function runMafiaGame(env: GameLaunchEnv, meta: FizboGameMeta): Promise<void> {
  const session = registerActiveGame(env.channel.id, env.guildId, meta.key, env.starterId);
  try {
    const lobby = await runGameLobby(env, meta, session, 20);
    if (!lobby || session.aborted) return;

    const roster = assignRoles(lobby);
    const roleBtnId = `mg:mafia:role:${session.channelId}`;
    const startEmbed = new EmbedBuilder()
      .setColor(0x991b1b)
      .setTitle("🕵️ Mafia — Roles Assigned!")
      .setDescription(
        `**${roster.length} players** entered the town.\n` +
          `Click **👁️ View My Role** below to see your secret role cleanly (ephemeral)!`,
      );

    const roleMsg = await env.channel.send({
      embeds: [startEmbed],
      components: [
        new ActionRowBuilder<ButtonBuilder>().addComponents(
          new ButtonBuilder().setCustomId(roleBtnId).setLabel("👁️ View My Role").setStyle(ButtonStyle.Primary),
        ),
      ],
    });

    const roleCollector = roleMsg.createMessageComponentCollector({ componentType: ComponentType.Button, time: 600_000 });
    roleCollector.on("collect", async (btn) => {
      const p = roster.find((x) => x.id === btn.user.id);
      if (!p) {
        await btn.reply({ content: "You are spectating this Mafia match.", ephemeral: true });
        return;
      }
      await btn.reply({ content: `**Your Secret Role:** ${ROLE_LABEL[p.role]}`, ephemeral: true });
    });

    let round = 1;
    while (!session.aborted) {
      const alive = roster.filter((p) => p.alive);
      const aliveMafia = alive.filter((p) => p.role === "mafia");
      const aliveTown = alive.filter((p) => p.role !== "mafia");
      if (aliveMafia.length === 0 || aliveMafia.length >= aliveTown.length) break;

      // ── NIGHT PHASE ──
      let mafiaTarget: string | null = null;
      let doctorSave: string | null = null;
      const detectiveChecks = new Set<string>();

      // AI defaults ensure game never stalls if a special role is AI or AFK
      const randomTown = aliveTown[Math.floor(Math.random() * aliveTown.length)];
      if (aliveMafia.some((m) => m.isAi) && randomTown) mafiaTarget = randomTown.id;
      const doc = alive.find((p) => p.role === "doctor");
      if (doc?.isAi) doctorSave = alive[Math.floor(Math.random() * alive.length)]?.id ?? null;

      const nightActionBtn = `mg:mafia:night:${session.channelId}:${round}`;
      const nightEmbed = new EmbedBuilder()
        .setColor(0x0f172a)
        .setTitle(`🌙 Night ${round}`)
        .setDescription(
          "The town sleeps...\n" +
            "**Mafia, Doctor, and Detective**: click **Act at Night** (15s) to submit your secret action!",
        );
      const nightMsg = await env.channel.send({
        embeds: [nightEmbed],
        components: [
          new ActionRowBuilder<ButtonBuilder>().addComponents(
            new ButtonBuilder().setCustomId(nightActionBtn).setLabel("🌙 Act at Night").setStyle(ButtonStyle.Danger),
            new ButtonBuilder().setCustomId(roleBtnId).setLabel("👁️ Role").setStyle(ButtonStyle.Secondary),
          ),
        ],
      });

      const nc = nightMsg.createMessageComponentCollector({ componentType: ComponentType.Button, time: 15_000 });
      nc.on("collect", async (btn) => {
        if (btn.customId === roleBtnId) {
          const p = roster.find((x) => x.id === btn.user.id);
          await btn.reply({ content: p ? ROLE_LABEL[p.role] : "Spectator.", ephemeral: true });
          return;
        }
        const actor = roster.find((x) => x.id === btn.user.id && x.alive);
        if (!actor || actor.role === "citizen") {
          await btn.reply({ content: "Citizens sleep peacefully during the night.", ephemeral: true });
          return;
        }
        const pool = actor.role === "mafia" ? aliveTown : alive;
        const pickPrefix = `mg:mafia:pick:${round}:${actor.role}`;
        const reply = await btn.reply({
          content: `Choose your target (${actor.role}):`,
          components: buildTargetButtons(pickPrefix, pool, actor.role === "mafia" ? ButtonStyle.Danger : ButtonStyle.Success),
          ephemeral: true,
          fetchReply: true,
        });
        const pc = reply.createMessageComponentCollector({ componentType: ComponentType.Button, max: 1, time: 12_000 });
        pc.on("collect", async (pick) => {
          const targetId = pick.customId.split(":")[4]!;
          const target = roster.find((x) => x.id === targetId);
          if (actor.role === "mafia") mafiaTarget = targetId;
          else if (actor.role === "doctor") doctorSave = targetId;
          else if (actor.role === "detective" && !detectiveChecks.has(actor.id)) {
            detectiveChecks.add(actor.id);
            const verdict = target?.role === "mafia" ? "🔪 **MAFIA**" : "🏡 **NOT MAFIA**";
            await pick.update({ content: `🔎 Investigation result: **${target?.name}** is ${verdict}!`, components: [] });
            return;
          }
          await pick.update({ content: `✅ Night choice locked: **${target?.name ?? "None"}**`, components: [] });
        });
      });

      if (!(await sleepCancellable(15_500, session))) {
        roleCollector.stop();
        return;
      }
      nc.stop();
      await nightMsg.edit({ components: [] }).catch(() => undefined);

      // Fallback random kill if Mafia didn't act
      if (!mafiaTarget && aliveTown.length > 0) {
        mafiaTarget = aliveTown[Math.floor(Math.random() * aliveTown.length)]!.id;
      }

      let morningText = "☀️ Dawn breaks — **nobody was eliminated last night!** (Saved or missed)";
      if (mafiaTarget && mafiaTarget !== doctorSave) {
        const victim = roster.find((x) => x.id === mafiaTarget);
        if (victim) {
          victim.alive = false;
          morningText = `💀 Dawn breaks — **${victim.name}** was eliminated in the night!`;
        }
      }

      const afterNightAlive = roster.filter((p) => p.alive);
      if (afterNightAlive.filter((p) => p.role === "mafia").length >= afterNightAlive.filter((p) => p.role !== "mafia").length) {
        await env.channel.send(morningText);
        break;
      }

      // ── DAY VOTE PHASE ──
      const votes = new Map<string, string>();
      for (const ai of afterNightAlive.filter((p) => p.isAi)) {
        const others = afterNightAlive.filter((o) => o.id !== ai.id);
        const pick = others[Math.floor(Math.random() * others.length)];
        if (pick) votes.set(ai.id, pick.id);
      }

      const votePrefix = `mg:mafia:vote:${session.channelId}:${round}`;
      const dayMsg = await env.channel.send({
        embeds: [
          new EmbedBuilder()
            .setColor(0xf59e0b)
            .setTitle(`☀️ Day ${round} — Vote Out the Mafia`)
            .setDescription(`${morningText}\n\nDiscuss & click a player button below to cast your vote (**18s**)!`),
        ],
        components: buildTargetButtons(votePrefix, afterNightAlive, ButtonStyle.Secondary),
      });

      const vc = dayMsg.createMessageComponentCollector({ componentType: ComponentType.Button, time: 18_000 });
      vc.on("collect", async (btn) => {
        const voter = roster.find((x) => x.id === btn.user.id && x.alive);
        if (!voter) {
          await btn.reply({ content: "Only alive players can vote.", ephemeral: true });
          return;
        }
        const targetId = btn.customId.split(":")[4]!;
        votes.set(voter.id, targetId);
        const target = afterNightAlive.find((x) => x.id === targetId);
        await btn.reply({ content: `🗳️ Voted for **${target?.name}**`, ephemeral: true });
      });

      if (!(await sleepCancellable(18_500, session))) {
        roleCollector.stop();
        return;
      }
      vc.stop();
      await dayMsg.edit({ components: [] }).catch(() => undefined);

      const tally = new Map<string, number>();
      for (const tid of votes.values()) tally.set(tid, (tally.get(tid) ?? 0) + 1);
      const top = Array.from(tally.entries()).sort((a, b) => b[1] - a[1])[0];
      if (top) {
        const lynched = roster.find((x) => x.id === top[0]);
        if (lynched) {
          lynched.alive = false;
          await env.channel.send(`⚖️ Town voted out **${lynched.name}** (**${top[1]} votes**) — Role: **${lynched.role.toUpperCase()}**!`);
        }
      }
      round++;
    }

    roleCollector.stop();
    if (session.aborted) return;

    const survivors = roster.filter((p) => p.alive);
    const mafiaWon = survivors.some((p) => p.role === "mafia");
    const winners = roster.filter((p) => (mafiaWon ? p.role === "mafia" : p.role !== "mafia"));
    const splitReward = Math.max(100, Math.floor(meta.rewardTuc / Math.max(1, winners.filter((w) => !w.isAi).length)));
    const rewardText: string[] = [];
    for (const w of winners) {
      const tag = await awardGameWinner(env.ctx, w, splitReward);
      rewardText.push(`${w.isAi ? w.name : `<@${w.id}>`} (${w.role})${tag}`);
    }

    await env.channel.send({
      embeds: [
        new EmbedBuilder()
          .setColor(mafiaWon ? 0xef4444 : 0x22c55e)
          .setTitle(mafiaWon ? "🔪 Mafia Wins!" : "🏡 Town Wins!")
          .setDescription(
            `**Winners:**\n${rewardText.join("\n")}\n\n` +
              `**All Roles:**\n${roster.map((p) => `• ${p.name} — **${p.role}** ${p.alive ? "✅" : "💀"}`).join("\n")}`,
          ),
      ],
    });
  } finally {
    clearActiveGame(env.channel.id, session);
  }
}
