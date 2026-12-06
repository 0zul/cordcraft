import type { KeyValueStore } from '../database/types.js';
import type { ICacheStore, RedisConfig } from './types.js';
import { MemoryCache } from './MemoryCache.js';

/**
 * Redis-backed cache store powered by the optional `ioredis` peer dependency.
 *
 * Key prefixing is handled by CordCraft itself (not by ioredis' `keyPrefix` option),
 * because ioredis does not apply its prefix to pattern-based commands like KEYS/SCAN.
 * Doing it ourselves keeps `clear()` and `KeyValueStore.all()` correct and ensures
 * `clear()` only removes keys owned by this cache — never unrelated keys in the same Redis DB.
 */
export class RedisCache implements ICacheStore {
  public readonly driver = 'redis' as const;
  private client: any = null;
  private ownsClient = true;
  private fallbackMemory: MemoryCache;
  private readonly keyPrefix: string;
  private readonly defaultTTL?: number;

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
    // Use a user-provided ioredis-compatible client if supplied
    if (this.config.client) {
      this.client = this.config.client;
      this.ownsClient = false;
      return;
    }

    try {
      // Dynamically load ioredis to keep the dependency optional
      const moduleName = 'ioredis';
      const ioredisModule: any = await import(moduleName);
      const Redis = ioredisModule.default ?? ioredisModule;

      this.client = this.config.url
        ? new Redis(this.config.url, { lazyConnect: true })
        : new Redis({
            host: this.config.host ?? '127.0.0.1',
            port: this.config.port ?? 6379,
            password: this.config.password,
            username: this.config.username,
            db: this.config.db ?? 0,
            tls: this.config.tls,
            lazyConnect: true,
          });

      await this.client.connect();
      this.ownsClient = true;
    } catch (err) {
      if (this.client) {
        try {
          this.client.disconnect();
        } catch {
          // ignore
        }
      }
      this.client = null;

      if (!this.fallbackToMemory) {
        throw new Error(
          `Failed to connect to Redis. Ensure "ioredis" is installed (npm install ioredis) and the server is reachable: ${err}`,
        );
      }
    }
  }

  isConnected(): boolean {
    if (!this.client) return false;
    // Injected clients may not expose `status`; treat them as connected
    return this.client.status === undefined || this.client.status === 'ready';
  }

  /** True when Redis is unavailable and the in-memory fallback is serving requests. */
  get usingFallback(): boolean {
    return this.client === null;
  }

  /** The configured key prefix applied to every key stored by this cache. */
  get prefix(): string {
    return this.keyPrefix;
  }

  private k(key: string): string {
    return `${this.keyPrefix}${key}`;
  }

  /** Iterate all full Redis keys matching a pattern using non-blocking SCAN. */
  private async scanKeys(pattern: string): Promise<string[]> {
    const found: string[] = [];
    let cursor = '0';
    do {
      const [next, batch] = await this.client.scan(cursor, 'MATCH', pattern, 'COUNT', 250);
      cursor = String(next);
      found.push(...batch);
    } while (cursor !== '0');
    return Array.from(new Set(found));
  }

  /** Delete full (already-prefixed) Redis keys in chunks. */
  private async deleteRawKeys(fullKeys: string[]): Promise<void> {
    const CHUNK = 500;
    for (let i = 0; i < fullKeys.length; i += CHUNK) {
      const chunk = fullKeys.slice(i, i + CHUNK);
      if (chunk.length > 0) {
        await this.client.del(...chunk);
      }
    }
  }

  /** Escape Redis glob metacharacters so namespaces/prefixes are matched literally. */
  private static escapeGlob(value: string): string {
    return value.replace(/[*?[\]\\]/g, '\\$&');
  }

  private static parse<T>(raw: string | null | undefined): T | null {
    if (raw === null || raw === undefined) return null;
    try {
      return JSON.parse(raw) as T;
    } catch {
      return null;
    }
  }

  async get<T>(key: string): Promise<T | null> {
    if (!this.client) return this.fallbackMemory.get<T>(key);
    return RedisCache.parse<T>(await this.client.get(this.k(key)));
  }

  async set<T>(key: string, value: T, ttlSeconds?: number): Promise<void> {
    if (!this.client) return this.fallbackMemory.set<T>(key, value, ttlSeconds);

    const effectiveTTL = ttlSeconds ?? this.defaultTTL;
    const serialized = JSON.stringify(value);

    if (effectiveTTL && effectiveTTL > 0) {
      await this.client.set(this.k(key), serialized, 'EX', Math.ceil(effectiveTTL));
    } else {
      await this.client.set(this.k(key), serialized);
    }
  }

  async delete(key: string): Promise<boolean> {
    if (!this.client) return this.fallbackMemory.delete(key);
    return (await this.client.del(this.k(key))) > 0;
  }

  async has(key: string): Promise<boolean> {
    if (!this.client) return this.fallbackMemory.has(key);
    return (await this.client.exists(this.k(key))) > 0;
  }

  /**
   * Remove every key owned by this cache (i.e. under the configured key prefix).
   * Other keys in the same Redis database are left untouched.
   */
  async clear(): Promise<void> {
    if (!this.client) return this.fallbackMemory.clear();
    const keys = await this.scanKeys(`${RedisCache.escapeGlob(this.keyPrefix)}*`);
    await this.deleteRawKeys(keys);
  }

  async wrap<T>(key: string, ttlSeconds: number, fn: () => Promise<T>): Promise<T> {
    const cached = await this.get<T>(key);
    if (cached !== null) return cached;

    const fresh = await fn();
    await this.set(key, fresh, ttlSeconds);
    return fresh;
  }

  getKeyValueStore<V = unknown>(namespace: string): KeyValueStore<V> {
    const nsPrefix = `${namespace}:`;
    const self = this;

    // Resolve the backing store lazily on every call, so a store obtained before
    // connect() (or during a fallback) still uses Redis once it becomes available.
    return {
      namespace,
      async get(key: string): Promise<V | null> {
        return self.get<V>(`${nsPrefix}${key}`);
      },
      async getOrDefault(key: string, defaultValue: V): Promise<V> {
        const val = await self.get<V>(`${nsPrefix}${key}`);
        return val ?? defaultValue;
      },
      async set(key: string, value: V, ttlSeconds?: number): Promise<void> {
        await self.set<V>(`${nsPrefix}${key}`, value, ttlSeconds);
      },
      async delete(key: string): Promise<boolean> {
        return self.delete(`${nsPrefix}${key}`);
      },
      async has(key: string): Promise<boolean> {
        return self.has(`${nsPrefix}${key}`);
      },
      async all(): Promise<Record<string, V>> {
        if (!self.client) return self.fallbackMemory.getKeyValueStore<V>(namespace).all();

        const fullPrefix = self.k(nsPrefix);
        const keys = await self.scanKeys(`${RedisCache.escapeGlob(fullPrefix)}*`);
        const result: Record<string, V> = {};
        if (keys.length === 0) return result;

        const values: (string | null)[] =
          typeof self.client.mget === 'function'
            ? await self.client.mget(...keys)
            : await Promise.all(keys.map((fk) => self.client.get(fk)));

        keys.forEach((fullKey, i) => {
          const val = RedisCache.parse<V>(values[i]);
          if (val !== null) {
            result[fullKey.slice(fullPrefix.length)] = val;
          }
        });
        return result;
      },
      async clear(): Promise<void> {
        if (!self.client) return self.fallbackMemory.getKeyValueStore<V>(namespace).clear();
        const keys = await self.scanKeys(`${RedisCache.escapeGlob(self.k(nsPrefix))}*`);
        await self.deleteRawKeys(keys);
      },
    };
  }

  async disconnect(): Promise<void> {
    if (!this.client) return;
    // Never close a client the user injected and owns
    if (this.ownsClient) {
      try {
        await this.client.quit();
      } catch {
        this.client.disconnect?.();
      }
    }
    this.client = null;
  }
}
