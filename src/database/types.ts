export type DatabaseDriver = 'sqlite' | 'postgres' | 'mysql' | 'mongodb';

export interface SqliteConfig {
  driver: 'sqlite';
  /** Path to sqlite file or ':memory:' for in-memory */
  filename: string;
  options?: Record<string, unknown>;
}

export interface PostgresConfig {
  driver: 'postgres';
  connectionString?: string;
  host?: string;
  port?: number;
  user?: string;
  password?: string;
  database?: string;
  ssl?: boolean | Record<string, unknown>;
  maxConnections?: number;
}

export interface MysqlConfig {
  driver: 'mysql';
  host?: string;
  port?: number;
  user?: string;
  password?: string;
  database?: string;
  ssl?: Record<string, unknown>;
  connectionLimit?: number;
}

export interface MongoConfig {
  driver: 'mongodb';
  uri: string;
  dbName?: string;
  options?: Record<string, unknown>;
}

export type DatabaseConfig = SqliteConfig | PostgresConfig | MysqlConfig | MongoConfig;

/**
 * Routing rules that allocate repositories (tables/collections) and
 * key-value store namespaces to specific named database connections.
 *
 * Keys may be exact names (e.g. `'audit_logs'`) or wildcard patterns using `*`
 * (e.g. `'analytics_*'`, `'logs:*'`, `'*_archive'`). Exact matches take precedence
 * over wildcards, and more specific wildcards take precedence over broader ones.
 */
export interface DatabaseRoutingConfig {
  /** Map repository/table/collection names (or `*` patterns) to a named connection */
  repositories?: Record<string, string>;
  /** Map KeyValueStore namespaces (or `*` patterns) to a named connection */
  keyValueStores?: Record<string, string>;
  /** Default connection name for repositories not matched by any rule (falls back to `default`) */
  defaultRepository?: string;
  /** Default connection name for key-value stores not matched by any rule (falls back to `default`) */
  defaultKeyValueStore?: string;
}

/**
 * Multi-database configuration supporting multiple named connections
 * (e.g. PostgreSQL as main DB + MongoDB for analytics/logs + SQLite for local state)
 * with declarative workload routing.
 */
export interface MultiDatabaseConfig {
  /** Map of connection names (e.g. 'main', 'analytics', 'logs') to their driver configurations */
  connections: Record<string, DatabaseConfig>;
  /** Name of the default/primary connection. Defaults to 'default', 'main', or the first declared connection. */
  default?: string;
  /** Declarative allocation rules mapping repositories and key-value stores to named connections */
  routing?: DatabaseRoutingConfig;
}

/**
 * Unified database setup configuration: accepts either a single DatabaseConfig
 * or a MultiDatabaseConfig with named connections and workload routing.
 */
export type DatabaseSetupConfig = DatabaseConfig | MultiDatabaseConfig;

export interface DatabaseConnectionInfo {
  name: string;
  driver: DatabaseDriver;
  connected: boolean;
  isDefault: boolean;
}

export function isMultiDatabaseConfig(config: unknown): config is MultiDatabaseConfig {
  return (
    typeof config === 'object' &&
    config !== null &&
    'connections' in config &&
    typeof (config as MultiDatabaseConfig).connections === 'object' &&
    (config as MultiDatabaseConfig).connections !== null
  );
}

export type QueryOperator<T> = {
  $eq?: T;
  $ne?: T;
  $gt?: T;
  $gte?: T;
  $lt?: T;
  $lte?: T;
  $in?: T[];
  $nin?: T[];
  $like?: string;
};

export type FilterValue<T> = T | QueryOperator<T>;

export type Filter<T> = {
  [K in keyof T]?: FilterValue<T[K]>;
};

export type SortOrder = 'asc' | 'desc' | 'ASC' | 'DESC';

export interface FindOptions<T> {
  limit?: number;
  skip?: number;
  sort?: Partial<Record<keyof T, SortOrder>>;
}

export interface Identifiable {
  id?: string | number;
  [key: string]: unknown;
}

export interface Repository<T extends Record<string, any>, IdType = string | number> {
  readonly tableName: string;
  findById(id: IdType): Promise<T | null>;
  findOne(filter: Filter<T>): Promise<T | null>;
  find(filter?: Filter<T>, options?: FindOptions<T>): Promise<T[]>;
  create(data: T): Promise<T>;
  createMany(items: T[]): Promise<T[]>;
  update(filter: Filter<T>, data: Partial<T>): Promise<number>;
  updateById(id: IdType, data: Partial<T>): Promise<T | null>;
  upsert(id: IdType, data: Partial<T> & Record<string, any>): Promise<T>;
  delete(filter: Filter<T>): Promise<number>;
  deleteById(id: IdType): Promise<boolean>;
  count(filter?: Filter<T>): Promise<number>;
  raw<RawClient>(): RawClient;
}

export interface KeyValueStore<V = unknown> {
  readonly namespace: string;
  get(key: string): Promise<V | null>;
  getOrDefault(key: string, defaultValue: V): Promise<V>;
  set(key: string, value: V, ttlSeconds?: number): Promise<void>;
  delete(key: string): Promise<boolean>;
  has(key: string): Promise<boolean>;
  all(): Promise<Record<string, V>>;
  clear(): Promise<void>;
}
