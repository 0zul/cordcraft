import { SqliteAdapter } from './adapters/SqliteAdapter.js';
import {
  getAppliedMigrations,
  rollbackMigrations,
  runMigrations,
  type AppliedMigrationRecord,
  type Migration,
  type MigrationResult,
  type RollbackResult,
} from './MigrationRunner.js';
import { PostgresAdapter } from './adapters/PostgresAdapter.js';
import { MysqlAdapter } from './adapters/MysqlAdapter.js';
import { MongoAdapter } from './adapters/MongoAdapter.js';
import type { DatabaseAdapter } from './adapters/BaseAdapter.js';
import {
  isMultiDatabaseConfig,
  type DatabaseConfig,
  type DatabaseConnectionInfo,
  type DatabaseDriver,
  type DatabaseRoutingConfig,
  type DatabaseSetupConfig,
  type Identifiable,
  type KeyValueStore,
  type Repository,
} from './types.js';

function createAdapter(config: DatabaseConfig): DatabaseAdapter {
  switch (config.driver) {
    case 'sqlite':
      return new SqliteAdapter(config);
    case 'postgres':
      return new PostgresAdapter(config);
    case 'mysql':
      return new MysqlAdapter(config);
    case 'mongodb':
      return new MongoAdapter(config);
    default:
      throw new Error(
        `Unsupported database driver: ${(config as any)?.driver}. Supported drivers: 'sqlite', 'postgres', 'mysql', 'mongodb'`,
      );
  }
}

function wildcardToRegExp(pattern: string): RegExp {
  const escaped = pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*');
  return new RegExp(`^${escaped}$`);
}

function resolveRoute(
  target: string,
  routes: Map<string, string>,
  fallbackConnection: string,
): string {
  // 1. Exact match always wins
  const exact = routes.get(target);
  if (exact) return exact;

  // 2. Wildcard pattern match (most specific pattern — longest non-wildcard literal length — wins)
  let bestMatch: string | undefined;
  let bestSpecificity = -1;

  for (const [pattern, connectionName] of routes.entries()) {
    if (!pattern.includes('*')) continue;
    if (wildcardToRegExp(pattern).test(target)) {
      const specificity = pattern.replace(/\*/g, '').length;
      if (specificity > bestSpecificity) {
        bestSpecificity = specificity;
        bestMatch = connectionName;
      }
    }
  }

  return bestMatch ?? fallbackConnection;
}

/**
 * Represents a single named database connection (e.g. 'main', 'analytics', 'logs')
 * wrapping an underlying DatabaseAdapter with cached repositories and key-value stores.
 */
export class DatabaseConnection {
  private adapter: DatabaseAdapter;
  private repositories = new Map<string, Repository<any, any>>();
  private kvStores = new Map<string, KeyValueStore<any>>();

  constructor(
    public readonly name: string,
    public readonly config: DatabaseConfig,
  ) {
    this.adapter = createAdapter(config);
  }

  get driver(): DatabaseDriver {
    return this.adapter.driver as DatabaseDriver;
  }

  async connect(): Promise<void> {
    if (!this.adapter.isConnected()) {
      await this.adapter.connect();
    }
  }

  async disconnect(): Promise<void> {
    if (this.adapter.isConnected()) {
      await this.adapter.disconnect();
    }
    this.repositories.clear();
    this.kvStores.clear();
  }

  isConnected(): boolean {
    return this.adapter.isConnected();
  }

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

  getKeyValueStore<V = unknown>(namespace: string): KeyValueStore<V> {
    let kv = this.kvStores.get(namespace);
    if (!kv) {
      kv = this.adapter.getKeyValueStore<V>(namespace);
      this.kvStores.set(namespace, kv);
    }
    return kv as KeyValueStore<V>;
  }

  raw<Client = unknown>(): Client {
    return this.adapter.getRawClient<Client>();
  }
}

/**
 * Manages one or more named database connections with declarative and programmatic
 * workload allocation (routing repositories and key-value stores to specific databases).
 *
 * Fully backwards-compatible with single-database configs, while supporting multi-database
 * setups such as PostgreSQL as the primary database and MongoDB for analytics/logs.
 */
export class DatabaseManager {
  private connectionMap = new Map<string, DatabaseConnection>();
  private _defaultConnectionName: string;
  private repositoryRoutes = new Map<string, string>();
  private keyValueRoutes = new Map<string, string>();
  private defaultRepositoryConnection?: string;
  private defaultKeyValueConnection?: string;

  constructor(public readonly config: DatabaseSetupConfig) {
    if (isMultiDatabaseConfig(config)) {
      const entries = Object.entries(config.connections);
      if (entries.length === 0) {
        throw new Error(
          'MultiDatabaseConfig requires at least one connection in `connections`.',
        );
      }

      for (const [name, dbConfig] of entries) {
        this.connectionMap.set(name, new DatabaseConnection(name, dbConfig));
      }

      if (config.default) {
        this.assertConnectionExists(config.default);
        this._defaultConnectionName = config.default;
      } else if (this.connectionMap.has('default')) {
        this._defaultConnectionName = 'default';
      } else if (this.connectionMap.has('main')) {
        this._defaultConnectionName = 'main';
      } else {
        this._defaultConnectionName = entries[0]![0];
      }

      if (config.routing) {
        this.allocate(config.routing);
      }
    } else {
      this._defaultConnectionName = 'default';
      this.connectionMap.set('default', new DatabaseConnection('default', config));
    }
  }

  private assertConnectionExists(name: string): void {
    if (!this.connectionMap.has(name)) {
      const available = Array.from(this.connectionMap.keys()).join(', ');
      throw new Error(
        `Database connection "${name}" is not configured. Available connections: [${available}]`,
      );
    }
  }

  /**
   * Driver name of the default database connection.
   */
  get driver(): DatabaseDriver {
    return this.getConnection().driver;
  }

  /**
   * Name of the default/primary database connection.
   */
  get defaultConnectionName(): string {
    return this._defaultConnectionName;
  }

  /**
   * Whether multiple database connections are configured.
   */
  get isMultiDatabase(): boolean {
    return this.connectionMap.size > 1;
  }

  /**
   * List all configured connection names.
   */
  listConnections(): string[] {
    return Array.from(this.connectionMap.keys());
  }

  /**
   * Check whether a named connection exists.
   */
  hasConnection(name: string): boolean {
    return this.connectionMap.has(name);
  }

  /**
   * Map of connection name -> database driver.
   */
  getDrivers(): Record<string, DatabaseDriver> {
    const drivers: Record<string, DatabaseDriver> = {};
    for (const [name, conn] of this.connectionMap.entries()) {
      drivers[name] = conn.driver;
    }
    return drivers;
  }

  /**
   * Detailed status information for all configured connections.
   */
  getConnectionsInfo(): DatabaseConnectionInfo[] {
    return Array.from(this.connectionMap.values()).map((conn) => ({
      name: conn.name,
      driver: conn.driver,
      connected: conn.isConnected(),
      isDefault: conn.name === this._defaultConnectionName,
    }));
  }

  /**
   * Access a specific named database connection directly.
   *
   * @example
   * ```ts
   * const analytics = client.database.use('analytics');
   * const logs = analytics.getRepository<AuditLog>('audit_logs');
   * ```
   */
  use(connectionName: string): DatabaseConnection {
    this.assertConnectionExists(connectionName);
    return this.connectionMap.get(connectionName)!;
  }

  /**
   * Get a named database connection, or the default connection if omitted.
   */
  getConnection(connectionName?: string): DatabaseConnection {
    const name = connectionName ?? this._defaultConnectionName;
    return this.use(name);
  }

  /**
   * Dynamically register a new named database connection at runtime.
   * Remember to call `await client.database.connect(name)` if the bot is already started.
   */
  addConnection(
    name: string,
    config: DatabaseConfig,
    options?: { setAsDefault?: boolean },
  ): DatabaseConnection {
    if (this.connectionMap.has(name)) {
      throw new Error(
        `Database connection "${name}" already exists. Remove it first before re-adding.`,
      );
    }
    const conn = new DatabaseConnection(name, config);
    this.connectionMap.set(name, conn);
    if (options?.setAsDefault) {
      this._defaultConnectionName = name;
    }
    return conn;
  }

  /**
   * Change which named connection acts as the default/primary database.
   */
  setDefaultConnection(name: string): this {
    this.assertConnectionExists(name);
    this._defaultConnectionName = name;
    return this;
  }

  /**
   * Disconnect and remove a non-default named database connection.
   * Also cleans up routing rules referencing the removed connection.
   */
  async removeConnection(name: string): Promise<boolean> {
    if (!this.connectionMap.has(name)) return false;
    if (name === this._defaultConnectionName) {
      throw new Error(
        `Cannot remove the default database connection "${name}". Call setDefaultConnection() first.`,
      );
    }

    const conn = this.connectionMap.get(name)!;
    await conn.disconnect();
    this.connectionMap.delete(name);

    for (const [pattern, target] of this.repositoryRoutes.entries()) {
      if (target === name) this.repositoryRoutes.delete(pattern);
    }
    for (const [pattern, target] of this.keyValueRoutes.entries()) {
      if (target === name) this.keyValueRoutes.delete(pattern);
    }
    if (this.defaultRepositoryConnection === name) {
      this.defaultRepositoryConnection = undefined;
    }
    if (this.defaultKeyValueConnection === name) {
      this.defaultKeyValueConnection = undefined;
    }

    return true;
  }

  /**
   * Allocate a repository (table/collection name or `*` wildcard pattern) to a named connection.
   *
   * @example
   * ```ts
   * client.database.allocateRepository('audit_logs', 'mongo');
   * client.database.allocateRepository('analytics_*', 'mongo');
   * ```
   */
  allocateRepository(tableOrPattern: string, connectionName: string): this {
    this.assertConnectionExists(connectionName);
    this.repositoryRoutes.set(tableOrPattern, connectionName);
    return this;
  }

  /**
   * Remove a repository routing rule.
   */
  unallocateRepository(tableOrPattern: string): boolean {
    return this.repositoryRoutes.delete(tableOrPattern);
  }

  /**
   * Allocate a KeyValueStore namespace (or `*` wildcard pattern) to a named connection.
   *
   * @example
   * ```ts
   * client.database.allocateKeyValueStore('temp_sessions', 'sqliteCache');
   * client.database.allocateKeyValueStore('metrics:*', 'mongo');
   * ```
   */
  allocateKeyValueStore(namespaceOrPattern: string, connectionName: string): this {
    this.assertConnectionExists(connectionName);
    this.keyValueRoutes.set(namespaceOrPattern, connectionName);
    return this;
  }

  /**
   * Remove a KeyValueStore routing rule.
   */
  unallocateKeyValueStore(namespaceOrPattern: string): boolean {
    return this.keyValueRoutes.delete(namespaceOrPattern);
  }

  /**
   * Apply a batch of repository and key-value store allocation rules.
   */
  allocate(routing: DatabaseRoutingConfig): this {
    if (routing.defaultRepository !== undefined) {
      this.assertConnectionExists(routing.defaultRepository);
      this.defaultRepositoryConnection = routing.defaultRepository;
    }

    if (routing.defaultKeyValueStore !== undefined) {
      this.assertConnectionExists(routing.defaultKeyValueStore);
      this.defaultKeyValueConnection = routing.defaultKeyValueStore;
    }

    if (routing.repositories) {
      for (const [pattern, connName] of Object.entries(routing.repositories)) {
        this.allocateRepository(pattern, connName);
      }
    }

    if (routing.keyValueStores) {
      for (const [pattern, connName] of Object.entries(routing.keyValueStores)) {
        this.allocateKeyValueStore(pattern, connName);
      }
    }

    return this;
  }

  /**
   * Inspect the current active routing allocation rules.
   */
  getRouting(): {
    repositories: Record<string, string>;
    keyValueStores: Record<string, string>;
    defaultRepository?: string;
    defaultKeyValueStore?: string;
  } {
    return {
      repositories: Object.fromEntries(this.repositoryRoutes.entries()),
      keyValueStores: Object.fromEntries(this.keyValueRoutes.entries()),
      defaultRepository: this.defaultRepositoryConnection,
      defaultKeyValueStore: this.defaultKeyValueConnection,
    };
  }

  /**
   * Determine which named connection a repository will route to.
   */
  resolveRepositoryConnection(
    collectionOrTableName: string,
    explicitConnection?: string,
  ): string {
    if (explicitConnection) {
      this.assertConnectionExists(explicitConnection);
      return explicitConnection;
    }
    const fallback = this.defaultRepositoryConnection ?? this._defaultConnectionName;
    return resolveRoute(collectionOrTableName, this.repositoryRoutes, fallback);
  }

  /**
   * Determine which named connection a KeyValueStore namespace will route to.
   */
  resolveKeyValueStoreConnection(
    namespace: string,
    explicitConnection?: string,
  ): string {
    if (explicitConnection) {
      this.assertConnectionExists(explicitConnection);
      return explicitConnection;
    }
    const fallback = this.defaultKeyValueConnection ?? this._defaultConnectionName;
    return resolveRoute(namespace, this.keyValueRoutes, fallback);
  }

  /**
   * Connect all configured database connections (or a single named connection if specified).
   */
  async connect(connectionName?: string): Promise<void> {
    if (connectionName) {
      await this.use(connectionName).connect();
      return;
    }
    await Promise.all(
      Array.from(this.connectionMap.values()).map((conn) => conn.connect()),
    );
  }

  /**
   * Disconnect all configured database connections (or a single named connection if specified).
   */
  async disconnect(connectionName?: string): Promise<void> {
    if (connectionName) {
      await this.use(connectionName).disconnect();
      return;
    }
    await Promise.all(
      Array.from(this.connectionMap.values()).map((conn) => conn.disconnect()),
    );
  }

  /**
   * Check whether a specific connection (or all connections when omitted) is connected.
   */
  isConnected(connectionName?: string): boolean {
    if (connectionName) {
      return this.use(connectionName).isConnected();
    }
    if (this.connectionMap.size === 0) return false;
    for (const conn of this.connectionMap.values()) {
      if (!conn.isConnected()) return false;
    }
    return true;
  }

  /**
   * Get or create a typed Repository for a table or collection.
   * Automatically routes to the allocated database connection based on routing rules,
   * or to an explicit `connectionName` if provided.
   *
   * @example
   * ```ts
   * // Uses routing rules (e.g. 'audit_logs' -> MongoDB, 'users' -> PostgreSQL)
   * const logs = db.getRepository<AuditLog>('audit_logs');
   *
   * // Or explicitly target a specific named connection
   * const archive = db.getRepository<User>('users', 'analytics');
   * ```
   */
  getRepository<T extends Identifiable, IdType = string | number>(
    collectionOrTableName: string,
    connectionName?: string,
  ): Repository<T, IdType> {
    const resolved = this.resolveRepositoryConnection(collectionOrTableName, connectionName);
    return this.use(resolved).getRepository<T, IdType>(collectionOrTableName);
  }

  /**
   * Get or create a Key-Value Store for persistent key-value configuration or cache.
   * Automatically routes to the allocated database connection based on routing rules,
   * or to an explicit `connectionName` if provided.
   *
   * @example
   * ```ts
   * const settings = db.getKeyValueStore<GuildSettings>('guild_settings');
   * const sessions = db.getKeyValueStore<Session>('sessions', 'localCache');
   * ```
   */
  getKeyValueStore<V = unknown>(
    namespace: string,
    connectionName?: string,
  ): KeyValueStore<V> {
    const resolved = this.resolveKeyValueStoreConnection(namespace, connectionName);
    return this.use(resolved).getKeyValueStore<V>(namespace);
  }

  /**
   * Access the underlying native database client/pool for advanced queries.
   * Pass an optional `connectionName` to get the raw client for a specific named connection.
   * - SQLite: `better-sqlite3.Database` or `bun:sqlite` `Database`
   * - Postgres: `pg.Pool`
   * - MySQL: `mysql2/promise.Pool`
   * - MongoDB: `mongodb.Db`
   */
  raw<Client = unknown>(connectionName?: string): Client {
    return this.getConnection(connectionName).raw<Client>();
  }

  /**
   * Run pending versioned database migrations sequentially (supports Multi-DB connections).
   */
  async migrate(migrations: Migration[]): Promise<MigrationResult> {
    return runMigrations(this, migrations);
  }

  /**
   * Roll back the last N applied migrations using their `down()` handlers.
   */
  async rollbackMigrations(migrations: Migration[], steps = 1): Promise<RollbackResult> {
    return rollbackMigrations(this, migrations, steps);
  }

  /**
   * List applied migrations recorded on a given connection (defaults to default connection).
   */
  async getAppliedMigrations(connectionName?: string): Promise<AppliedMigrationRecord[]> {
    return getAppliedMigrations(this, connectionName);
  }
}
