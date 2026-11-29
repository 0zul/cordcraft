import type { KeyValueStore } from '../database/types.js';
import type { ICacheStore, RedisConfig } from './types.js';
import { MemoryCache } from './MemoryCache.js';

export class RedisCache implements ICacheStore {
  public readonly driver = 'redis' as const;
  private client: any = null;
  private fallbackMemory: MemoryCache;
  private keyPrefix: string;
  private defaultTTL?: number;

  constructor(
    private readonly config: RedisConfig = {},
    defaultTTL?: number,
    private readonly fallbackToMemory = true,
  ) {
    this.defaultTTL = defaultTTL;
    this.keyPrefix = config.keyPrefix ?? 'cordcraft:';
    this.fallbackMemory = new MemoryCache(defaultTTL);
  }

  async connect(): Promise<void> {
    try {
      // Dynamically load ioredis to keep dependency optional
      const moduleName = 'ioredis';
      const ioredisModule: any = await import(moduleName);
      const Redis = ioredisModule.default ?? ioredisModule;

      if (this.config.url) {
        this.client = new (Redis as any)(this.config.url, {
          keyPrefix: this.keyPrefix,
          lazyConnect: true,
        });
      } else {
        this.client = new (Redis as any)({
          host: this.config.host ?? '127.0.0.1',
          port: this.config.port ?? 6379,
          password: this.config.password,
          username: this.config.username,
          db: this.config.db ?? 0,
          keyPrefix: this.keyPrefix,
          tls: this.config.tls,
          lazyConnect: true,
        });
      }

      await this.client.connect();
    } catch (err) {
      if (this.fallbackToMemory) {
        this.client = null;
      } else {
        throw new Error(
          `Failed to connect to Redis. Ensure "ioredis" is installed (npm install ioredis): ${err}`,
        );
      }
    }
  }

  isConnected(): boolean {
    return Boolean(this.client && this.client.status === 'ready');
  }

  async get<T>(key: string): Promise<T | null> {
    if (!this.client) {
      return this.fallbackMemory.get<T>(key);
    }

    try {
      const raw = await this.client.get(key);
      if (raw === null || raw === undefined) return null;
      return JSON.parse(raw) as T;
    } catch {
      return null;
    }
  }

  async set<T>(key: string, value: T, ttlSeconds?: number): Promise<void> {
    if (!this.client) {
      return this.fallbackMemory.set<T>(key, value, ttlSeconds);
    }

    const effectiveTTL = ttlSeconds ?? this.defaultTTL;
    const serialized = JSON.stringify(value);

    if (effectiveTTL) {
      await this.client.set(key, serialized, 'EX', effectiveTTL);
    } else {
      await this.client.set(key, serialized);
    }
  }

  async delete(key: string): Promise<boolean> {
    if (!this.client) {
      return this.fallbackMemory.delete(key);
    }

    const count = await this.client.del(key);
    return count > 0;
  }

  async has(key: string): Promise<boolean> {
    if (!this.client) {
      return this.fallbackMemory.has(key);
    }

    const count = await this.client.exists(key);
    return count > 0;
  }

  async clear(): Promise<void> {
    if (!this.client) {
      return this.fallbackMemory.clear();
    }

    const keys = await this.client.keys('*');
    if (keys.length > 0) {
      // ioredis keys() already includes the keyPrefix if configured, or strip it
      await this.client.del(...keys);
    }
  }

  async wrap<T>(key: string, ttlSeconds: number, fn: () => Promise<T>): Promise<T> {
    const cached = await this.get<T>(key);
    if (cached !== null) {
      return cached;
    }

    const fresh = await fn();
    await this.set(key, fresh, ttlSeconds);
    return fresh;
  }

  getKeyValueStore<V = unknown>(namespace: string): KeyValueStore<V> {
    if (!this.client) {
      return this.fallbackMemory.getKeyValueStore<V>(namespace);
    }

    const prefix = `${namespace}:`;
    const self = this;

    return {
      namespace,
      async get(key: string): Promise<V | null> {
        return self.get<V>(`${prefix}${key}`);
      },
      async getOrDefault(key: string, defaultValue: V): Promise<V> {
        const val = await self.get<V>(`${prefix}${key}`);
        return val ?? defaultValue;
      },
      async set(key: string, value: V, ttlSeconds?: number): Promise<void> {
        await self.set<V>(`${prefix}${key}`, value, ttlSeconds);
      },
      async delete(key: string): Promise<boolean> {
        return self.delete(`${prefix}${key}`);
      },
      async has(key: string): Promise<boolean> {
        return self.has(`${prefix}${key}`);
      },
      async all(): Promise<Record<string, V>> {
        const keys = await self.client.keys(`${prefix}*`);
        const result: Record<string, V> = {};

        for (const k of keys) {
          const stripped = k.startsWith(self.keyPrefix) ? k.slice(self.keyPrefix.length) : k;
          const subKey = stripped.startsWith(prefix) ? stripped.slice(prefix.length) : stripped;
          const val = await self.get<V>(subKey);
          if (val !== null) {
            result[subKey] = val;
          }
        }
        return result;
      },
      async clear(): Promise<void> {
        const keys = await self.client.keys(`${prefix}*`);
        if (keys.length > 0) {
          await self.client.del(...keys);
        }
      },
    };
  }

  async disconnect(): Promise<void> {
    if (this.client) {
      try {
        await this.client.quit();
      } catch {
        this.client.disconnect();
      }
      this.client = null;
    }
  }
}
