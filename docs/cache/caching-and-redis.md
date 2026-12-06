# ⚡ Optional Redis & In-Memory Caching Layer

CordCraft comes with a built-in caching layer (`CacheManager`, exposed as `client.cache`) supporting fast **in-memory TTL storage** and **Redis** caching with zero hard dependencies.

---

## 🌟 Highlights

- **Dual Drivers**: Switch between `'memory'` and `'redis'`, even at runtime.
- **Optional Redis**: `ioredis` is loaded dynamically. If it isn't installed or the Redis server is unreachable, CordCraft logs a warning on startup and falls back to the in-memory cache (set `fallbackToMemory: false` to fail fast instead).
- **Safe Key Prefixing**: Every key is stored under `keyPrefix` (default `'cordcraft:'`). `clear()` only deletes keys under that prefix, so sharing a Redis database with other apps is safe.
- **Non-blocking Scans**: Bulk operations (`clear()`, `KeyValueStore.all()`) use `SCAN` instead of `KEYS`, so they won't block a busy Redis server.
- **Cache-Aside Pattern (`wrap`)**: Fetch-and-cache expensive queries in one call.
- **Namespaced Key-Value Stores**: Partition caches per feature (`client.cache.getKeyValueStore('economy')`).
- **TTL Support**: Per-key TTLs or a global `defaultTTL`, in seconds.

---

## ⚙️ Configuration

### In-Memory Cache (Default)

```typescript
import { BotClient, GatewayIntentBits } from 'cordcraft';

const client = new BotClient({
  intents: [GatewayIntentBits.Guilds],
  cache: {
    driver: 'memory',
    defaultTTL: 300, // default TTL in seconds (optional; omit for no expiry)
  },
});
```

### Redis Cache

```bash
# Install ioredis only if you want Redis support
npm install ioredis
# or: bun add ioredis
```

```typescript
const client = new BotClient({
  intents: [GatewayIntentBits.Guilds],
  cache: {
    driver: 'redis',
    defaultTTL: 600, // 10 minutes
    fallbackToMemory: true, // default: use memory if Redis is unavailable
    redis: {
      host: '127.0.0.1',
      port: 6379,
      password: process.env.REDIS_PASSWORD,
      db: 0,
      keyPrefix: 'mybot:', // all keys are stored as "mybot:<key>"
    },
  },
});
```

Connection options:

| Option | Description |
| :--- | :--- |
| `url` | Full URL, e.g. `redis://user:pass@host:6379/0` (takes precedence over host/port) |
| `host`, `port`, `username`, `password`, `db`, `tls` | Standard connection settings |
| `keyPrefix` | Prefix applied to every key (default `'cordcraft:'`) |
| `client` | Reuse an existing ioredis instance. CordCraft won't close a client it didn't create. |

The cache connects automatically in `client.start()` and disconnects in `client.stop()`.

---

## 🚀 Basic Cache Operations

```typescript
// Set with TTL (in seconds)
await client.cache.set('user:level:123456789', { level: 42, xp: 9500 }, 300);

// Get typed value (null on miss)
const data = await client.cache.get<{ level: number; xp: number }>('user:level:123456789');

// Check key existence
const exists = await client.cache.has('user:level:123456789');

// Delete a key
await client.cache.delete('user:level:123456789');

// Remove every key owned by this cache (only keys under keyPrefix in Redis)
await client.cache.clear();

// Check whether Redis is configured but the memory fallback is active
if (client.cache.usingFallback) {
  client.logger.warn('Redis unavailable, using in-memory cache');
}
```

---

## 🛡️ Cache-Aside Pattern with `wrap()`

Signature: `wrap(key, ttlSeconds, fn)`. Returns the cached value if present; otherwise runs `fn`, caches the result for `ttlSeconds`, and returns it.

```typescript
import { defineCommand } from 'cordcraft';

export const leaderboardCommand = defineCommand({
  name: 'leaderboard',
  description: 'View the top 10 users',
  run: async (ctx) => {
    // Hits the database at most once every 60 seconds
    const topUsers = await ctx.client.cache.wrap('leaderboard:top10', 60, () =>
      ctx.client.database.getRepository('users').find({}, { sort: { xp: 'desc' }, limit: 10 }),
    );

    await ctx.replySuccess(
      '🏆 Leaderboard',
      topUsers.map((u, i) => `${i + 1}. <@${u.id}> — ${u.xp} XP`).join('\n'),
    );
  },
});
```

> [!NOTE]
> `null` is treated as a cache miss, so a `fn` that returns `null` will run on every call.

---

## 🏷️ Namespaced Key-Value Store

```typescript
const captchaStore = client.cache.getKeyValueStore<string>('captchas');

// Stored in Redis as "<keyPrefix>captchas:<userId>"
await captchaStore.set(userId, 'X98KD2', 120); // 2 minutes

const code = await captchaStore.get(userId);
const everything = await captchaStore.all(); // { [userId]: code, ... }
await captchaStore.clear(); // only clears the 'captchas' namespace
```

---

## 🔄 Dynamic Driver Switching

Switch drivers at runtime. The new store is connected immediately and the old one is disconnected. Cached data is **not** migrated. Existing `getKeyValueStore()` handles automatically follow the active driver.

```typescript
// Switch to Redis
await client.cache.setDriver('redis', {
  redis: { host: 'redis.internal', port: 6379 },
});

// Switch back to in-memory
await client.cache.setDriver('memory');
```
