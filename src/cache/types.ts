import type { KeyValueStore } from '../database/types.js';

export interface RedisConfig {
  host?: string;
  port?: number;
  password?: string;
  username?: string;
  db?: number;
  /** Full connection URL, e.g. `redis://user:pass@host:6379/0` (takes precedence over host/port) */
  url?: string;
  /** Prefix prepended to every key stored by CordCraft (defaults to `'cordcraft:'`) */
  keyPrefix?: string;
  tls?: Record<string, unknown>;
  /**
   * Reuse an existing ioredis-compatible client instead of creating one.
   * CordCraft will not close a client it did not create.
   */
  client?: unknown;
}

export interface CacheConfig {
  /** Cache driver to use: 'memory' (default) or 'redis' */
  driver?: 'memory' | 'redis';
  /** Default TTL in seconds for cached entries (defaults to 300 = 5 mins) */
  defaultTTL?: number;
  /** Redis connection configuration when driver is 'redis' */
  redis?: RedisConfig;
  /** Fallback to in-memory cache if Redis is unavailable (defaults to true) */
  fallbackToMemory?: boolean;
}

export interface ICacheStore {
  readonly driver: 'memory' | 'redis';
  get<T>(key: string): Promise<T | null>;
  set<T>(key: string, value: T, ttlSeconds?: number): Promise<void>;
  delete(key: string): Promise<boolean>;
  has(key: string): Promise<boolean>;
  clear(): Promise<void>;
  wrap<T>(key: string, ttlSeconds: number, fn: () => Promise<T>): Promise<T>;
  getKeyValueStore<V = unknown>(namespace: string): KeyValueStore<V>;
  disconnect?(): Promise<void>;
}
