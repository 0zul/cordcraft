import type { GatewayIntentBits } from 'discord.js';
import type { DatabaseSetupConfig } from '../database/types.js';
import type { DuplicatePolicy } from '../commands/CommandManager.js';
import type { LogLevel } from '../utils/Logger.js';
import type { MusicConfig } from '../music/types.js';

export interface BotConfig {
  /** Discord Bot Token */
  token?: string;
  /** Discord Application Client ID */
  clientId?: string;
  /** Test/Development Guild ID for instant command registration */
  guildId?: string;
  /** User IDs for Bot Developers / Owners */
  ownerIds: string[];
  /** Gateway Intents */
  intents?: GatewayIntentBits[] | number[];
  /** Optional text command prefix */
  prefix?: string;
}

export interface LoggerSettings {
  provider: 'pino' | 'console';
  level: LogLevel;
  tag: string;
  colorize: boolean;
}

export interface CommandsSettings {
  /** Auto-deploy commands on startup. Pass true (global), false, or guildId string */
  autoDeploy?: boolean | string;
  /** How to handle registering duplicate command names */
  duplicatePolicy: DuplicatePolicy;
}

export interface AppConfig {
  bot: BotConfig;
  database: DatabaseSetupConfig;
  logger: LoggerSettings;
  commands: CommandsSettings;
  music?: MusicConfig;
}

export type DeepPartial<T> = {
  [P in keyof T]?: T[P] extends any[]
    ? T[P]
    : T[P] extends readonly any[]
    ? T[P]
    : T[P] extends object
    ? DeepPartial<T[P]>
    : T[P];
};
