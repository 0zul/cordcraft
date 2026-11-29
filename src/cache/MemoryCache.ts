import type { KeyValueStore } from '../database/types.js';
import type { ICacheStore } from './types.js';

interface CacheItem<T> {
  value: T;
  expiresAt?: number;
}

export class MemoryCache implements ICacheStore {
  public readonly driver = 'memory' as const;
  private store: Map<string, CacheItem<any>> = new Map();
  private defaultTTL?: number;

  constructor(defaultTTL?: number) {
    this.defaultTTL = defaultTTL;
  }

  async get<T>(key: string): Promise<T | null> {
    const item = this.store.get(key);
    if (!item) return null;

    if (item.expiresAt !== undefined && Date.now() > item.expiresAt) {
      this.store.delete(key);
      return null;
    }

    return item.value as T;
  }

  async set<T>(key: string, value: T, ttlSeconds?: number): Promise<void> {
    const effectiveTTL = ttlSeconds ?? this.defaultTTL;
    const expiresAt = effectiveTTL ? Date.now() + effectiveTTL * 1000 : undefined;

    this.store.set(key, { value, expiresAt });
  }

  async delete(key: string): Promise<boolean> {
    return this.store.delete(key);
  }

  async has(key: string): Promise<boolean> {
    const val = await this.get(key);
    return val !== null;
  }

  async clear(): Promise<void> {
    this.store.clear();
  }

  async wrap<T>(key: string, ttlSeconds: number, fn: () => Promise<T>): Promise<T> {
    const cached = await this.get<T>(key);
    if (cached !== null) {
      return cached;
    }

    const value = await fn();
    await this.set(key, value, ttlSeconds);
    return value;
  }

  getKeyValueStore<V = unknown>(namespace: string): KeyValueStore<V> {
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
        const result: Record<string, V> = {};
        const now = Date.now();

        for (const [k, item] of self.store.entries()) {
          if (k.startsWith(prefix)) {
            if (item.expiresAt === undefined || now <= item.expiresAt) {
              const subKey = k.slice(prefix.length);
              result[subKey] = item.value;
            }
          }
        }
        return result;
      },
      async clear(): Promise<void> {
        for (const k of Array.from(self.store.keys())) {
          if (k.startsWith(prefix)) {
            self.store.delete(k);
          }
        }
      },
    };
  }
}
