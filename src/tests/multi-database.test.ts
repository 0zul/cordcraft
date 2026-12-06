import { describe, test } from 'node:test';
import * as assert from 'node:assert';
import {
  BotClient,
  CommandContext,
  DatabaseManager,
  HealthManager,
  isMultiDatabaseConfig,
  resolveConfig,
  type MultiDatabaseConfig,
} from '../index.js';

interface UserRecord {
  id: string;
  username: string;
  coins: number;
  [key: string]: unknown;
}

interface AuditLogRecord {
  id: string;
  action: string;
  actorId: string;
  [key: string]: unknown;
}

describe('Multi-Database Connections & Workload Allocation', () => {
  test('backwards compatibility: single DatabaseConfig works seamlessly', async () => {
    const db = new DatabaseManager({ driver: 'sqlite', filename: ':memory:' });
    await db.connect();

    assert.strictEqual(db.isMultiDatabase, false);
    assert.strictEqual(db.defaultConnectionName, 'default');
    assert.strictEqual(db.driver, 'sqlite');
    assert.deepStrictEqual(db.listConnections(), ['default']);
    assert.strictEqual(db.isConnected(), true);

    const users = db.getRepository<UserRecord>('users');
    await users.create({ id: 'u1', username: 'Alice', coins: 100 });
    const found = await users.findById('u1');
    assert.strictEqual(found?.username, 'Alice');

    await db.disconnect();
    assert.strictEqual(db.isConnected(), false);
  });

  test('routes repositories and key-value stores across separate isolated databases', async () => {
    const config: MultiDatabaseConfig = {
      default: 'main',
      connections: {
        main: { driver: 'sqlite', filename: ':memory:' },
        analytics: { driver: 'sqlite', filename: ':memory:' },
        sessions: { driver: 'sqlite', filename: ':memory:' },
      },
      routing: {
        repositories: {
          audit_logs: 'analytics',
          'metrics_*': 'analytics',
          'metrics_guild_*': 'sessions', // more specific wildcard wins over 'metrics_*'
        },
        keyValueStores: {
          guild_settings: 'main',
          'temp_*': 'sessions',
        },
      },
    };

    assert.strictEqual(isMultiDatabaseConfig(config), true);

    const db = new DatabaseManager(config);
    await db.connect();

    assert.strictEqual(db.isMultiDatabase, true);
    assert.strictEqual(db.defaultConnectionName, 'main');
    assert.deepStrictEqual(db.listConnections(), ['main', 'analytics', 'sessions']);
    assert.strictEqual(db.isConnected(), true);

    // Check route resolution
    assert.strictEqual(db.resolveRepositoryConnection('users'), 'main');
    assert.strictEqual(db.resolveRepositoryConnection('audit_logs'), 'analytics');
    assert.strictEqual(db.resolveRepositoryConnection('metrics_commands'), 'analytics');
    assert.strictEqual(db.resolveRepositoryConnection('metrics_guild_123'), 'sessions');
    assert.strictEqual(db.resolveKeyValueStoreConnection('guild_settings'), 'main');
    assert.strictEqual(db.resolveKeyValueStoreConnection('temp_captchas'), 'sessions');
    assert.strictEqual(db.resolveKeyValueStoreConnection('unmatched_ns'), 'main');

    // Verify true physical isolation between connections
    const usersRepo = db.getRepository<UserRecord>('users');
    const logsRepo = db.getRepository<AuditLogRecord>('audit_logs');

    await usersRepo.create({ id: '1', username: 'Bob', coins: 50 });
    await logsRepo.create({ id: 'log_1', action: 'BAN', actorId: 'mod_1' });

    // 'users' should exist in 'main', NOT in 'analytics'
    const mainUsers = await db.use('main').getRepository<UserRecord>('users').findById('1');
    const analyticsUsers = await db.use('analytics').getRepository<UserRecord>('users').findById('1');
    assert.strictEqual(mainUsers?.username, 'Bob');
    assert.strictEqual(analyticsUsers, null);

    // 'audit_logs' should exist in 'analytics', NOT in 'main'
    const analyticsLogs = await db.use('analytics').getRepository<AuditLogRecord>('audit_logs').findById('log_1');
    const mainLogs = await db.use('main').getRepository<AuditLogRecord>('audit_logs').findById('log_1');
    assert.strictEqual(analyticsLogs?.action, 'BAN');
    assert.strictEqual(mainLogs, null);

    // Verify KeyValueStore isolation
    const tempKv = db.getKeyValueStore<string>('temp_captchas');
    await tempKv.set('u1', 'ABC123');
    assert.strictEqual(await db.use('sessions').getKeyValueStore<string>('temp_captchas').get('u1'), 'ABC123');
    assert.strictEqual(await db.use('main').getKeyValueStore<string>('temp_captchas').get('u1'), null);

    // Explicit per-call connection override
    const explicitMainLogs = db.getRepository<AuditLogRecord>('audit_logs', 'main');
    await explicitMainLogs.create({ id: 'log_main', action: 'OVERRIDE', actorId: 'sys' });
    assert.strictEqual((await db.use('main').getRepository<AuditLogRecord>('audit_logs').findById('log_main'))?.action, 'OVERRIDE');
    assert.strictEqual(await db.use('analytics').getRepository<AuditLogRecord>('audit_logs').findById('log_main'), null);

    // Raw client access per connection
    assert.notStrictEqual(db.raw('main'), db.raw('analytics'));

    await db.disconnect();
    assert.strictEqual(db.isConnected(), false);
  });

  test('supports defaultRepository and defaultKeyValueStore routing overrides', async () => {
    const db = new DatabaseManager({
      default: 'main',
      connections: {
        main: { driver: 'sqlite', filename: ':memory:' },
        docs: { driver: 'sqlite', filename: ':memory:' },
        kv: { driver: 'sqlite', filename: ':memory:' },
      },
      routing: {
        defaultRepository: 'docs',
        defaultKeyValueStore: 'kv',
        repositories: {
          users: 'main',
        },
      },
    });

    assert.strictEqual(db.resolveRepositoryConnection('users'), 'main');
    assert.strictEqual(db.resolveRepositoryConnection('anything_else'), 'docs');
    assert.strictEqual(db.resolveKeyValueStoreConnection('any_namespace'), 'kv');
  });

  test('runtime addConnection, allocateRepository, allocateKeyValueStore, and removeConnection', async () => {
    const db = new DatabaseManager({
      connections: {
        main: { driver: 'sqlite', filename: ':memory:' },
      },
    });
    await db.connect();

    assert.strictEqual(db.defaultConnectionName, 'main');
    assert.strictEqual(db.isMultiDatabase, false);

    // Dynamically add a second database and connect it
    db.addConnection('secondary', { driver: 'sqlite', filename: ':memory:' });
    await db.connect('secondary');

    assert.strictEqual(db.isMultiDatabase, true);
    assert.strictEqual(db.hasConnection('secondary'), true);
    assert.strictEqual(db.isConnected('secondary'), true);

    // Dynamically allocate routes
    db.allocateRepository('events_*', 'secondary');
    db.allocateKeyValueStore('ephemeral', 'secondary');

    assert.strictEqual(db.resolveRepositoryConnection('events_voice'), 'secondary');
    assert.strictEqual(db.resolveKeyValueStoreConnection('ephemeral'), 'secondary');

    const routing = db.getRouting();
    assert.strictEqual(routing.repositories['events_*'], 'secondary');
    assert.strictEqual(routing.keyValueStores['ephemeral'], 'secondary');

    // Removing default connection should throw
    await assert.rejects(async () => {
      await db.removeConnection('main');
    }, /Cannot remove the default database connection/);

    // Remove secondary connection and verify routes are cleaned up
    const removed = await db.removeConnection('secondary');
    assert.strictEqual(removed, true);
    assert.strictEqual(db.hasConnection('secondary'), false);
    assert.strictEqual(db.resolveRepositoryConnection('events_voice'), 'main');

    await db.disconnect();
  });

  test('validates connection names and throws descriptive errors', () => {
    assert.throws(() => {
      new DatabaseManager({ connections: {} });
    }, /requires at least one connection/);

    assert.throws(() => {
      new DatabaseManager({
        default: 'missing',
        connections: { main: { driver: 'sqlite', filename: ':memory:' } },
      });
    }, /Database connection "missing" is not configured/);

    assert.throws(() => {
      new DatabaseManager({
        connections: { main: { driver: 'sqlite', filename: ':memory:' } },
        routing: { repositories: { logs: 'unknown_db' } },
      });
    }, /Database connection "unknown_db" is not configured/);

    const db = new DatabaseManager({
      connections: { main: { driver: 'sqlite', filename: ':memory:' } },
    });

    assert.throws(() => {
      db.use('nope');
    }, /Database connection "nope" is not configured/);

    assert.throws(() => {
      db.allocateRepository('logs', 'nope');
    }, /Database connection "nope" is not configured/);
  });

  test('supports multi-driver metadata (e.g. postgres as main, mongodb for analytics) without connecting', () => {
    const db = new DatabaseManager({
      default: 'main',
      connections: {
        main: { driver: 'postgres', connectionString: 'postgres://localhost:5432/bot' },
        analytics: { driver: 'mongodb', uri: 'mongodb://localhost:27017', dbName: 'analytics' },
        local: { driver: 'sqlite', filename: ':memory:' },
      },
      routing: {
        repositories: {
          audit_logs: 'analytics',
          'stats_*': 'analytics',
        },
        keyValueStores: {
          cache: 'local',
        },
      },
    });

    assert.strictEqual(db.driver, 'postgres');
    assert.deepStrictEqual(db.getDrivers(), {
      main: 'postgres',
      analytics: 'mongodb',
      local: 'sqlite',
    });
    assert.strictEqual(db.resolveRepositoryConnection('users'), 'main');
    assert.strictEqual(db.resolveRepositoryConnection('audit_logs'), 'analytics');
    assert.strictEqual(db.resolveRepositoryConnection('stats_daily'), 'analytics');
    assert.strictEqual(db.resolveKeyValueStoreConnection('cache'), 'local');
  });

  test('ConfigManager & BotClient preserve MultiDatabaseConfig cleanly without leaking sqlite defaults', async () => {
    const resolved = resolveConfig({
      database: {
        default: 'main',
        connections: {
          main: { driver: 'sqlite', filename: ':memory:' },
          analytics: { driver: 'sqlite', filename: ':memory:' },
        },
        routing: {
          repositories: { logs: 'analytics' },
        },
      },
    });

    assert.strictEqual(isMultiDatabaseConfig(resolved.database), true);
    assert.strictEqual('driver' in resolved.database, false);

    const client = new BotClient({
      database: {
        default: 'main',
        connections: {
          main: { driver: 'sqlite', filename: ':memory:' },
          analytics: { driver: 'sqlite', filename: ':memory:' },
        },
        routing: {
          repositories: { logs: 'analytics' },
          keyValueStores: { telemetry: 'analytics' },
        },
      },
      logger: { provider: 'console', level: 'error' },
    });

    await client.database.connect();

    // CommandContext shortcuts pass through routing & explicit connection overrides
    const ctx = new CommandContext(client, {} as any);
    await ctx.getRepository<AuditLogRecord>('logs').create({
      id: 'l1',
      action: 'KICK',
      actorId: 'mod1',
    });
    await ctx.getKeyValueStore<number>('telemetry').set('commands', 42);

    assert.strictEqual(
      (await client.database.use('analytics').getRepository<AuditLogRecord>('logs').findById('l1'))?.action,
      'KICK',
    );
    assert.strictEqual(
      await client.database.use('main').getRepository<AuditLogRecord>('logs').findById('l1'),
      null,
    );
    assert.strictEqual(
      await ctx.getKeyValueStore<number>('telemetry', 'analytics').get('commands'),
      42,
    );

    // HealthManager checks all database connections
    const health = new HealthManager(client);
    const report = await health.check();
    assert.strictEqual(report.checks.database.status, 'connected');
    assert.ok(report.checks.database.connections);
    assert.strictEqual(report.checks.database.connections?.main?.status, 'connected');
    assert.strictEqual(report.checks.database.connections?.analytics?.status, 'connected');

    // Disconnect one connection -> HealthManager reports disconnected
    await client.database.disconnect('analytics');
    const degradedReport = await health.check();
    assert.strictEqual(degradedReport.checks.database.status, 'disconnected');
    assert.strictEqual(degradedReport.checks.database.connections?.main?.status, 'connected');
    assert.strictEqual(degradedReport.checks.database.connections?.analytics?.status, 'disconnected');

    await client.database.disconnect();
  });
});
