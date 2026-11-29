import { BaseAdapter } from './BaseAdapter.js';
import { matchesFilter, sortItems } from '../filterUtils.js';
import type {
  Filter,
  FindOptions,
  Identifiable,
  KeyValueStore,
  Repository,
  SqliteConfig,
} from '../types.js';

type GenericDb = any;

export class SqliteRepository<T extends Identifiable, IdType = string | number> implements Repository<T, IdType> {
  constructor(
    private readonly db: GenericDb,
    public readonly tableName: string,
  ) {
    this.ensureTable();
  }

  private ensureTable(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS "${this.tableName}" (
        id TEXT PRIMARY KEY,
        data TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS "idx_${this.tableName}_updated" ON "${this.tableName}" (updated_at);
    `);
  }

  async findById(id: IdType): Promise<T | null> {
    const row = this.db
      .prepare(`SELECT data FROM "${this.tableName}" WHERE id = ?`)
      .get(String(id)) as { data: string } | undefined;

    if (!row) return null;
    return JSON.parse(row.data) as T;
  }

  async findOne(filter: Filter<T>): Promise<T | null> {
    const results = await this.find(filter, { limit: 1 });
    return results[0] ?? null;
  }

  async find(filter?: Filter<T>, options?: FindOptions<T>): Promise<T[]> {
    const rows = this.db
      .prepare(`SELECT data FROM "${this.tableName}"`)
      .all() as { data: string }[];

    let items = rows.map((r) => JSON.parse(r.data) as T);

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
    const id = String(data.id ?? crypto.randomUUID());
    const itemWithId = { ...data, id } as T;
    const now = Date.now();

    this.db
      .prepare(
        `INSERT INTO "${this.tableName}" (id, data, created_at, updated_at) VALUES (?, ?, ?, ?)`,
      )
      .run(id, JSON.stringify(itemWithId), now, now);

    return itemWithId;
  }

  async createMany(items: T[]): Promise<T[]> {
    const insert = this.db.prepare(
      `INSERT INTO "${this.tableName}" (id, data, created_at, updated_at) VALUES (?, ?, ?, ?)`,
    );
    const now = Date.now();
    const created: T[] = [];

    const tx = this.db.transaction((records: T[]) => {
      for (const item of records) {
        const id = String(item.id ?? crypto.randomUUID());
        const itemWithId = { ...item, id } as T;
        insert.run(id, JSON.stringify(itemWithId), now, now);
        created.push(itemWithId);
      }
    });

    tx(items);
    return created;
  }

  async update(filter: Filter<T>, updateData: Partial<T>): Promise<number> {
    const matches = await this.find(filter);
    if (matches.length === 0) return 0;

    const stmt = this.db.prepare(
      `UPDATE "${this.tableName}" SET data = ?, updated_at = ? WHERE id = ?`,
    );
    const now = Date.now();

    const tx = this.db.transaction((targets: T[]) => {
      for (const current of targets) {
        const updated = { ...current, ...updateData, id: current.id };
        stmt.run(JSON.stringify(updated), now, String(current.id));
      }
    });

    tx(matches);
    return matches.length;
  }

  async updateById(id: IdType, updateData: Partial<T>): Promise<T | null> {
    const existing = await this.findById(id);
    if (!existing) return null;

    const updated = { ...existing, ...updateData, id: existing.id } as T;
    const now = Date.now();

    this.db
      .prepare(
        `UPDATE "${this.tableName}" SET data = ?, updated_at = ? WHERE id = ?`,
      )
      .run(JSON.stringify(updated), now, String(id));

    return updated;
  }

  async upsert(id: IdType, data: Partial<T> & Record<string, any>): Promise<T> {
    const existing = await this.findById(id);
    const now = Date.now();
    const item = { ...(existing ?? {}), ...data, id: String(id) } as T;

    this.db
      .prepare(`
        INSERT INTO "${this.tableName}" (id, data, created_at, updated_at)
        VALUES (?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          data = excluded.data,
          updated_at = excluded.updated_at
      `)
      .run(String(id), JSON.stringify(item), now, now);

    return item;
  }

  async delete(filter: Filter<T>): Promise<number> {
    const matches = await this.find(filter);
    if (matches.length === 0) return 0;

    const stmt = this.db.prepare(`DELETE FROM "${this.tableName}" WHERE id = ?`);
    const tx = this.db.transaction((targets: T[]) => {
      for (const item of targets) {
        stmt.run(String(item.id));
      }
    });

    tx(matches);
    return matches.length;
  }

  async deleteById(id: IdType): Promise<boolean> {
    const res = this.db
      .prepare(`DELETE FROM "${this.tableName}" WHERE id = ?`)
      .run(String(id));
    return res.changes > 0;
  }

  async count(filter?: Filter<T>): Promise<number> {
    if (!filter || Object.keys(filter).length === 0) {
      const row = this.db
        .prepare(`SELECT COUNT(*) as count FROM "${this.tableName}"`)
        .get() as { count: number };
      return row.count;
    }

    const items = await this.find(filter);
    return items.length;
  }

  raw<RawClient>(): RawClient {
    return this.db as unknown as RawClient;
  }
}

export class SqliteKeyValueStore<V = unknown> implements KeyValueStore<V> {
  private tableName: string;

  constructor(
    private readonly db: GenericDb,
    public readonly namespace: string,
  ) {
    this.tableName = `kv_${namespace.replace(/[^a-zA-Z0-9_]/g, '_')}`;
    this.ensureTable();
  }

  private ensureTable(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS "${this.tableName}" (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL,
        expires_at INTEGER
      );
      CREATE INDEX IF NOT EXISTS "idx_${this.tableName}_exp" ON "${this.tableName}" (expires_at);
    `);
  }

  private cleanupExpired(): void {
    const now = Date.now();
    this.db
      .prepare(`DELETE FROM "${this.tableName}" WHERE expires_at IS NOT NULL AND expires_at <= ?`)
      .run(now);
  }

  async get(key: string): Promise<V | null> {
    this.cleanupExpired();
    const row = this.db
      .prepare(`SELECT value FROM "${this.tableName}" WHERE key = ?`)
      .get(key) as { value: string } | undefined;

    if (!row) return null;
    return JSON.parse(row.value) as V;
  }

  async getOrDefault(key: string, defaultValue: V): Promise<V> {
    const val = await this.get(key);
    return val !== null ? val : defaultValue;
  }

  async set(key: string, value: V, ttlSeconds?: number): Promise<void> {
    const expiresAt = ttlSeconds ? Date.now() + ttlSeconds * 1000 : null;
    this.db
      .prepare(`
        INSERT INTO "${this.tableName}" (key, value, expires_at)
        VALUES (?, ?, ?)
        ON CONFLICT(key) DO UPDATE SET
          value = excluded.value,
          expires_at = excluded.expires_at
      `)
      .run(key, JSON.stringify(value), expiresAt);
  }

  async delete(key: string): Promise<boolean> {
    const res = this.db
      .prepare(`DELETE FROM "${this.tableName}" WHERE key = ?`)
      .run(key);
    return res.changes > 0;
  }

  async has(key: string): Promise<boolean> {
    return (await this.get(key)) !== null;
  }

  async all(): Promise<Record<string, V>> {
    this.cleanupExpired();
    const rows = this.db
      .prepare(`SELECT key, value FROM "${this.tableName}"`)
      .all() as { key: string; value: string }[];

    const result: Record<string, V> = {};
    for (const row of rows) {
      result[row.key] = JSON.parse(row.value);
    }
    return result;
  }

  async clear(): Promise<void> {
    this.db.prepare(`DELETE FROM "${this.tableName}"`).run();
  }
}

export class SqliteAdapter extends BaseAdapter {
  readonly driver = 'sqlite';
  private db: GenericDb | null = null;
  private readonly config: SqliteConfig;

  constructor(config: SqliteConfig) {
    super();
    this.config = config;
  }

  async connect(): Promise<void> {
    if (this.connected && this.db) return;

    let DbConstructor: any;
    if (typeof (globalThis as any).Bun !== 'undefined') {
      try {
        const modName = 'bun:sqlite';
        const bunSqlite = await import(/* webpackIgnore: true */ modName);
        DbConstructor = bunSqlite.Database;
      } catch {
        // ignore
      }
    }

    if (!DbConstructor) {
      const betterSqlite = await import('better-sqlite3');
      DbConstructor = (betterSqlite as any).default || betterSqlite;
    }

    if (this.config.options && Object.keys(this.config.options).length > 0) {
      this.db = new DbConstructor(this.config.filename, this.config.options);
    } else {
      this.db = new DbConstructor(this.config.filename);
    }
    if (typeof this.db.pragma === 'function') {
      try {
        this.db.pragma('journal_mode = WAL');
      } catch {
        // WAL pragma might fail for in-memory or custom environments
      }
    }
    this.connected = true;
  }

  async disconnect(): Promise<void> {
    if (!this.connected || !this.db) return;
    if (typeof this.db.close === 'function') {
      this.db.close();
    }
    this.db = null;
    this.connected = false;
  }

  private assertConnected(): GenericDb {
    if (!this.connected || !this.db) {
      throw new Error('SqliteAdapter is not connected. Call connect() first.');
    }
    return this.db;
  }

  getRepository<T extends Identifiable, IdType = string | number>(collectionName: string): Repository<T, IdType> {
    const db = this.assertConnected();
    return new SqliteRepository<T, IdType>(db, collectionName);
  }

  getKeyValueStore<V = unknown>(namespace: string): KeyValueStore<V> {
    const db = this.assertConnected();
    return new SqliteKeyValueStore<V>(db, namespace);
  }

  getRawClient<Client = GenericDb>(): Client {
    return this.assertConnected() as unknown as Client;
  }
}
