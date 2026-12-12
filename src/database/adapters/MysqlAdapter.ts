import type mysql from 'mysql2/promise';
import { BaseAdapter } from './BaseAdapter.js';
import { matchesFilter, sortItems } from '../filterUtils.js';
import type {
  Filter,
  FindOptions,
  Identifiable,
  KeyValueStore,
  MysqlConfig,
  Repository,
} from '../types.js';

export class MysqlRepository<T extends Identifiable, IdType = string | number>
  implements Repository<T, IdType>
{
  private tableReady = false;

  constructor(
    private readonly pool: mysql.Pool,
    public readonly tableName: string,
  ) {}

  private async ensureTable(): Promise<void> {
    if (this.tableReady) return;
    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS \`${this.tableName}\` (
        id VARCHAR(255) PRIMARY KEY,
        data LONGTEXT NOT NULL,
        created_at BIGINT NOT NULL,
        updated_at BIGINT NOT NULL,
        INDEX idx_updated (updated_at)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);
    this.tableReady = true;
  }

  async findById(id: IdType): Promise<T | null> {
    await this.ensureTable();
    const [rows] = await this.pool.query<any[]>(
      `SELECT data FROM \`${this.tableName}\` WHERE id = ?`,
      [String(id)],
    );
    if (!rows || rows.length === 0) return null;
    return JSON.parse(rows[0].data) as T;
  }

  async findOne(filter: Filter<T>): Promise<T | null> {
    const results = await this.find(filter, { limit: 1 });
    return results[0] ?? null;
  }

  async find(filter?: Filter<T>, options?: FindOptions<T>): Promise<T[]> {
    await this.ensureTable();
    const [rows] = await this.pool.query<any[]>(
      `SELECT data FROM \`${this.tableName}\``,
    );
    let items = (rows || []).map((r: any) => JSON.parse(r.data) as T);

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
      `INSERT INTO \`${this.tableName}\` (id, data, created_at, updated_at) VALUES (?, ?, ?, ?)`,
      [id, JSON.stringify(itemWithId), now, now],
    );

    return itemWithId;
  }

  async createMany(items: T[]): Promise<T[]> {
    await this.ensureTable();
    const conn = await this.pool.getConnection();
    const created: T[] = [];
    const now = Date.now();

    try {
      await conn.beginTransaction();
      for (const item of items) {
        const id = String(item.id ?? crypto.randomUUID());
        const itemWithId = { ...item, id } as T;
        await conn.query(
          `INSERT INTO \`${this.tableName}\` (id, data, created_at, updated_at) VALUES (?, ?, ?, ?)`,
          [id, JSON.stringify(itemWithId), now, now],
        );
        created.push(itemWithId);
      }
      await conn.commit();
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }

    return created;
  }

  async update(filter: Filter<T>, updateData: Partial<T>): Promise<number> {
    await this.ensureTable();
    const matches = await this.find(filter);
    if (matches.length === 0) return 0;

    const conn = await this.pool.getConnection();
    const now = Date.now();

    try {
      await conn.beginTransaction();
      for (const current of matches) {
        const updated = { ...current, ...updateData, id: current.id };
        await conn.query(
          `UPDATE \`${this.tableName}\` SET data = ?, updated_at = ? WHERE id = ?`,
          [JSON.stringify(updated), now, String(current.id)],
        );
      }
      await conn.commit();
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }

    return matches.length;
  }

  async updateById(id: IdType, updateData: Partial<T>): Promise<T | null> {
    const existing = await this.findById(id);
    if (!existing) return null;

    const updated = { ...existing, ...updateData, id: existing.id } as T;
    const now = Date.now();

    await this.pool.query(
      `UPDATE \`${this.tableName}\` SET data = ?, updated_at = ? WHERE id = ?`,
      [JSON.stringify(updated), now, String(id)],
    );

    return updated;
  }

  async upsert(id: IdType, data: Partial<T> & Record<string, any>): Promise<T> {
    await this.ensureTable();
    const existing = await this.findById(id);
    const now = Date.now();
    const item = { ...(existing ?? {}), ...data, id: String(id) } as T;

    await this.pool.query(
      `
      INSERT INTO \`${this.tableName}\` (id, data, created_at, updated_at)
      VALUES (?, ?, ?, ?)
      ON DUPLICATE KEY UPDATE
        data = VALUES(data),
        updated_at = VALUES(updated_at)
      `,
      [String(id), JSON.stringify(item), now, now],
    );

    return item;
  }

  async delete(filter: Filter<T>): Promise<number> {
    const matches = await this.find(filter);
    if (matches.length === 0) return 0;

    const conn = await this.pool.getConnection();
    try {
      await conn.beginTransaction();
      for (const item of matches) {
        await conn.query(`DELETE FROM \`${this.tableName}\` WHERE id = ?`, [
          String(item.id),
        ]);
      }
      await conn.commit();
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }

    return matches.length;
  }

  async deleteById(id: IdType): Promise<boolean> {
    await this.ensureTable();
    const [res] = await this.pool.query<mysql.ResultSetHeader>(
      `DELETE FROM \`${this.tableName}\` WHERE id = ?`,
      [String(id)],
    );
    return res.affectedRows > 0;
  }

  async count(filter?: Filter<T>): Promise<number> {
    await this.ensureTable();
    if (!filter || Object.keys(filter).length === 0) {
      const [rows] = await this.pool.query<any[]>(
        `SELECT COUNT(*) as count FROM \`${this.tableName}\``,
      );
      return Number(rows[0].count);
    }
    const items = await this.find(filter);
    return items.length;
  }

  raw<RawClient>(): RawClient {
    return this.pool as unknown as RawClient;
  }
}

export class MysqlKeyValueStore<V = unknown> implements KeyValueStore<V> {
  private tableName: string;
  private tableReady = false;

  constructor(
    private readonly pool: mysql.Pool,
    public readonly namespace: string,
  ) {
    this.tableName = `kv_${namespace.replace(/[^a-zA-Z0-9_]/g, '_')}`;
  }

  private async ensureTable(): Promise<void> {
    if (this.tableReady) return;
    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS \`${this.tableName}\` (
        \`key\` VARCHAR(255) PRIMARY KEY,
        \`value\` LONGTEXT NOT NULL,
        \`expires_at\` BIGINT,
        INDEX idx_exp (expires_at)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);
    this.tableReady = true;
  }

  private async cleanupExpired(): Promise<void> {
    await this.ensureTable();
    const now = Date.now();
    await this.pool.query(
      `DELETE FROM \`${this.tableName}\` WHERE expires_at IS NOT NULL AND expires_at <= ?`,
      [now],
    );
  }

  async get(key: string): Promise<V | null> {
    await this.cleanupExpired();
    const [rows] = await this.pool.query<any[]>(
      `SELECT \`value\` FROM \`${this.tableName}\` WHERE \`key\` = ?`,
      [key],
    );
    if (!rows || rows.length === 0) return null;
    return JSON.parse(rows[0].value) as V;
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
      INSERT INTO \`${this.tableName}\` (\`key\`, \`value\`, \`expires_at\`)
      VALUES (?, ?, ?)
      ON DUPLICATE KEY UPDATE
        \`value\` = VALUES(\`value\`),
        \`expires_at\` = VALUES(\`expires_at\`)
      `,
      [key, JSON.stringify(value), expiresAt],
    );
  }

  async delete(key: string): Promise<boolean> {
    await this.ensureTable();
    const [res] = await this.pool.query<mysql.ResultSetHeader>(
      `DELETE FROM \`${this.tableName}\` WHERE \`key\` = ?`,
      [key],
    );
    return res.affectedRows > 0;
  }

  async has(key: string): Promise<boolean> {
    return (await this.get(key)) !== null;
  }

  async all(): Promise<Record<string, V>> {
    await this.cleanupExpired();
    const [rows] = await this.pool.query<any[]>(
      `SELECT \`key\`, \`value\` FROM \`${this.tableName}\``,
    );
    const result: Record<string, V> = {};
    for (const row of rows || []) {
      result[row.key] = JSON.parse(row.value);
    }
    return result;
  }

  async clear(): Promise<void> {
    await this.ensureTable();
    await this.pool.query(`DELETE FROM \`${this.tableName}\``);
  }
}

function createBunMysqlPool(bunSql: any): mysql.Pool {
  const runQuery = async (sql: string, params?: any[]) => {
    const res = params && params.length > 0 ? await bunSql.unsafe(sql, params) : await bunSql.unsafe(sql);
    const trimmed = sql.trimStart().toUpperCase();
    if (trimmed.startsWith('SELECT') || trimmed.startsWith('SHOW') || trimmed.startsWith('DESCRIBE')) {
      return [Array.isArray(res) ? Array.from(res) : [], []];
    }
    const affectedRows =
      typeof res?.affectedRows === 'number'
        ? res.affectedRows
        : typeof res?.count === 'number'
          ? res.count
          : 0;
    return [{ affectedRows }, []];
  };

  return {
    query: runQuery,
    getConnection: async () => ({
      query: runQuery,
      ping: async () => {
        await bunSql.unsafe('SELECT 1');
      },
      release: () => {},
    }),
    end: async () => {
      await bunSql.close();
    },
  } as unknown as mysql.Pool;
}

export class MysqlAdapter extends BaseAdapter {
  readonly driver = 'mysql';
  private pool: mysql.Pool | null = null;
  private rawClient: any = null;
  private readonly config: MysqlConfig;

  constructor(config: MysqlConfig) {
    super();
    this.config = config;
  }

  async connect(): Promise<void> {
    if (this.connected && this.pool) return;

    const bunGlobal = (globalThis as any).Bun;
    if (typeof bunGlobal?.SQL === 'function') {
      const bunSql = new bunGlobal.SQL({
        adapter: 'mysql',
        hostname: this.config.host ?? 'localhost',
        port: this.config.port ?? 3306,
        username: this.config.user,
        password: this.config.password,
        database: this.config.database,
        tls: this.config.ssl,
        max: this.config.connectionLimit ?? 10,
      });

      await bunSql.unsafe('SELECT 1');
      this.rawClient = bunSql;
      this.pool = createBunMysqlPool(bunSql);
      this.connected = true;
      return;
    }

    const mysqlModuleName = 'mysql2/promise';
    let mysqlMod: any;
    try {
      mysqlMod = await import(mysqlModuleName);
    } catch (err) {
      throw new Error(
        `MySQL driver "mysql2" is not installed. Run "npm install mysql2" (or run on Bun to use native Bun.SQL): ${err}`,
      );
    }
    const createPool = mysqlMod.default?.createPool ?? mysqlMod.createPool;

    this.pool = createPool({
      host: this.config.host ?? 'localhost',
      port: this.config.port ?? 3306,
      user: this.config.user,
      password: this.config.password,
      database: this.config.database,
      ssl: this.config.ssl as any,
      connectionLimit: this.config.connectionLimit ?? 10,
    });
    this.rawClient = this.pool;

    // Test ping
    const conn = await this.pool!.getConnection();
    await conn.ping();
    conn.release();
    this.connected = true;
  }

  async disconnect(): Promise<void> {
    if (!this.connected || !this.pool) return;
    await this.pool.end();
    this.pool = null;
    this.rawClient = null;
    this.connected = false;
  }

  private assertConnected(): mysql.Pool {
    if (!this.connected || !this.pool) {
      throw new Error('MysqlAdapter is not connected. Call connect() first.');
    }
    return this.pool;
  }

  getRepository<T extends Identifiable, IdType = string | number>(collectionName: string): Repository<T, IdType> {
    const pool = this.assertConnected();
    return new MysqlRepository<T, IdType>(pool, collectionName);
  }

  getKeyValueStore<V = unknown>(namespace: string): KeyValueStore<V> {
    const pool = this.assertConnected();
    return new MysqlKeyValueStore<V>(pool, namespace);
  }

  getRawClient<Client = mysql.Pool>(): Client {
    this.assertConnected();
    return this.rawClient as unknown as Client;
  }
}
