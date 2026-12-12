# 📦 Lightweight Database Migrations (`client.database.migrate`)

Run ordered, versioned `up()` / `down()` migrations across any CordCraft database driver (SQLite, PostgreSQL, MySQL, MongoDB) — including Multi-DB connections. Applied migrations are tracked automatically in `_cordcraft_migrations`.

```typescript
import type { Migration } from 'cordcraft';

const migrations: Migration[] = [
  {
    id: '001_seed_economy_defaults',
    description: 'Initialize default economy config',
    connection: 'main', // optional; defaults to primary connection
    up: async (conn) => {
      await conn.getKeyValueStore('economy').set('currency', 'Luma Coins');
    },
    down: async (conn) => {
      await conn.getKeyValueStore('economy').delete('currency');
    },
  },
];

// Run pending migrations on startup (already-applied migrations are skipped)
const { applied, skipped } = await client.database.migrate(migrations);

// Roll back the last N applied migrations
await client.database.rollbackMigrations(migrations, 1);

// Inspect applied migrations
const history = await client.database.getAppliedMigrations('main');
```
