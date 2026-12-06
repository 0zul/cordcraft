# 🔀 Multi-Database Allocation & Workload Routing

CordCraft supports connecting to **multiple databases simultaneously** and declaratively allocating which database handles which repositories (tables/collections) or Key-Value Store namespaces.

For example, you can use **PostgreSQL** for structured relational data (users, economy, guild configs), **MongoDB** for high-volume document logs and analytics, and **SQLite** for lightweight local/ephemeral state — all behind the exact same `ctx.getRepository()` and `ctx.getKeyValueStore()` APIs.

---

## ⚙️ Configuration

Pass a `MultiDatabaseConfig` object (with `connections`, optional `default`, and `routing`) directly to `BotClient`:

```typescript
import { BotClient, GatewayIntentBits } from 'cordcraft';

const client = new BotClient({
  intents: [GatewayIntentBits.Guilds],
  database: {
    // Primary/default connection for anything not explicitly routed
    default: 'main',

    // Declare as many named connections as you need
    connections: {
      main: {
        driver: 'postgres',
        connectionString: process.env.DATABASE_URL,
      },
      analytics: {
        driver: 'mongodb',
        uri: process.env.MONGO_URI!,
        dbName: 'bot_analytics',
      },
      localState: {
        driver: 'sqlite',
        filename: './data/ephemeral.sqlite',
      },
    },

    // Allocate which database handles which repositories and KV namespaces
    routing: {
      repositories: {
        // Exact repository names
        audit_logs: 'analytics',
        message_history: 'analytics',

        // Wildcard patterns (`*`) are also supported!
        'metrics_*': 'analytics',
        'logs:*': 'analytics',
      },
      keyValueStores: {
        guild_settings: 'main',
        'temp_*': 'localState',
      },
      // Optional defaults for unmatched repositories or KV stores
      defaultRepository: 'main',
      defaultKeyValueStore: 'localState',
    },
  },
});
```

> **Backwards Compatible**: Single-database configuration (`database: { driver: 'sqlite', filename: './bot.sqlite' }`) continues to work unchanged.

---

## 🚀 Usage in Commands & Services

### 1. Transparent Automatic Routing

Once configured, your command code stays completely clean — CordCraft automatically routes each repository or KV store to its allocated database:

```typescript
import { defineCommand } from 'cordcraft';

export const BanCommand = defineCommand({
  name: 'ban',
  description: 'Ban a user and record an audit log',
  run: async (ctx) => {
    // Automatically uses 'main' (PostgreSQL)
    const users = ctx.getRepository('users');
    await users.updateById(targetId, { banned: true });

    // Automatically uses 'analytics' (MongoDB) based on routing rules!
    const logs = ctx.getRepository('audit_logs');
    await logs.create({
      id: crypto.randomUUID(),
      action: 'BAN',
      targetId,
      moderatorId: ctx.user.id,
      timestamp: Date.now(),
    });

    // Automatically uses 'localState' (SQLite) because it matches 'temp_*'
    const temp = ctx.getKeyValueStore('temp_cooldowns');
    await temp.set(ctx.user.id, Date.now(), 60);
  },
});
```

### 2. Explicit Per-Call Connection Override

Need to bypass routing rules for a specific query? Pass the connection name as the second argument:

```typescript
// Explicitly read/write 'users' on the 'analytics' connection
const analyticsUsers = ctx.getRepository('users', 'analytics');
const mainKv = ctx.getKeyValueStore('flags', 'main');
```

### 3. Direct Connection Handle (`use`) & Native Raw Clients (`raw`)

Access any named connection directly via `client.database.use(name)`:

```typescript
import type { Pool } from 'pg';
import type { Db } from 'mongodb';

// Named connection handle
const mongo = client.database.use('analytics');
const eventsRepo = mongo.getRepository('custom_events');

// Native driver clients per connection
const pgPool = client.database.raw<Pool>('main');
const mongoDb = client.database.raw<Db>('analytics');
```

---

## 🎯 Routing Precedence Rules

When resolving which database connection handles a repository or KV namespace, CordCraft applies this order:

1. **Explicit connection override**: `getRepository('users', 'analytics')`
2. **Exact match** in `routing.repositories` or `routing.keyValueStores`
3. **Most specific wildcard pattern** (`*`) — e.g. `'metrics_guild_*'` takes precedence over `'metrics_*'`
4. **`routing.defaultRepository`** (or **`routing.defaultKeyValueStore`**)
5. **`default`** connection name (or `'default'` / `'main'` / first configured connection)

---

## 🛠️ Runtime Connection & Allocation API

You can register connections or adjust allocation rules dynamically at runtime:

```typescript
// Add a new connection dynamically
client.database.addConnection('archive', {
  driver: 'mongodb',
  uri: process.env.ARCHIVE_MONGO_URI!,
  dbName: 'archive',
});
await client.database.connect('archive');

// Allocate tables/collections or patterns
client.database.allocateRepository('archived_*', 'archive');
client.database.allocateKeyValueStore('snapshots_*', 'archive');

// Or batch-allocate
client.database.allocate({
  repositories: { transcripts: 'archive' },
  keyValueStores: { draft_tickets: 'localState' },
});

// Inspect routing and connections
console.log(client.database.listConnections());                 // ['main', 'analytics', 'localState', 'archive']
console.log(client.database.getDrivers());                      // { main: 'postgres', analytics: 'mongodb', ... }
console.log(client.database.resolveRepositoryConnection('audit_logs')); // 'analytics'
console.log(client.database.getConnectionsInfo());

// Remove a non-default connection cleanly
await client.database.removeConnection('archive');
```

---

## 🌍 Environment Variable Support

You can also configure multi-database connections and routing via `.env`:

```env
DB_DEFAULT_CONNECTION=main
DB_CONNECTIONS_JSON={"main":{"driver":"postgres","connectionString":"postgres://..."},"analytics":{"driver":"mongodb","uri":"mongodb://localhost:27017","dbName":"analytics"}}
DB_ROUTING_JSON={"repositories":{"audit_logs":"analytics","metrics_*":"analytics"}}
```

---

## 🩺 Health Check Integration

When multiple databases are configured, `client.health.check()` (and `GET /health`) automatically pings **every** configured connection and reports per-connection status and latency:

```json
{
  "checks": {
    "database": {
      "status": "connected",
      "driver": "postgres",
      "latencyMs": 4,
      "connections": {
        "main": { "status": "connected", "driver": "postgres", "latencyMs": 3 },
        "analytics": { "status": "connected", "driver": "mongodb", "latencyMs": 4 }
      }
    }
  }
}
```
