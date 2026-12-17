import type pg from 'pg';
import { BaseAdapter } from './BaseAdapter.js';
import { matchesFilter, sortItems } from '../filterUtils.js';
import type {
  Filter,
  FindOptions,
  Identifiable,
  KeyValueStore,
  PostgresConfig,
  Repository,
} from '../types.js';

/**
 * Parse a JSONB column value that is expected to be a record/object (for Repository<T>).
 * Handles both driver-deserialized objects and stringified/double-encoded JSONB strings.
 */
function parseJsonbObject<T>(val: unknown): T {
  let current: unknown = val;
  for (let i = 0; i < 2 && typeof current === 'string'; i++) {
    try {
      current = JSON.parse(current);
    } catch {
      break;
    }
  }
  return current as T;
}

/**
 * Parse a JSONB column value for KeyValueStore<V>, where V may legitimately be a plain string.
 * Only unwraps string values that look like serialized JSON objects or arrays so plain strings
 * (e.g. "123", "Luma Coins") are preserved as strings.
 */
function parseJsonbValue<V>(val: unknown): V {
  let current: unknown = val;
  for (let i = 0; i < 2 && typeof current === 'string'; i++) {
    const trimmed = current.trim();
    if (
      (trimmed.startsWith('{') && trimmed.endsWith('}')) ||
      (trimmed.startsWith('[') && trimmed.endsWith(']'))
    ) {
      try {
        current = JSON.parse(trimmed);
        continue;
      } catch {
        break;
      }
    }
    break;
  }
  return current as V;
}

export class PostgresRepository<T extends Identifiable, IdType = string | number>
  implements Repository<T, IdType>
{
  private tableReady = false;

  constructor(
    private readonly pool: pg.Pool,
    public readonly tableName: string,
  ) {}

  private async ensureTable(): Promise<void> {
    if (this.tableReady) return;
    const client = await this.pool.connect();
    try {
      await client.query(`
        CREATE TABLE IF NOT EXISTS "${this.tableName}" (
          id VARCHAR(255) PRIMARY KEY,
          data JSONB NOT NULL,
          created_at BIGINT NOT NULL,
          updated_at BIGINT NOT NULL
        )
      `);
      await client.query(
        `CREATE INDEX IF NOT EXISTS "idx_${this.tableName}_updated" ON "${this.tableName}" (updated_at)`,
      );
      this.tableReady = true;
    } finally {
      client.release();
    }
  }

  async findById(id: IdType): Promise<T | null> {
    await this.ensureTable();
    const res = await this.pool.query(
      `SELECT data FROM "${this.tableName}" WHERE id = $1`,
      [String(id)],
    );
    if (res.rows.length === 0) return null;
    return parseJsonbObject<T>(res.rows[0].data);
  }

  async findOne(filter: Filter<T>): Promise<T | null> {
    const results = await this.find(filter, { limit: 1 });
    return results[0] ?? null;
  }

  async find(filter?: Filter<T>, options?: FindOptions<T>): Promise<T[]> {
    await this.ensureTable();
    const res = await this.pool.query(`SELECT data FROM "${this.tableName}"`);
    let items = res.rows.map((r) => parseJsonbObject<T>(r.data));

    if (filter) {
      items = items.filter((item) => matchesFilter(item, filter));
    }

    if (options?.sort) {
      items = sortItems(items, options.sort);
    }

    if (options?.skip && options.skip > 0) {
      items = items.slice(options.skip);
    }

    if (options?.limit && options.limit > 0) {
      items = items.slice(0, options.limit);
    }

    return items;
  }

  async create(data: T): Promise<T> {
    await this.ensureTable();
    const id = String(data.id ?? crypto.randomUUID());
    const itemWithId = { ...data, id } as T;
    const now = Date.now();

    await this.pool.query(
      `INSERT INTO "${this.tableName}" (id, data, created_at, updated_at) VALUES ($1, ($2::text)::jsonb, $3, $4)`,
      [id, JSON.stringify(itemWithId), now, now],
    );

    return itemWithId;
  }

  async createMany(items: T[]): Promise<T[]> {
    await this.ensureTable();
    const client = await this.pool.connect();
    const created: T[] = [];
    const now = Date.now();

    try {
      await client.query('BEGIN');
      for (const item of items) {
        const id = String(item.id ?? crypto.randomUUID());
        const itemWithId = { ...item, id } as T;
        await client.query(
          `INSERT INTO "${this.tableName}" (id, data, created_at, updated_at) VALUES ($1, ($2::text)::jsonb, $3, $4)`,
          [id, JSON.stringify(itemWithId), now, now],
        );
        created.push(itemWithId);
      }
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }

    return created;
  }

  async update(filter: Filter<T>, updateData: Partial<T>): Promise<number> {
    await this.ensureTable();
    const matches = await this.find(filter);
    if (matches.length === 0) return 0;

    const client = await this.pool.connect();
    const now = Date.now();

    try {
      await client.query('BEGIN');
      for (const current of matches) {
        const updated = { ...current, ...updateData, id: current.id };
        await client.query(
          `UPDATE "${this.tableName}" SET data = ($1::text)::jsonb, updated_at = $2 WHERE id = $3`,
          [JSON.stringify(updated), now, String(current.id)],
        );
      }
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }

    return matches.length;
  }

  async updateById(id: IdType, updateData: Partial<T>): Promise<T | null> {
    const existing = await this.findById(id);
    if (!existing) return null;

    const base = typeof existing === 'object' && existing !== null ? existing : ({} as Partial<T>);
    const updated = { ...base, ...updateData, id: (base as T).id ?? String(id) } as T;
    const now = Date.now();

    await this.pool.query(
      `UPDATE "${this.tableName}" SET data = ($1::text)::jsonb, updated_at = $2 WHERE id = $3`,
      [JSON.stringify(updated), now, String(id)],
    );

    return updated;
  }

  async upsert(id: IdType, data: Partial<T> & Record<string, any>): Promise<T> {
    await this.ensureTable();
    const existing = await this.findById(id);
    const now = Date.now();
    const base = typeof existing === 'object' && existing !== null ? existing : {};
    const item = { ...base, ...data, id: String(id) } as T;

    await this.pool.query(
      `
      INSERT INTO "${this.tableName}" (id, data, created_at, updated_at)
      VALUES ($1, ($2::text)::jsonb, $3, $4)
      ON CONFLICT (id) DO UPDATE SET
        data = EXCLUDED.data,
        updated_at = EXCLUDED.updated_at
      `,
      [String(id), JSON.stringify(item), now, now],
    );

    return item;
  }

  async delete(filter: Filter<T>): Promise<number> {
    const matches = await this.find(filter);
    if (matches.length === 0) return 0;

    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      for (const item of matches) {
        await client.query(`DELETE FROM "${this.tableName}" WHERE id = $1`, [
          String(item.id),
        ]);
      }
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }

    return matches.length;
  }

  async deleteById(id: IdType): Promise<boolean> {
    await this.ensureTable();
    const res = await this.pool.query(
      `DELETE FROM "${this.tableName}" WHERE id = $1`,
      [String(id)],
    );
    return (res.rowCount ?? 0) > 0;
  }

  async count(filter?: Filter<T>): Promise<number> {
    await this.ensureTable();
    if (!filter || Object.keys(filter).length === 0) {
      const res = await this.pool.query(
        `SELECT COUNT(*) as count FROM "${this.tableName}"`,
      );
      return parseInt(res.rows[0].count, 10);
    }
    const items = await this.find(filter);
    return items.length;
  }

  raw<RawClient>(): RawClient {
    return this.pool as unknown as RawClient;
  }
}

export class PostgresKeyValueStore<V = unknown> implements KeyValueStore<V> {
  private tableName: string;
  private tableReady = false;

  constructor(
    private readonly pool: pg.Pool,
    public readonly namespace: string,
  ) {
    this.tableName = `kv_${namespace.replace(/[^a-zA-Z0-9_]/g, '_')}`;
  }

  private async ensureTable(): Promise<void> {
    if (this.tableReady) return;
    const client = await this.pool.connect();
    try {
      await client.query(`
        CREATE TABLE IF NOT EXISTS "${this.tableName}" (
          key VARCHAR(255) PRIMARY KEY,
          value JSONB NOT NULL,
          expires_at BIGINT
        )
      `);
      await client.query(
        `CREATE INDEX IF NOT EXISTS "idx_${this.tableName}_exp" ON "${this.tableName}" (expires_at)`,
      );
      this.tableReady = true;
    } finally {
      client.release();
    }
  }

  private async cleanupExpired(): Promise<void> {
    await this.ensureTable();
    const now = Date.now();
    await this.pool.query(
      `DELETE FROM "${this.tableName}" WHERE expires_at IS NOT NULL AND expires_at <= $1`,
      [now],
    );
  }

  async get(key: string): Promise<V | null> {
    await this.cleanupExpired();
    const res = await this.pool.query(
      `SELECT value FROM "${this.tableName}" WHERE key = $1`,
      [key],
    );
    if (res.rows.length === 0) return null;
    return parseJsonbValue<V>(res.rows[0].value);
  }

  async getOrDefault(key: string, defaultValue: V): Promise<V> {
    const val = await this.get(key);
    return val !== null ? val : defaultValue;
  }

  async set(key: string, value: V, ttlSeconds?: number): Promise<void> {
    await this.ensureTable();
    const expiresAt = ttlSeconds ? Date.now() + ttlSeconds * 1000 : null;
    await this.pool.query(
      `
      INSERT INTO "${this.tableName}" (key, value, expires_at)
      VALUES ($1, ($2::text)::jsonb, $3)
      ON CONFLICT (key) DO UPDATE SET
        value = EXCLUDED.value,
        expires_at = EXCLUDED.expires_at
      `,
      [key, JSON.stringify(value), expiresAt],
    );
  }

  async delete(key: string): Promise<boolean> {
    await this.ensureTable();
    const res = await this.pool.query(
      `DELETE FROM "${this.tableName}" WHERE key = $1`,
      [key],
    );
    return (res.rowCount ?? 0) > 0;
  }

  async has(key: string): Promise<boolean> {
    return (await this.get(key)) !== null;
  }

  async all(): Promise<Record<string, V>> {
    await this.cleanupExpired();
    const res = await this.pool.query(`SELECT key, value FROM "${this.tableName}"`);
    const result: Record<string, V> = {};
    for (const row of res.rows) {
      result[row.key] = parseJsonbValue<V>(row.value);
    }
    return result;
  }

  async clear(): Promise<void> {
    await this.ensureTable();
    await this.pool.query(`DELETE FROM "${this.tableName}"`);
  }
}

function createBunPostgresPool(bunSql: any): pg.Pool {
  const runQuery = async (sql: string, params?: any[]) => {
    const res = params && params.length > 0 ? await bunSql.unsafe(sql, params) : await bunSql.unsafe(sql);
    const rows = Array.isArray(res) ? Array.from(res) : [];
    const rowCount = typeof res?.count === 'number' ? res.count : rows.length;
    return { rows, rowCount };
  };

  return {
    query: runQuery,
    connect: async () => ({
      query: runQuery,
      release: () => {},
    }),
    end: async () => {
      await bunSql.close();
    },
  } as unknown as pg.Pool;
}

export class PostgresAdapter extends BaseAdapter {
  readonly driver = 'postgres';
  private pool: pg.Pool | null = null;
  private rawClient: any = null;
  private readonly config: PostgresConfig;

  constructor(config: PostgresConfig) {
    super();
    this.config = config;
  }

  async connect(): Promise<void> {
    if (this.connected && this.pool) return;

    const bunGlobal = (globalThis as any).Bun;
    if (typeof bunGlobal?.SQL === 'function') {
      const bunSql = this.config.connectionString
        ? new bunGlobal.SQL(this.config.connectionString)
        : new bunGlobal.SQL({
            adapter: 'postgres',
            hostname: this.config.host ?? 'localhost',
            port: this.config.port ?? 5432,
            username: this.config.user,
            password: this.config.password,
            database: this.config.database,
            tls: this.config.ssl,
            max: this.config.maxConnections ?? 10,
          });

      await bunSql.unsafe('SELECT 1');
      this.rawClient = bunSql;
      this.pool = createBunPostgresPool(bunSql);
      this.connected = true;
      return;
    }

    const pgModuleName = 'pg';
    let pgMod: any;
    try {
      pgMod = await import(pgModuleName);
    } catch (err) {
      throw new Error(
        `PostgreSQL driver "pg" is not installed. Run "npm install pg" (or run on Bun to use native Bun.SQL): ${err}`,
      );
    }
    const PoolCtor = pgMod.default?.Pool ?? pgMod.Pool;

    const poolConfig: pg.PoolConfig = this.config.connectionString
      ? { connectionString: this.config.connectionString }
      : {
          host: this.config.host ?? 'localhost',
          port: this.config.port ?? 5432,
          user: this.config.user,
          password: this.config.password,
          database: this.config.database,
          ssl: this.config.ssl,
          max: this.config.maxConnections ?? 10,
        };

    this.pool = new PoolCtor(poolConfig);
    this.rawClient = this.pool;
    // Test connection
    const client = await this.pool!.connect();
    client.release();
    this.connected = true;
  }

  async disconnect(): Promise<void> {
    if (!this.connected || !this.pool) return;
    await this.pool.end();
    this.pool = null;
    this.rawClient = null;
    this.connected = false;
  }

  private assertConnected(): pg.Pool {
    if (!this.connected || !this.pool) {
      throw new Error('PostgresAdapter is not connected. Call connect() first.');
    }
    return this.pool;
  }

  getRepository<T extends Identifiable, IdType = string | number>(collectionName: string): Repository<T, IdType> {
    const pool = this.assertConnected();
    return new PostgresRepository<T, IdType>(pool, collectionName);
  }

  getKeyValueStore<V = unknown>(namespace: string): KeyValueStore<V> {
    const pool = this.assertConnected();
    return new PostgresKeyValueStore<V>(pool, namespace);
  }

  getRawClient<Client = pg.Pool>(): Client {
    this.assertConnected();
    return this.rawClient as unknown as Client;
  }
}
