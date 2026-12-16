import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import type pg from 'pg';
import {
  PostgresAdapter,
  PostgresKeyValueStore,
  PostgresRepository,
} from '../database/adapters/PostgresAdapter.js';

interface GuildConfig {
  id: string;
  prefix: string;
  modules: {
    moderation: boolean;
    welcome: boolean;
  };
  logChannelId?: string;
  [key: string]: unknown;
}

/**
 * In-memory simulator of Bun.SQL's Postgres wire behavior:
 * - Rejects multi-statement queries (just like Bun.SQL prepared statements).
 * - If a JSONB parameter is passed WITHOUT `::text)::jsonb`, stores it as a raw
 *   JSON string (reproducing Bun.SQL's JSONB double-encoding bug).
 * - If a JSONB parameter is cast with `($N::text)::jsonb`, parses it as proper JSONB.
 */
function createMockBunSql() {
  const repoRows = new Map<string, Map<string, any>>();
  const kvRows = new Map<string, Map<string, { value: any; expires_at: number | null }>>();
  const executedQueries: Array<{ sql: string; params: any[] }> = [];

  const getRepoTable = (name: string) => {
    if (!repoRows.has(name)) repoRows.set(name, new Map());
    return repoRows.get(name)!;
  };

  const getKvTable = (name: string) => {
    if (!kvRows.has(name)) kvRows.set(name, new Map());
    return kvRows.get(name)!;
  };

  const parseJsonbParam = (sql: string, paramIndex: number, raw: unknown) => {
    const castPattern = new RegExp(`\\(\\$${paramIndex}::text\\)::jsonb`, 'i');
    if (castPattern.test(sql) && typeof raw === 'string') {
      return JSON.parse(raw);
    }
    // Without ::text::jsonb, simulate Bun.SQL double-encoding stringified JSON as a raw string
    return raw;
  };

  const unsafe = async (sql: string, params: any[] = []): Promise<any[] & { count: number }> => {
    const trimmed = sql.trim();
    executedQueries.push({ sql: trimmed, params });

    // Reject multi-statement DDL (e.g. CREATE TABLE ...; CREATE INDEX ...;)
    const withoutTrailingSemi = trimmed.replace(/;\s*$/, '');
    if (withoutTrailingSemi.includes(';')) {
      throw new Error('cannot insert multiple commands into a prepared statement');
    }

    if (/^SELECT 1$/i.test(trimmed)) {
      return Object.assign([{ '?column?': 1 }] as any[], { count: 1 });
    }
    if (/^(BEGIN|COMMIT|ROLLBACK|CREATE TABLE|CREATE INDEX)/i.test(trimmed)) {
      return Object.assign([] as any[], { count: 0 });
    }

    // KV store queries (table name starts with kv_)
    const kvInsert = trimmed.match(/^INSERT INTO "(kv_[^"]+)"/i);
    if (kvInsert) {
      const table = getKvTable(kvInsert[1]!);
      const key = params[0] as string;
      const value = parseJsonbParam(trimmed, 2, params[1]);
      const expires_at = (params[2] as number | null) ?? null;
      table.set(key, { value, expires_at });
      return Object.assign([] as any[], { count: 1 });
    }

    const kvDeleteExpired = trimmed.match(/^DELETE FROM "(kv_[^"]+)" WHERE expires_at/i);
    if (kvDeleteExpired) {
      return Object.assign([] as any[], { count: 0 });
    }

    const kvSelectOne = trimmed.match(/^SELECT value FROM "(kv_[^"]+)" WHERE key = \$1/i);
    if (kvSelectOne) {
      const table = getKvTable(kvSelectOne[1]!);
      const row = table.get(params[0]);
      const rows: any[] = row ? [{ value: row.value }] : [];
      return Object.assign(rows, { count: rows.length });
    }

    const kvSelectAll = trimmed.match(/^SELECT key, value FROM "(kv_[^"]+)"$/i);
    if (kvSelectAll) {
      const table = getKvTable(kvSelectAll[1]!);
      const rows: any[] = Array.from(table.entries()).map(([key, r]) => ({ key, value: r.value }));
      return Object.assign(rows, { count: rows.length });
    }

    // Repository queries
    const repoInsert = trimmed.match(/^INSERT INTO "([^"]+)"/i);
    if (repoInsert) {
      const table = getRepoTable(repoInsert[1]!);
      const id = params[0] as string;
      const data = parseJsonbParam(trimmed, 2, params[1]);
      table.set(id, data);
      return Object.assign([] as any[], { count: 1 });
    }

    const repoUpdate = trimmed.match(/^UPDATE "([^"]+)" SET data =/i);
    if (repoUpdate) {
      const table = getRepoTable(repoUpdate[1]!);
      const data = parseJsonbParam(trimmed, 1, params[0]);
      const id = params[2] as string;
      table.set(id, data);
      return Object.assign([] as any[], { count: 1 });
    }

    const repoSelectOne = trimmed.match(/^SELECT data FROM "([^"]+)" WHERE id = \$1/i);
    if (repoSelectOne) {
      const table = getRepoTable(repoSelectOne[1]!);
      const row = table.get(params[0]);
      const rows: any[] = row !== undefined ? [{ data: row }] : [];
      return Object.assign(rows, { count: rows.length });
    }

    const repoSelectAll = trimmed.match(/^SELECT data FROM "([^"]+)"$/i);
    if (repoSelectAll) {
      const table = getRepoTable(repoSelectAll[1]!);
      const rows: any[] = Array.from(table.values()).map((data) => ({ data }));
      return Object.assign(rows, { count: rows.length });
    }

    return Object.assign([] as any[], { count: 0 });
  };

  return {
    unsafe,
    close: async () => {},
    repoRows,
    kvRows,
    executedQueries,
  };
}

function createPoolFromMock(mockSql: ReturnType<typeof createMockBunSql>): pg.Pool {
  const runQuery = async (sql: string, params?: any[]) => {
    const res =
      params && params.length > 0 ? await mockSql.unsafe(sql, params) : await mockSql.unsafe(sql);
    const rows = Array.isArray(res) ? Array.from(res) : [];
    const rowCount = typeof res?.count === 'number' ? res.count : rows.length;
    return { rows, rowCount };
  };
  return {
    query: runQuery,
    connect: async () => ({ query: runQuery, release: () => {} }),
    end: async () => {
      await mockSql.close();
    },
  } as unknown as pg.Pool;
}

describe('PostgresAdapter JSONB handling under Bun.SQL', () => {
  test('create() -> findById() -> upsert() -> findById() preserves objects with no numeric character keys', async () => {
    const mockSql = createMockBunSql();
    const pool = createPoolFromMock(mockSql);
    const repo = new PostgresRepository<GuildConfig>(pool, 'guild_configs');

    const created = await repo.create({
      id: 'guild-1',
      prefix: '!',
      modules: { moderation: true, welcome: false },
    });
    assert.strictEqual(created.id, 'guild-1');

    const afterCreate = await repo.findById('guild-1');
    assert.notStrictEqual(afterCreate, null);
    assert.strictEqual(typeof afterCreate, 'object');
    assert.strictEqual(afterCreate!.prefix, '!');
    assert.deepStrictEqual(afterCreate!.modules, { moderation: true, welcome: false });
    assert.strictEqual((afterCreate as any)['0'], undefined);

    await repo.upsert('guild-1', { logChannelId: 'chan-99' });

    const afterUpsert = await repo.findById('guild-1');
    assert.notStrictEqual(afterUpsert, null);
    assert.strictEqual(typeof afterUpsert, 'object');
    assert.deepStrictEqual(afterUpsert, {
      id: 'guild-1',
      prefix: '!',
      modules: { moderation: true, welcome: false },
      logChannelId: 'chan-99',
    });
    // Ensure no character-indexed corruption keys ("0", "1", "2", ...) exist
    assert.strictEqual(
      Object.keys(afterUpsert!).every((k) => !/^\d+$/.test(k)),
      true,
    );
  });

  test('casts JSONB parameters with ::text::jsonb across create, createMany, update, updateById, and upsert', async () => {
    const mockSql = createMockBunSql();
    const pool = createPoolFromMock(mockSql);
    const repo = new PostgresRepository<GuildConfig>(pool, 'guild_configs');

    await repo.create({ id: 'g1', prefix: '!', modules: { moderation: true, welcome: false } });
    await repo.createMany([
      { id: 'g2', prefix: '?', modules: { moderation: false, welcome: true } },
    ]);
    await repo.updateById('g1', { prefix: '.' });
    await repo.update({ prefix: '?' }, { logChannelId: 'chan-2' });
    await repo.upsert('g3', { prefix: '$', modules: { moderation: true, welcome: true } });

    const writeQueries = mockSql.executedQueries.filter((q) =>
      /^(INSERT INTO|UPDATE)/i.test(q.sql),
    );
    assert.strictEqual(writeQueries.length, 5);
    for (const q of writeQueries) {
      assert.match(q.sql, /\(\$\d+::text\)::jsonb/i);
    }

    const g1 = await repo.findById('g1');
    const g2 = await repo.findById('g2');
    const g3 = await repo.findById('g3');
    assert.strictEqual(g1?.prefix, '.');
    assert.strictEqual(g2?.logChannelId, 'chan-2');
    assert.strictEqual(g3?.prefix, '$');
  });

  test('heals legacy double-encoded JSONB strings on findById(), find(), updateById(), and upsert()', async () => {
    const mockSql = createMockBunSql();
    const pool = createPoolFromMock(mockSql);
    const repo = new PostgresRepository<GuildConfig>(pool, 'guild_configs');

    // Seed a legacy double-encoded JSON string directly into the table
    const table = new Map<string, any>();
    table.set(
      'legacy-1',
      JSON.stringify({
        id: 'legacy-1',
        prefix: '!',
        modules: { moderation: true, welcome: false },
      }),
    );
    mockSql.repoRows.set('guild_configs', table);

    const found = await repo.findById('legacy-1');
    assert.strictEqual(typeof found, 'object');
    assert.deepStrictEqual(found, {
      id: 'legacy-1',
      prefix: '!',
      modules: { moderation: true, welcome: false },
    });

    const filtered = await repo.find({ prefix: '!' });
    assert.strictEqual(filtered.length, 1);
    assert.strictEqual(filtered[0]!.id, 'legacy-1');

    // Upserting over a legacy double-encoded row must NOT spread string characters
    await repo.upsert('legacy-1', { logChannelId: 'chan-healed' });
    const afterUpsert = await repo.findById('legacy-1');
    assert.deepStrictEqual(afterUpsert, {
      id: 'legacy-1',
      prefix: '!',
      modules: { moderation: true, welcome: false },
      logChannelId: 'chan-healed',
    });
    assert.strictEqual(
      Object.keys(afterUpsert!).every((k) => !/^\d+$/.test(k)),
      true,
    );

    // updateById() also works cleanly on a legacy row
    table.set(
      'legacy-2',
      JSON.stringify({
        id: 'legacy-2',
        prefix: '?',
        modules: { moderation: false, welcome: false },
      }),
    );
    const updated = await repo.updateById('legacy-2', { prefix: '/' });
    assert.deepStrictEqual(updated, {
      id: 'legacy-2',
      prefix: '/',
      modules: { moderation: false, welcome: false },
    });
    assert.strictEqual(
      Object.keys(updated!).every((k) => !/^\d+$/.test(k)),
      true,
    );
  });

  test('PostgresKeyValueStore splits DDL statements, casts JSONB, preserves plain strings, and heals double-encoded objects', async () => {
    const mockSql = createMockBunSql();
    const pool = createPoolFromMock(mockSql);
    const kv = new PostgresKeyValueStore<any>(pool, 'settings');

    await kv.set('obj', { theme: 'dark', retries: 3 });
    await kv.set('plainStr', 'Luma Coins');
    await kv.set('numericStr', '12345');
    await kv.set('num', 42);

    assert.deepStrictEqual(await kv.get('obj'), { theme: 'dark', retries: 3 });
    assert.strictEqual(await kv.get('plainStr'), 'Luma Coins');
    assert.strictEqual(await kv.get('numericStr'), '12345');
    assert.strictEqual(typeof (await kv.get('numericStr')), 'string');
    assert.strictEqual(await kv.get('num'), 42);

    // Seed a legacy double-encoded object string directly in KV table
    mockSql.kvRows.get('kv_settings')!.set('legacyObj', {
      value: JSON.stringify({ migrated: true }),
      expires_at: null,
    });

    assert.deepStrictEqual(await kv.get('legacyObj'), { migrated: true });
    const all = await kv.all();
    assert.deepStrictEqual(all.legacyObj, { migrated: true });
    assert.strictEqual(all.numericStr, '12345');
  });

  test('PostgresAdapter connects via Bun.SQL and passes queries cleanly end-to-end', async () => {
    const mockSql = createMockBunSql();
    const bunGlobal = (globalThis as any).Bun;
    const originalSQL = bunGlobal?.SQL;

    if (!bunGlobal) {
      (globalThis as any).Bun = {};
    }
    (globalThis as any).Bun.SQL = function MockBunSQL() {
      return mockSql;
    };

    try {
      const adapter = new PostgresAdapter({
        driver: 'postgres',
        connectionString: 'postgres://localhost/test',
      });
      await adapter.connect();

      const repo = adapter.getRepository<GuildConfig>('guilds');
      await repo.create({
        id: '123',
        prefix: '!',
        modules: { moderation: true, welcome: true },
      });
      await repo.upsert('123', { logChannelId: '999' });

      const result = await repo.findById('123');
      assert.strictEqual(typeof result, 'object');
      assert.deepStrictEqual(result, {
        id: '123',
        prefix: '!',
        modules: { moderation: true, welcome: true },
        logChannelId: '999',
      });
      assert.strictEqual(
        Object.keys(result!).every((k) => !/^\d+$/.test(k)),
        true,
      );

      await adapter.disconnect();
    } finally {
      if (bunGlobal) {
        bunGlobal.SQL = originalSQL;
      } else {
        delete (globalThis as any).Bun;
      }
    }
  });
});
