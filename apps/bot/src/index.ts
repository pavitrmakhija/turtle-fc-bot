import dns from "node:dns";
import net from "node:net";
import { Client, Events, GatewayIntentBits } from "discord.js";
import { createPrismaClient } from "@turtle/database";
import { loadEnv } from "./core/env.js";
import { createStore } from "./core/store.js";
import type { BotContext } from "./core/types.js";
import { startLotterySweeper } from "./modules/economy/lottery.js";
import { startFootballSweeper } from "./modules/football/universe/commands/interactions.js";
import { ensureFootballUniverseSeeded } from "./modules/football/universe/prisma-repository.js";
import { startTempBanSweeper } from "./modules/moderation/tempban-sweeper.js";
import { buildModuleRegistry } from "./registry.js";

// Prefer IPv4 and disable Happy Eyeballs in Docker/WSL2 to prevent IPv6 stalls.
dns.setDefaultResultOrder("ipv4first");
net.setDefaultAutoSelectFamily(false);

async function main() {
  const env = loadEnv();
  const { prisma, pool } = createPrismaClient(env.databaseUrl);
  const store = await createStore(env.redisUrl);
  const registry = buildModuleRegistry();

  const client = new Client({
    intents: [
      GatewayIntentBits.Guilds,
      GatewayIntentBits.GuildVoiceStates,
      GatewayIntentBits.GuildMessages,
      GatewayIntentBits.MessageContent,
    ],
  });

  const ctx: BotContext = {
    client,
    prisma,
    store,
    env,
    getModules: () => registry.getModules(),
  };

  let tempBanTimer: NodeJS.Timeout | undefined;
  let lotteryTimer: NodeJS.Timeout | undefined;
  let footballTimer: NodeJS.Timeout | undefined;
  client.once(Events.ClientReady, (readyClient) => {
    console.log(`🐢 The Turtle is online as ${readyClient.user.tag}`);
    console.log(
      `🐢 Modules | ${registry
        .getModules()
        .map((m) => m.id)
        .join(", ")}`,
    );
    tempBanTimer = startTempBanSweeper(ctx);
    lotteryTimer = startLotterySweeper(ctx);
    footballTimer = startFootballSweeper(ctx);
    void ensureFootballUniverseSeeded(prisma).catch((err) => {
      console.error("[football:preseed]", err);
    });
  });

  client.on(Events.InteractionCreate, (interaction) => {
    void registry.handleInteraction(interaction, ctx);
  });

  client.on(Events.MessageCreate, (message) => {
    void registry.handleMessage(message, ctx);
  });

  const shutdown = async () => {
    console.log("🐢 Shutdown | Disconnecting");
    if (tempBanTimer) clearInterval(tempBanTimer);
    if (lotteryTimer) clearInterval(lotteryTimer);
    if (footballTimer) clearInterval(footballTimer);
    client.destroy();
    await store.close();
    await prisma.$disconnect();
    await pool.end();
    process.exit(0);
  };

  process.on("SIGINT", () => void shutdown());
  process.on("SIGTERM", () => void shutdown());

  await client.login(env.discordToken);
}

main().catch((err) => {
  console.error("🐢 Startup | Failed", err);
  process.exit(1);
});

