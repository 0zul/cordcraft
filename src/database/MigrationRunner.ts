import type { DatabaseConnection, DatabaseManager } from './DatabaseManager.js';

export const MIGRATIONS_TABLE = '_cordcraft_migrations';

export interface Migration {
  /** Unique, ordered migration ID (e.g. '001_initial_defaults') */
  id: string;
  /** Optional human-readable description */
  description?: string;
  /** Optional target connection name for Multi-DB setups (defaults to default connection) */
  connection?: string;
  /** Forward migration logic */
  up: (connection: DatabaseConnection, db: DatabaseManager) => Promise<void> | void;
  /** Optional rollback logic */
  down?: (connection: DatabaseConnection, db: DatabaseManager) => Promise<void> | void;
}

export interface AppliedMigrationRecord {
  id: string;
  description?: string;
  connection: string;
  appliedAt: number;
  [key: string]: unknown;
}

export interface MigrationResult {
  applied: string[];
  skipped: string[];
}

export interface RollbackResult {
  rolledBack: string[];
}

export async function getAppliedMigrations(
  db: DatabaseManager,
  connectionName?: string,
): Promise<AppliedMigrationRecord[]> {
  const conn = db.getConnection(connectionName);
  const repo = conn.getRepository<AppliedMigrationRecord>(MIGRATIONS_TABLE);
  return repo.find({}, { sort: { appliedAt: 'asc' } });
}

export async function runMigrations(
  db: DatabaseManager,
  migrations: Migration[],
): Promise<MigrationResult> {
  const applied: string[] = [];
  const skipped: string[] = [];

  for (const migration of migrations) {
    const conn = db.getConnection(migration.connection);
    const repo = conn.getRepository<AppliedMigrationRecord>(MIGRATIONS_TABLE);

    const existing = await repo.findById(migration.id);
    if (existing) {
      skipped.push(migration.id);
      continue;
    }

    await migration.up(conn, db);
    await repo.create({
      id: migration.id,
      description: migration.description,
      connection: conn.name,
      appliedAt: Date.now(),
    });
    applied.push(migration.id);
  }

  return { applied, skipped };
}

export async function rollbackMigrations(
  db: DatabaseManager,
  migrations: Migration[],
  steps = 1,
): Promise<RollbackResult> {
  const rolledBack: string[] = [];
  const remaining = Math.max(0, steps);
  if (remaining === 0) return { rolledBack };

  // Walk migrations in reverse order
  for (let i = migrations.length - 1; i >= 0 && rolledBack.length < remaining; i--) {
    const migration = migrations[i]!;
    const conn = db.getConnection(migration.connection);
    const repo = conn.getRepository<AppliedMigrationRecord>(MIGRATIONS_TABLE);

    const existing = await repo.findById(migration.id);
    if (!existing) continue;

    if (!migration.down) {
      throw new Error(
        `Migration "${migration.id}" does not define a down() rollback function.`,
      );
    }

    await migration.down(conn, db);
    await repo.deleteById(migration.id);
    rolledBack.push(migration.id);
  }

  return { rolledBack };
}
