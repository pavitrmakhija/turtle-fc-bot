import dns from "node:dns";
import net from "node:net";
import { Client, Events, GatewayIntentBits } from "discord.js";
import { createPrismaClient } from "@turtle/database";
import { loadEnv } from "./core/env.js";
import { createStore } from "./core/store.js";
import type { BotContext } from "./core/types.js";
import { startLotterySweeper } from "./modules/economy/lottery.js";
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
  client.once(Events.ClientReady, (readyClient) => {
    console.log(`🐢 The Turtle is online as ${readyClient.user.tag}`);
    console.log(
      `Loaded modules: ${registry
        .getModules()
        .map((m) => m.id)
        .join(", ")}`,
    );
    tempBanTimer = startTempBanSweeper(ctx);
    lotteryTimer = startLotterySweeper(ctx);
  });

  client.on(Events.InteractionCreate, (interaction) => {
    void registry.handleInteraction(interaction, ctx);
  });

  client.on(Events.MessageCreate, (message) => {
    void registry.handleMessage(message, ctx);
  });

  const shutdown = async () => {
    console.log("Shutting down The Turtle...");
    if (tempBanTimer) clearInterval(tempBanTimer);
    if (lotteryTimer) clearInterval(lotteryTimer);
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
  console.error("Fatal bot startup error:", err);
  process.exit(1);
});
