import { describe, test } from 'node:test';
import * as assert from 'node:assert';
import { RedisCache } from '../cache/RedisCache.js';
import { CacheManager } from '../cache/CacheManager.js';

/** Minimal in-memory stand-in for an ioredis client (no ioredis keyPrefix behaviour). */
class FakeRedis {
  status = 'ready';
  data = new Map<string, { value: string; expiresAt?: number }>();
  quitCalled = false;

  private alive(key: string) {
    const entry = this.data.get(key);
    if (!entry) return undefined;
    if (entry.expiresAt !== undefined && Date.now() >= entry.expiresAt) {
      this.data.delete(key);
      return undefined;
    }
    return entry;
  }

  private static globToRegExp(pattern: string): RegExp {
    let re = '';
    for (let i = 0; i < pattern.length; i++) {
      const ch = pattern[i]!;
      if (ch === '\\' && i + 1 < pattern.length) {
        re += pattern[++i]!.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
      } else if (ch === '*') re += '.*';
      else if (ch === '?') re += '.';
      else re += ch.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
    }
    return new RegExp(`^${re}$`);
  }

  async get(key: string) {
    return this.alive(key)?.value ?? null;
  }

  async mget(...keys: string[]) {
    return keys.map((k) => this.alive(k)?.value ?? null);
  }

  async set(key: string, value: string, mode?: string, ttl?: number) {
    this.data.set(key, {
      value,
      expiresAt: mode === 'EX' && ttl ? Date.now() + ttl * 1000 : undefined,
    });
    return 'OK';
  }

  async del(...keys: string[]) {
    let n = 0;
    for (const k of keys) if (this.data.delete(k)) n++;
    return n;
  }

  async exists(key: string) {
    return this.alive(key) ? 1 : 0;
  }

  // Returns everything in two pages to exercise cursor iteration
  async scan(cursor: string, _m: string, pattern: string, _c: string, _n: number) {
    const regex = FakeRedis.globToRegExp(pattern);
    const matches = Array.from(this.data.keys()).filter((k) => this.alive(k) && regex.test(k));
    const half = Math.ceil(matches.length / 2);
    return cursor === '0' && matches.length > 1
      ? ['1', matches.slice(0, half)]
      : ['0', cursor === '0' ? matches : matches.slice(half)];
  }

  async quit() {
    this.quitCalled = true;
    this.status = 'end';
  }

  disconnect() {
    this.status = 'end';
  }
}

async function connected(fake: FakeRedis, keyPrefix = 'app:', defaultTTL?: number) {
  const cache = new RedisCache({ client: fake, keyPrefix }, defaultTTL);
  await cache.connect();
  return cache;
}

describe('RedisCache', () => {
  test('stores keys under the configured prefix exactly once', async () => {
    const fake = new FakeRedis();
    const cache = await connected(fake);

    await cache.set('user:1', { name: 'Alice' });
    assert.deepStrictEqual(Array.from(fake.data.keys()), ['app:user:1']);
    assert.deepStrictEqual(await cache.get('user:1'), { name: 'Alice' });
    assert.strictEqual(await cache.has('user:1'), true);
    assert.strictEqual(await cache.delete('user:1'), true);
    assert.strictEqual(await cache.has('user:1'), false);
  });

  test('applies explicit TTL and defaultTTL via EX', async () => {
    const fake = new FakeRedis();
    const cache = await connected(fake, 'app:', 120);

    await cache.set('a', 1);
    await cache.set('b', 2, 10);
    const now = Date.now();
    const a = fake.data.get('app:a')!.expiresAt!;
    const b = fake.data.get('app:b')!.expiresAt!;
    assert.ok(a - now > 100_000 && a - now <= 120_000);
    assert.ok(b - now > 8_000 && b - now <= 10_000);
  });

  test('clear() removes only keys owned by this cache prefix', async () => {
    const fake = new FakeRedis();
    await fake.set('other-app:session', '"keep"');
    await fake.set('unprefixed', '"keep"');
    const cache = await connected(fake);

    await cache.set('x', 1);
    await cache.set('y', 2);
    await cache.set('z', 3);
    await cache.clear();

    assert.deepStrictEqual(Array.from(fake.data.keys()).sort(), ['other-app:session', 'unprefixed']);
  });

  test('KeyValueStore.all() and clear() are scoped to the namespace', async () => {
    const fake = new FakeRedis();
    const cache = await connected(fake);

    const settings = cache.getKeyValueStore<{ prefix: string }>('guild_settings');
    const other = cache.getKeyValueStore<number>('guild_settings_v2'); // shares a textual prefix

    await settings.set('g1', { prefix: '!' });
    await settings.set('g2', { prefix: '?' });
    await other.set('g1', 99);

    assert.deepStrictEqual(await settings.all(), { g1: { prefix: '!' }, g2: { prefix: '?' } });
    assert.deepStrictEqual(await other.all(), { g1: 99 });
    assert.deepStrictEqual(await settings.getOrDefault('missing', { prefix: '/' }), { prefix: '/' });

    await settings.clear();
    assert.deepStrictEqual(await settings.all(), {});
    assert.deepStrictEqual(await other.all(), { g1: 99 });
  });

  test('glob metacharacters in prefixes and namespaces are matched literally', async () => {
    const fake = new FakeRedis();
    await fake.set('appX:stray', '"keep"'); // would match an unescaped 'app?:*'
    const cache = await connected(fake, 'app?:');

    const kv = cache.getKeyValueStore<number>('ns*');
    await kv.set('k', 1);
    await cache.getKeyValueStore<number>('nsZ').set('k', 2);

    assert.deepStrictEqual(await kv.all(), { k: 1 });
    await cache.clear();
    assert.deepStrictEqual(Array.from(fake.data.keys()), ['appX:stray']);
  });

  test('wrap() implements cache-aside with (key, ttlSeconds, fn)', async () => {
    const cache = await connected(new FakeRedis());
    let calls = 0;
    const load = async () => {
      calls++;
      return { top: ['a', 'b'] };
    };

    assert.deepStrictEqual(await cache.wrap('lb', 60, load), { top: ['a', 'b'] });
    assert.deepStrictEqual(await cache.wrap('lb', 60, load), { top: ['a', 'b'] });
    assert.strictEqual(calls, 1);
  });

  test('falls back to memory when ioredis is unavailable, and throws when fallback is disabled', async () => {
    // Port 1 is never a Redis server; if ioredis is absent the import itself fails.
    const fallback = new RedisCache({ host: '127.0.0.1', port: 1, keyPrefix: 't:' });
    await fallback.connect();
    if (fallback.usingFallback) {
      await fallback.set('k', 'v');
      assert.strictEqual(await fallback.get('k'), 'v');
      const kv = fallback.getKeyValueStore<string>('ns');
      await kv.set('a', 'b');
      assert.deepStrictEqual(await kv.all(), { a: 'b' });
    }
    await fallback.disconnect();

    const strict = new RedisCache({ host: '127.0.0.1', port: 1 }, undefined, false);
    await assert.rejects(() => strict.connect(), /Failed to connect to Redis/);
  });

  test('does not quit an injected client on disconnect', async () => {
    const fake = new FakeRedis();
    const cache = await connected(fake);
    await cache.disconnect();
    assert.strictEqual(fake.quitCalled, false);
  });
});

describe('CacheManager with Redis', () => {
  test('setDriver() switches stores and existing KV handles follow the active driver', async () => {
    const manager = new CacheManager({ driver: 'memory' });
    const kv = manager.getKeyValueStore<number>('counters');
    await kv.set('a', 1);
    assert.strictEqual(manager.driver, 'memory');

    const fake = new FakeRedis();
    await manager.setDriver('redis', { redis: { client: fake, keyPrefix: 'bot:' } });

    assert.strictEqual(manager.driver, 'redis');
    assert.strictEqual(manager.usingFallback, false);
    assert.strictEqual(await kv.get('a'), null); // data is not migrated
    await kv.set('b', 2);
    assert.ok(fake.data.has('bot:counters:b'));

    await manager.setDriver('memory');
    assert.strictEqual(manager.driver, 'memory');
    assert.strictEqual(fake.quitCalled, false);
  });
});
