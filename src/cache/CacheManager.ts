import type { KeyValueStore } from '../database/types.js';
import type { CacheConfig, ICacheStore } from './types.js';
import { MemoryCache } from './MemoryCache.js';
import { RedisCache } from './RedisCache.js';

export class CacheManager implements ICacheStore {
  private store: ICacheStore;

  constructor(config: CacheConfig = {}) {
    if (config.driver === 'redis') {
      this.store = new RedisCache(
        config.redis,
        config.defaultTTL,
        config.fallbackToMemory ?? true,
      );
    } else {
      this.store = new MemoryCache(config.defaultTTL);
    }
  }

  get driver(): 'memory' | 'redis' {
    return this.store.driver;
  }

  async connect(): Promise<void> {
    if (this.store instanceof RedisCache) {
      await this.store.connect();
    }
  }

  async get<T>(key: string): Promise<T | null> {
    return this.store.get<T>(key);
  }

  async set<T>(key: string, value: T, ttlSeconds?: number): Promise<void> {
    return this.store.set<T>(key, value, ttlSeconds);
  }

  async delete(key: string): Promise<boolean> {
    return this.store.delete(key);
  }

  async has(key: string): Promise<boolean> {
    return this.store.has(key);
  }

  async clear(): Promise<void> {
    return this.store.clear();
  }

  async wrap<T>(key: string, ttlSeconds: number, fn: () => Promise<T>): Promise<T> {
    return this.store.wrap<T>(key, ttlSeconds, fn);
  }

  getKeyValueStore<V = unknown>(namespace: string): KeyValueStore<V> {
    return this.store.getKeyValueStore<V>(namespace);
  }

  async disconnect(): Promise<void> {
    if (this.store.disconnect) {
      await this.store.disconnect();
    }
  }
}
