import { describe, test } from 'node:test';
import * as assert from 'node:assert';
import { CacheManager } from '../cache/CacheManager.js';
import { MemoryCache } from '../cache/MemoryCache.js';
import { TaskScheduler } from '../tasks/TaskScheduler.js';
import { parseDuration, matchesCron, getNextCronDate } from '../tasks/cronUtils.js';
import { I18nManager } from '../i18n/I18nManager.js';
import { HealthManager } from '../health/HealthManager.js';
import { BotClient } from '../core/BotClient.js';

describe('Batch 2: Optional Redis Key Store & Caching Layer', () => {
  test('MemoryCache: handles get, set with TTL, delete, has, and clear', async () => {
    const cache = new MemoryCache();

    await cache.set('user:1', { name: 'Alice' }, 10);
    assert.strictEqual(await cache.has('user:1'), true);

    const user = await cache.get<{ name: string }>('user:1');
    assert.deepStrictEqual(user, { name: 'Alice' });

    await cache.delete('user:1');
    assert.strictEqual(await cache.has('user:1'), false);
    assert.strictEqual(await cache.get('user:1'), null);

    // Test clear
    await cache.set('a', 1);
    await cache.set('b', 2);
    await cache.clear();
    assert.strictEqual(await cache.get('a'), null);
    assert.strictEqual(await cache.get('b'), null);
  });

  test('MemoryCache: wrap implements cache-aside pattern', async () => {
    const cache = new MemoryCache();
    let calls = 0;

    const fetchUser = async () => {
      calls++;
      return { id: 10, role: 'admin' };
    };

    const first = await cache.wrap('user:10', 5, fetchUser);
    assert.strictEqual(calls, 1);
    assert.deepStrictEqual(first, { id: 10, role: 'admin' });

    // Second call should return cached value without calling fetchUser
    const second = await cache.wrap('user:10', 5, fetchUser);
    assert.strictEqual(calls, 1);
    assert.deepStrictEqual(second, { id: 10, role: 'admin' });
  });

  test('MemoryCache: getKeyValueStore creates isolated namespace store', async () => {
    const cache = new MemoryCache();
    const store = cache.getKeyValueStore<{ prefix: string }>('guild_settings');

    await store.set('guild_1', { prefix: '!' });
    await store.set('guild_2', { prefix: '?' });

    assert.deepStrictEqual(await store.get('guild_1'), { prefix: '!' });
    assert.deepStrictEqual(await store.getOrDefault('guild_3', { prefix: '/' }), { prefix: '/' });

    const all = await store.all();
    assert.deepStrictEqual(all, {
      guild_1: { prefix: '!' },
      guild_2: { prefix: '?' },
    });

    await store.delete('guild_1');
    assert.strictEqual(await store.has('guild_1'), false);
  });

  test('CacheManager: defaults to in-memory cache and connects gracefully', async () => {
    const manager = new CacheManager({ driver: 'memory' });
    await manager.connect();

    assert.strictEqual(manager.driver, 'memory');
    await manager.set('test:key', 'value', 60);
    assert.strictEqual(await manager.get('test:key'), 'value');

    await manager.disconnect();
  });
});

describe('Batch 2: Background Task & Cron Scheduler', () => {
  test('cronUtils: parseDuration converts human strings to milliseconds', () => {
    assert.strictEqual(parseDuration('500ms'), 500);
    assert.strictEqual(parseDuration('15s'), 15000);
    assert.strictEqual(parseDuration('5m'), 300000);
    assert.strictEqual(parseDuration('2h'), 7200000);
    assert.strictEqual(parseDuration('1d'), 86400000);
    assert.strictEqual(parseDuration(1000), 1000);
  });

  test('cronUtils: matchesCron correctly evaluates 5-field cron patterns', () => {
    // 2026-11-29 12:00:00 (Sunday = 0)
    const testDate = new Date(2026, 10, 29, 12, 0, 0);

    assert.strictEqual(matchesCron('* * * * *', testDate), true);
    assert.strictEqual(matchesCron('0 12 * * *', testDate), true);
    assert.strictEqual(matchesCron('0 13 * * *', testDate), false);
    assert.strictEqual(matchesCron('0 12 * * 0', testDate), true);
    assert.strictEqual(matchesCron('0 12 * * 1-5', testDate), false); // Sunday is not 1-5
  });

  test('cronUtils: getNextCronDate calculates future execution timestamp', () => {
    const next = getNextCronDate('0 0 * * *');
    assert.ok(next.getTime() > Date.now());
    assert.strictEqual(next.getHours(), 0);
    assert.strictEqual(next.getMinutes(), 0);
  });

  test('TaskScheduler: manages lifecycle of interval and delayed tasks', async () => {
    const scheduler = new TaskScheduler();
    let counter = 0;

    scheduler.interval('test-interval', 20, () => {
      counter++;
    });

    assert.strictEqual(scheduler.list().length, 1);
    assert.strictEqual(scheduler.get('test-interval')?.type, 'interval');

    // Run now
    await scheduler.runNow('test-interval');
    assert.strictEqual(counter, 1);

    // Pause and resume
    assert.strictEqual(scheduler.pause('test-interval'), true);
    assert.strictEqual(scheduler.get('test-interval')?.status, 'paused');
    assert.strictEqual(scheduler.resume('test-interval'), true);
    assert.strictEqual(scheduler.get('test-interval')?.status, 'running');

    // Cancel
    assert.strictEqual(scheduler.cancel('test-interval'), true);
    assert.strictEqual(scheduler.list().length, 0);

    scheduler.stopAll();
  });
});

describe('Batch 3: Built-in Internationalization (i18n)', () => {
  test('I18nManager: translates nested keys with variable interpolation', () => {
    const i18n = new I18nManager({
      defaultLocale: 'en-US',
      translations: {
        'en-US': {
          welcome: 'Welcome, {{user}}!',
          economy: {
            balance: 'You have {coins} coins in your bank.',
          },
        },
        'es-ES': {
          welcome: '¡Bienvenido, {{user}}!',
          economy: {
            balance: 'Tienes {coins} monedas.',
          },
        },
      },
    });

    // English
    assert.strictEqual(
      i18n.t('en-US', 'welcome', { user: 'Alex' }),
      'Welcome, Alex!',
    );
    assert.strictEqual(
      i18n.t('en-US', 'economy.balance', { coins: 500 }),
      'You have 500 coins in your bank.',
    );

    // Spanish
    assert.strictEqual(
      i18n.t('es-ES', 'welcome', { user: 'Carlos' }),
      '¡Bienvenido, Carlos!',
    );
    assert.strictEqual(
      i18n.t('es-ES', 'economy.balance', { coins: 500 }),
      'Tienes 500 monedas.',
    );

    // Fallback to en-US for missing key in Spanish
    assert.strictEqual(
      i18n.t('es-ES', 'missing.key'),
      'missing.key',
    );
  });

  test('I18nManager: resolves user or server locale correctly', () => {
    const i18n = new I18nManager({
      defaultLocale: 'en-US',
      translations: {
        'en-US': {},
        'fr': {},
      },
    });

    assert.strictEqual(i18n.resolveLocale({ interaction: { locale: 'fr' } }), 'fr');
    assert.strictEqual(i18n.resolveLocale({ interaction: { locale: 'de' } }), 'en-US'); // Fallback
    assert.strictEqual(i18n.resolveLocale(null), 'en-US');
  });
});

describe('Batch 3: Health Check & Diagnostic Metrics', () => {
  test('HealthManager: check generates comprehensive diagnostic report', async () => {
    const client = new BotClient();
    const health = new HealthManager(client);

    const report = await health.check();

    assert.ok(['healthy', 'degraded', 'unhealthy'].includes(report.status));
    assert.ok(report.checks.memory.heapUsedMB > 0);
    assert.ok(report.checks.system.pid > 0);
    assert.strictEqual(typeof report.uptimeSeconds, 'number');
  });

  test('HealthManager: listen creates and starts HTTP health server', async () => {
    const health = new HealthManager();
    const server = health.listen({ port: 0, path: '/health' });

    await new Promise<void>((resolve) => {
      if (server.listening) resolve();
      else server.once('listening', () => resolve());
    });

    assert.strictEqual(server.listening, true);
    const address = server.address() as any;
    assert.ok(address.port > 0);

    // Test request handling by simulating an HTTP request/response
    let statusCode = 0;
    let responseBody = '';

    const fakeReq: any = { url: '/health', method: 'GET' };
    const fakeRes: any = {
      writeHead: (status: number) => {
        statusCode = status;
      },
      end: (data: string) => {
        responseBody = data;
      },
    };

    server.emit('request', fakeReq, fakeRes);

    // Wait microtask
    await new Promise((r) => setTimeout(r, 50));

    assert.strictEqual(statusCode, 503);
    const parsed = JSON.parse(responseBody);
    assert.strictEqual(parsed.status, 'unhealthy');

    await health.closeHttpServer();
    assert.strictEqual(server.listening, false);
  });
});
