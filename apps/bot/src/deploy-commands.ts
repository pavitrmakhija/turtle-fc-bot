import { REST, Routes } from "discord.js";
import { loadEnv } from "./core/env.js";
import { buildModuleRegistry } from "./registry.js";

async function main() {
  const env = loadEnv();
  const registry = buildModuleRegistry();
  const commands = registry.getCommandJSON();

  const rest = new REST().setToken(env.discordToken);
  if (env.devGuildId) {
    await rest.put(
      Routes.applicationGuildCommands(env.clientId, env.devGuildId),
      { body: commands },
    );
    console.log(`✅ Deployed ${commands.length} guild slash commands to ${env.devGuildId}.`);
  } else {
    await rest.put(Routes.applicationCommands(env.clientId), { body: commands });
    console.log(`✅ Deployed ${commands.length} global slash commands.`);
  }
}

main().catch((err) => {
  console.error("Failed to deploy slash commands:", err);
  process.exit(1);
});
