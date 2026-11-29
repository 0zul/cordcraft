# 🔀 Sharding & Cross-Process IPC

As your Discord bot expands beyond 2,500 servers, Discord requires running multiple shards across separate Node processes or cluster workers. CordCraft provides a robust cross-process IPC layer (`ShardIPC` / `ShardingCoordinator`) to coordinate events, broadcast state, and evaluate queries across all shards.

---

## 🌟 Highlights

- **Typed Cross-Shard Broadcasts**: Broadcast events from any shard to every other shard with a single line.
- **Cross-Shard Evaluator (`broadcastEval`)**: Execute functions or scripts on all shards and aggregate the results.
- **Point-to-Point Messaging (`sendTo`)**: Direct communication between specific shard IDs.
- **Shard Diagnostics**: Instant access to shard status, guild count, ping, and uptime.

---

## 🚀 Cross-Shard Communication in Commands

Access `ctx.client.sharding` anywhere in your bot:

### 1. Broadcast an Event to All Shards

```typescript
// Shard A broadcasts that a user leveled up
ctx.client.sharding.broadcast('user_level_up', {
  userId: '123456789',
  newLevel: 50,
});

// Any shard can listen to broadcasted events
client.sharding.onEvent('user_level_up', (data) => {
  client.logger.info(`User ${data.userId} leveled up to ${data.newLevel} on another shard!`);
});
```

### 2. Aggregating Data Across All Shards (`broadcastEval`)

```typescript
import { defineCommand } from 'cordcraft';

export const GlobalStatsCommand = defineCommand({
  name: 'globalstats',
  description: 'View total servers and users across all shards',
  run: async (ctx) => {
    // Evaluates function on every shard process
    const shardStats = await ctx.client.sharding.broadcastEval((c) => ({
      shardId: c.shard?.ids?.[0] ?? 0,
      guilds: c.guilds.cache.size,
      users: c.guilds.cache.reduce((acc, g) => acc + g.memberCount, 0),
      ping: c.ws.ping,
    }));

    const totalGuilds = shardStats.reduce((acc, s) => acc + s.guilds, 0);
    const totalUsers = shardStats.reduce((acc, s) => acc + s.users, 0);

    await ctx.replySuccess(
      '🌐 Global Cluster Statistics',
      [
        `**Total Shards**: ${shardStats.length}`,
        `**Total Servers**: ${totalGuilds.toLocaleString()}`,
        `**Total Users**: ${totalUsers.toLocaleString()}`,
      ].join('\n')
    );
  },
});
```

---

## 🎛️ Master Coordinator Process (`ShardingCoordinator`)

In your cluster master / launcher script:

```typescript
import { ShardingManager } from 'discord.js';
import { ShardingCoordinator } from 'cordcraft';

const coordinator = new ShardingCoordinator();

const manager = new ShardingManager('./dist/bot.js', {
  totalShards: 'auto',
  token: process.env.DISCORD_TOKEN,
});

manager.on('shardCreate', (shard) => {
  coordinator.registerShard(shard as any);
  console.log(`Launched shard #${shard.id}`);
});

await manager.spawn();
```
