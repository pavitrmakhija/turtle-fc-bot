import { musicModule } from "./modules/music/index.js";
import { ModuleRegistry } from "./core/module-registry.js";
import { adminModule } from "./modules/admin/index.js";
import { coreModule } from "./modules/core/index.js";
import { customizationModule } from "./modules/customization/index.js";
import { footballModule } from "./modules/football/index.js";
import { minigamesModule } from "./modules/minigames/index.js";
import { moderationModule } from "./modules/moderation/index.js";
import { proclubsModule } from "./modules/proclubs/index.js";
import { tacticsModule } from "./modules/tactics/index.js";
import { turtledexModule } from "./modules/turtledex/index.js";

/** Registers all enabled bot modes/features into a single ModuleRegistry. */
export function buildModuleRegistry(): ModuleRegistry {
  const registry = new ModuleRegistry();
  registry.register(coreModule);
  registry.register(musicModule);
  registry.register(moderationModule);
  registry.register(customizationModule);
  registry.register(minigamesModule);
  registry.register(turtledexModule);
  registry.register(footballModule);
  registry.register(tacticsModule);
  registry.register(proclubsModule);
  registry.register(adminModule);
  return registry;
}

