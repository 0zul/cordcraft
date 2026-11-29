# ⚡ Optional Redis & In-Memory Caching Layer

CordCraft comes with a built-in high-performance caching layer (`CacheManager`) supporting both ultra-fast **in-memory TTL storage** and enterprise-ready **Redis** caching with zero hard dependencies.

---

## 🌟 Highlights

- **Dual Drivers**: Switch effortlessly between `'memory'` and `'redis'`.
- **Zero-Dependency Redis**: Uses dynamic optional loading for `ioredis`. If `ioredis` is not installed or the Redis server is unreachable, CordCraft gracefully logs a warning and falls back to the in-memory cache with zero downtime.
- **Cache-Aside Pattern (`wrap`)**: Automatically fetches and stores expensive database queries or API results with a single call.
- **Namespaced Key-Value Stores**: Partition caches per feature, guild, or user (`client.cache.getKeyValueStore('economy')`).
- **TTL Support**: Built-in time-to-live expiration for transient sessions, verification codes, or query caches.

---

## ⚙️ Configuration

Configure caching when initializing `BotClient`:

### In-Memory Cache (Default)

```typescript
import { BotClient, GatewayIntentBits } from 'cordcraft';

const client = new BotClient({
  intents: [GatewayIntentBits.Guilds],
  cache: {
    driver: 'memory',
    defaultTtl: 300, // 5 minutes default TTL in seconds (optional)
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
import { BotClient, GatewayIntentBits } from 'cordcraft';

const client = new BotClient({
  intents: [GatewayIntentBits.Guilds],
  cache: {
    driver: 'redis',
    redis: {
      host: '127.0.0.1',
      port: 6379,
      password: process.env.REDIS_PASSWORD,
      keyPrefix: 'cordcraft:cache:',
    },
    defaultTtl: 600, // 10 minutes
  },
});
```

---

## 🚀 Basic Cache Operations

The unified `client.cache` facade provides standard async operations:

```typescript
// Set with TTL (in seconds)
await client.cache.set('user:level:123456789', { level: 42, xp: 9500 }, 300);

// Get typed value
const data = await client.cache.get<{ level: number; xp: number }>('user:level:123456789');
if (data) {
  console.log(`User Level: ${data.level}`);
}

// Check key existence
const exists = await client.cache.has('user:level:123456789');

// Delete a key
await client.cache.delete('user:level:123456789');

// Clear entire cache
await client.cache.clear();
```

---

## 🛡️ Cache-Aside Pattern with `wrap()`

Avoid boilerplate "check-then-fetch-then-store" logic. `wrap()` fetches from cache if present; otherwise, it executes the fallback function, caches the result, and returns it:

```typescript
import { defineCommand } from 'cordcraft';

export const leaderboardCommand = defineCommand({
  name: 'leaderboard',
  description: 'View the top 10 users',
  run: async (ctx) => {
    // Fetches top 10 from DB only once every 60 seconds!
    const topUsers = await ctx.client.cache.wrap(
      'leaderboard:top10',
      async () => {
        return await ctx.client.database
          .getRepository('users')
          .find({}, { sort: { xp: 'desc' }, limit: 10 });
      },
      60 // 60 seconds TTL
    );

    await ctx.replySuccess(
      '🏆 Leaderboard',
      topUsers.map((u, i) => `${i + 1}. <@${u.id}> — ${u.xp} XP`).join('\n')
    );
  },
});
```

---

## 🏷️ Namespaced Key-Value Store

You can isolate cache keys using `getKeyValueStore(namespace)`:

```typescript
// Create an isolated store for temporary captcha codes
const captchaStore = client.cache.getKeyValueStore<string>('captchas');

// Stores key as "captchas:userId" under the hood
await captchaStore.set(userId, 'X98KD2', 120); // 2 minutes

// Retrieve
const code = await captchaStore.get(userId);
```

---

## 🔄 Dynamic Driver Switching

You can switch the cache driver programmatically at runtime:

```typescript
// Switch to Redis
await client.cache.setDriver('redis', {
  driver: 'redis',
  redis: { host: 'redis.internal', port: 6379 },
});

// Or switch back to in-memory
await client.cache.setDriver('memory');
```
