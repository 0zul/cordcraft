import type { AppConfig, DeepPartial } from './types.js';
import { loadConfigFromEnv } from './envLoader.js';
import { isMultiDatabaseConfig } from '../database/types.js';

const DEFAULT_CONFIG: AppConfig = {
  bot: {
    ownerIds: [],
    prefix: '!',
  },
  database: {
    driver: 'sqlite',
    filename: './data/bot.sqlite',
  },
  logger: {
    provider: 'pino',
    level: 'info',
    tag: 'Bot',
    colorize: true,
  },
  commands: {
    autoDeploy: false,
    duplicatePolicy: 'warn',
  },
};

function deepMerge<T extends Record<string, any>>(target: T, source?: Record<string, any>): T {
  if (!source) return target;
  const result: any = { ...target };

  for (const [key, value] of Object.entries(source)) {
    if (value === undefined) continue;

    // Prevent leaking incompatible driver/multi-db fields when overriding database configuration
    if (key === 'database' && value !== null && typeof value === 'object') {
      const targetDb = target[key];
      const sourceIsMulti = isMultiDatabaseConfig(value);
      const targetIsMulti = isMultiDatabaseConfig(targetDb);

      if (
        sourceIsMulti ||
        targetIsMulti ||
        (typeof targetDb === 'object' &&
          targetDb !== null &&
          'driver' in value &&
          'driver' in targetDb &&
          value.driver !== targetDb.driver)
      ) {
        result[key] = value;
        continue;
      }
    }

    if (
      value !== null &&
      typeof value === 'object' &&
      !Array.isArray(value) &&
      key in target &&
      typeof target[key] === 'object' &&
      !Array.isArray(target[key])
    ) {
      result[key] = deepMerge(target[key], value);
    } else {
      result[key] = value;
    }
  }

  return result;
}

export class ConfigManager {
  private config: AppConfig;

  constructor(overrides?: DeepPartial<AppConfig>) {
    const envConfig = loadConfigFromEnv();
    const mergedWithEnv = deepMerge(DEFAULT_CONFIG, envConfig);
    this.config = deepMerge(mergedWithEnv, overrides);
  }

  get current(): AppConfig {
    return this.config;
  }

  get<K extends keyof AppConfig>(key: K): AppConfig[K] {
    return this.config[key];
  }
}

/**
 * Resolves the full bot configuration by merging:
 * 1. Default sensible settings
 * 2. Environment variables (.env)
 * 3. User-provided programmatic overrides
 */
export function resolveConfig(overrides?: DeepPartial<AppConfig>): AppConfig {
  return new ConfigManager(overrides).current;
}
