import dotenv from 'dotenv';
import type { AppConfig, DeepPartial } from './types.js';
import type { DatabaseSetupConfig } from '../database/types.js';
import type { MusicNodeOptions } from '../music/types.js';

// Auto-load .env file if present
dotenv.config();

function parseBoolean(val: string | undefined, defaultVal: boolean): boolean {
  if (val === undefined || val === '') return defaultVal;
  return val.toLowerCase() === 'true' || val === '1';
}

function parseNumber(val: string | undefined, defaultVal: number): number {
  if (!val) return defaultVal;
  const num = Number(val);
  return isNaN(num) ? defaultVal : num;
}

function parseStringArray(val: string | undefined): string[] {
  if (!val) return [];
  return val
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

export function loadDatabaseConfigFromEnv(): DatabaseSetupConfig {
  if (process.env.DB_CONNECTIONS_JSON) {
    try {
      const connections = JSON.parse(process.env.DB_CONNECTIONS_JSON);
      if (connections && typeof connections === 'object' && !Array.isArray(connections)) {
        let routing: any;
        if (process.env.DB_ROUTING_JSON) {
          try {
            routing = JSON.parse(process.env.DB_ROUTING_JSON);
          } catch {
            console.warn('[Config] Failed to parse DB_ROUTING_JSON environment variable.');
          }
        }
        return {
          connections,
          default: process.env.DB_DEFAULT_CONNECTION || undefined,
          routing,
        };
      }
    } catch {
      console.warn('[Config] Failed to parse DB_CONNECTIONS_JSON environment variable.');
    }
  }

  const driver = (process.env.DB_DRIVER ?? 'sqlite').toLowerCase();

  switch (driver) {
    case 'postgres':
    case 'postgresql':
      return {
        driver: 'postgres',
        connectionString: process.env.DATABASE_URL ?? process.env.PG_URL,
        host: process.env.PG_HOST ?? 'localhost',
        port: parseNumber(process.env.PG_PORT, 5432),
        user: process.env.PG_USER ?? 'postgres',
        password: process.env.PG_PASSWORD ?? '',
        database: process.env.PG_DATABASE ?? 'discord_bot',
        ssl: parseBoolean(process.env.PG_SSL, false),
      };

    case 'mysql':
      return {
        driver: 'mysql',
        host: process.env.MYSQL_HOST ?? 'localhost',
        port: parseNumber(process.env.MYSQL_PORT, 3306),
        user: process.env.MYSQL_USER ?? 'root',
        password: process.env.MYSQL_PASSWORD ?? '',
        database: process.env.MYSQL_DATABASE ?? 'discord_bot',
      };

    case 'mongo':
    case 'mongodb':
      return {
        driver: 'mongodb',
        uri: process.env.MONGO_URI ?? 'mongodb://localhost:27017',
        dbName: process.env.MONGO_DB ?? 'discord_bot',
      };

    case 'sqlite':
    default:
      return {
        driver: 'sqlite',
        filename: process.env.SQLITE_FILE ?? './data/bot.sqlite',
      };
  }
}

export function loadMusicNodesFromEnv(): MusicNodeOptions[] {
  const nodes: MusicNodeOptions[] = [];

  // Check JSON configuration string
  if (process.env.MUSIC_NODES_JSON) {
    try {
      const parsed = JSON.parse(process.env.MUSIC_NODES_JSON);
      if (Array.isArray(parsed)) {
        return parsed;
      }
    } catch {
      console.warn('[Config] Failed to parse MUSIC_NODES_JSON environment variable.');
    }
  }

  // Check Lavalink single node env
  if (process.env.LAVALINK_HOST) {
    nodes.push({
      name: process.env.LAVALINK_NAME ?? 'Lavalink-Main',
      host: process.env.LAVALINK_HOST,
      port: parseNumber(process.env.LAVALINK_PORT, 2333),
      password: process.env.LAVALINK_PASSWORD ?? 'youshallnotpass',
      secure: parseBoolean(process.env.LAVALINK_SECURE, false),
      serverType: 'lavalink',
      version: 'v4',
    });
  }

  // Check NodeLink single node env
  if (process.env.NODELINK_HOST) {
    nodes.push({
      name: process.env.NODELINK_NAME ?? 'NodeLink-Main',
      host: process.env.NODELINK_HOST,
      port: parseNumber(process.env.NODELINK_PORT, 2333),
      password: process.env.NODELINK_PASSWORD ?? 'youshallnotpass',
      secure: parseBoolean(process.env.NODELINK_SECURE, false),
      serverType: 'nodelink',
      version: 'v4',
    });
  }

  return nodes;
}

export function loadConfigFromEnv(): DeepPartial<AppConfig> {
  const autoDeployEnv = process.env.COMMAND_AUTO_DEPLOY;
  let autoDeploy: boolean | string | undefined = undefined;
  if (autoDeployEnv !== undefined) {
    if (autoDeployEnv.toLowerCase() === 'true') autoDeploy = true;
    else if (autoDeployEnv.toLowerCase() === 'false') autoDeploy = false;
    else autoDeploy = autoDeployEnv; // guild ID
  }

  const musicNodes = loadMusicNodesFromEnv();

  return {
    bot: {
      token: process.env.DISCORD_TOKEN,
      clientId: process.env.DISCORD_CLIENT_ID,
      guildId: process.env.DISCORD_GUILD_ID,
      ownerIds: parseStringArray(process.env.DISCORD_OWNER_IDS),
      prefix: process.env.DISCORD_PREFIX ?? '!',
    },
    database: loadDatabaseConfigFromEnv(),
    logger: {
      provider: (process.env.LOG_PROVIDER as any) ?? 'pino',
      level: (process.env.LOG_LEVEL as any) ?? 'info',
      tag: process.env.LOG_TAG ?? 'Bot',
      colorize: parseBoolean(process.env.LOG_COLORIZE, true),
    },
    commands: {
      autoDeploy,
      duplicatePolicy: (process.env.COMMAND_DUPLICATE_POLICY as any) ?? 'warn',
    },
    music:
      musicNodes.length > 0
        ? {
            nodes: musicNodes,
            defaultSearchSource: (process.env.MUSIC_DEFAULT_SEARCH_SOURCE as any) ?? 'youtube',
            autoLeaveOnEmpty: parseBoolean(process.env.MUSIC_AUTO_LEAVE, true),
            defaultVolume: parseNumber(process.env.MUSIC_DEFAULT_VOLUME, 100),
          }
        : undefined,
  };
}
