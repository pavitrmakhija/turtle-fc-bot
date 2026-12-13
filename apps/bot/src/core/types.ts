import type {
  AutocompleteInteraction,
  ButtonInteraction,
  ChatInputCommandInteraction,
  Client,
  Message,
  ModalSubmitInteraction,
  RESTPostAPIChatInputApplicationCommandsJSONBody,
  StringSelectMenuInteraction,
  UserSelectMenuInteraction,
} from "discord.js";
import type { PrismaClient } from "@turtle/database";
import type { BotEnv } from "./env.js";

export interface EphemeralStore {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, ttlSeconds?: number): Promise<void>;
  incrWithTtl(key: string, ttlSeconds: number): Promise<number>;
  del(key: string): Promise<void>;
  close(): Promise<void>;
}

export interface BotContext {
  client: Client;
  prisma: PrismaClient;
  store: EphemeralStore;
  env: BotEnv;
  getModules: () => readonly BotModule[];
}

export interface SlashCommand {
  name: string;
  description: string;
  moduleId: string;
  toJSON(): RESTPostAPIChatInputApplicationCommandsJSONBody;
  execute(interaction: ChatInputCommandInteraction, ctx: BotContext): Promise<void>;
  autocomplete?(interaction: AutocompleteInteraction, ctx: BotContext): Promise<void>;
}

export interface BotModule {
  id: string;
  name: string;
  description: string;
  commands: SlashCommand[];
  onButton?(interaction: ButtonInteraction, ctx: BotContext): Promise<boolean>;
  onStringSelect?(interaction: StringSelectMenuInteraction, ctx: BotContext): Promise<boolean>;
  onUserSelect?(interaction: UserSelectMenuInteraction, ctx: BotContext): Promise<boolean>;
  onModal?(interaction: ModalSubmitInteraction, ctx: BotContext): Promise<boolean>;
  onMessage?(message: Message, ctx: BotContext): Promise<void>;
}
