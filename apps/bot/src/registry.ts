import { ModuleRegistry } from "./core/module-registry.js";
import { coreModule } from "./modules/core/index.js";
import { economyModule } from "./modules/economy/index.js";
import { footballModule } from "./modules/football/index.js";
import { minigamesModule } from "./modules/minigames/index.js";
import { moderationModule } from "./modules/moderation/index.js";
import { musicModule } from "./modules/music/index.js";

// Hidden on disk for future phases / sections (re-register here when enabled):
// import { adminModule } from "./modules/admin/index.js";
// import { customizationModule } from "./modules/customization/index.js";
// import { proclubsModule } from "./modules/proclubs/index.js";
// import { tacticsModule } from "./modules/tactics/index.js";
// import { turtledexModule } from "./modules/turtledex/index.js";

/** Registers currently active bot modes into a single ModuleRegistry. */
export function buildModuleRegistry(): ModuleRegistry {
  const registry = new ModuleRegistry();
  registry.register(coreModule);
  registry.register(moderationModule);
  registry.register(musicModule);
  registry.register(economyModule);
  registry.register(minigamesModule);
  registry.register(footballModule);
  return registry;
}
