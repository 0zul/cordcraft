import type { KeyValueStore } from '../database/types.js';
import type { CacheConfig, ICacheStore } from './types.js';
import { MemoryCache } from './MemoryCache.js';
import { RedisCache } from './RedisCache.js';

function createStore(config: CacheConfig): ICacheStore {
  if (config.driver === 'redis') {
    return new RedisCache(config.redis, config.defaultTTL, config.fallbackToMemory ?? true);
  }
  return new MemoryCache(config.defaultTTL);
}

export class CacheManager implements ICacheStore {
  private store: ICacheStore;
  private config: CacheConfig;

  constructor(config: CacheConfig = {}) {
    this.config = config;
    this.store = createStore(config);
  }

  /** Configured driver ('memory' or 'redis'). */
  get driver(): 'memory' | 'redis' {
    return this.store.driver;
  }

  /**
   * True when the Redis driver is configured but unavailable, so the
   * in-memory fallback is serving requests instead.
   */
  get usingFallback(): boolean {
    return this.store instanceof RedisCache ? this.store.usingFallback : false;
  }

  async connect(): Promise<void> {
    if (this.store instanceof RedisCache) {
      await this.store.connect();
    }
  }

  /**
   * Switch the cache driver at runtime. The previous store is disconnected
   * and the new one is connected immediately. Cached data is not migrated.
   */
  async setDriver(driver: 'memory' | 'redis', config: Omit<CacheConfig, 'driver'> = {}): Promise<void> {
    const nextConfig: CacheConfig = { ...this.config, ...config, driver };
    const nextStore = createStore(nextConfig);
    if (nextStore instanceof RedisCache) {
      await nextStore.connect();
    }

    const previous = this.store;
    this.store = nextStore;
    this.config = nextConfig;
    await previous.disconnect?.();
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

  /**
   * Cache-aside helper: returns the cached value for `key`, or runs `fn`,
   * caches its result for `ttlSeconds`, and returns it.
   */
  async wrap<T>(key: string, ttlSeconds: number, fn: () => Promise<T>): Promise<T> {
    return this.store.wrap<T>(key, ttlSeconds, fn);
  }

  getKeyValueStore<V = unknown>(namespace: string): KeyValueStore<V> {
    // Delegate lazily so stores obtained before setDriver() follow the active driver
    const self = this;
    return {
      namespace,
      get: (key) => self.store.getKeyValueStore<V>(namespace).get(key),
      getOrDefault: (key, def) => self.store.getKeyValueStore<V>(namespace).getOrDefault(key, def),
      set: (key, value, ttl) => self.store.getKeyValueStore<V>(namespace).set(key, value, ttl),
      delete: (key) => self.store.getKeyValueStore<V>(namespace).delete(key),
      has: (key) => self.store.getKeyValueStore<V>(namespace).has(key),
      all: () => self.store.getKeyValueStore<V>(namespace).all(),
      clear: () => self.store.getKeyValueStore<V>(namespace).clear(),
    };
  }

  async disconnect(): Promise<void> {
    await this.store.disconnect?.();
  }
}
