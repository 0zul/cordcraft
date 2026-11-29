import { SqliteAdapter } from './adapters/SqliteAdapter.js';
import { PostgresAdapter } from './adapters/PostgresAdapter.js';
import { MysqlAdapter } from './adapters/MysqlAdapter.js';
import { MongoAdapter } from './adapters/MongoAdapter.js';
import type { DatabaseAdapter } from './adapters/BaseAdapter.js';
import type {
  DatabaseConfig,
  Identifiable,
  KeyValueStore,
  Repository,
} from './types.js';

export class DatabaseManager {
  private adapter: DatabaseAdapter;
  private repositories = new Map<string, Repository<any, any>>();
  private kvStores = new Map<string, KeyValueStore<any>>();

  constructor(public readonly config: DatabaseConfig) {
    switch (config.driver) {
      case 'sqlite':
        this.adapter = new SqliteAdapter(config);
        break;
      case 'postgres':
        this.adapter = new PostgresAdapter(config);
        break;
      case 'mysql':
        this.adapter = new MysqlAdapter(config);
        break;
      case 'mongodb':
        this.adapter = new MongoAdapter(config);
        break;
      default:
        throw new Error(
          `Unsupported database driver: ${(config as any)?.driver}. Supported drivers: 'sqlite', 'postgres', 'mysql', 'mongodb'`,
        );
    }
  }

  get driver(): string {
    return this.adapter.driver;
  }

  async connect(): Promise<void> {
    await this.adapter.connect();
  }

  async disconnect(): Promise<void> {
    await this.adapter.disconnect();
    this.repositories.clear();
    this.kvStores.clear();
  }

  isConnected(): boolean {
    return this.adapter.isConnected();
  }

  /**
   * Get or create a typed Repository for a table or collection.
   * Provides simple CRUD methods: findById, findOne, find, create, update, delete, upsert, count, and raw.
   *
   * @example
   * ```ts
   * interface User { id: string; coins: number; xp: number; }
   * const users = db.getRepository<User>('users');
   * await users.upsert('123', { id: '123', coins: 100, xp: 50 });
   * const user = await users.findById('123');
   * ```
   */
  getRepository<T extends Identifiable, IdType = string | number>(
    collectionOrTableName: string,
  ): Repository<T, IdType> {
    let repo = this.repositories.get(collectionOrTableName);
    if (!repo) {
      repo = this.adapter.getRepository<T, IdType>(collectionOrTableName);
      this.repositories.set(collectionOrTableName, repo);
    }
    return repo as Repository<T, IdType>;
  }

  /**
   * Get or create a Key-Value Store for persistent key-value configuration or cache.
   *
   * @example
   * ```ts
   * interface GuildSettings { prefix: string; welcomeChannelId: string; }
   * const settings = db.getKeyValueStore<GuildSettings>('guild_settings');
   * await settings.set('123456789', { prefix: '!', welcomeChannelId: '987' });
   * const config = await settings.get('123456789');
   * ```
   */
  getKeyValueStore<V = unknown>(namespace: string): KeyValueStore<V> {
    let kv = this.kvStores.get(namespace);
    if (!kv) {
      kv = this.adapter.getKeyValueStore<V>(namespace);
      this.kvStores.set(namespace, kv);
    }
    return kv as KeyValueStore<V>;
  }

  /**
   * Access the underlying native database client/pool for advanced queries.
   * - SQLite: `better-sqlite3.Database`
   * - Postgres: `pg.Pool`
   * - MySQL: `mysql2/promise.Pool`
   * - MongoDB: `mongodb.Db`
   */
  raw<Client = unknown>(): Client {
    return this.adapter.getRawClient<Client>();
  }
}
