# 🛡️ Guards & Middleware Pipeline

CordCraft provides an extensible middleware pipeline to inspect and authorize interactions before command handlers execute.

---

## 1. Global Middleware (`client.use`)

Global middlewares run before **every** command, context menu, and interaction:

```typescript
// Maintenance mode or global blacklist
client.use(async (ctx, next) => {
  const isMaintenance = await client.database.getKeyValueStore('config').get('maintenance');
  if (isMaintenance && !client.isOwner(ctx.user.id)) {
    return ctx.replyWarning('Maintenance', 'The bot is undergoing maintenance.');
  }

  // Pass control to downstream guards
  await next();
});
```

---

## 2. Custom Guards (`defineGuard`)

Guards can be written as simple predicate functions (`(ctx) => boolean`) or standard middlewares (`(ctx, next) => void`):

```typescript
import { defineGuard } from 'cordcraft';

export const HasVoted = defineGuard(async (ctx) => {
  const voted = await checkTopGgVote(ctx.user.id);
  if (!voted) {
    await ctx.replyError('Vote Required', 'You must vote for the bot on top.gg first!');
    return false; // Halts execution cleanly
  }
  return true;
}, 'HasVoted');
```

---

## 3. Catalog of Built-in Guards

CordCraft bundles **22 pre-built guards** ready to drop into commands or subcommands:

### 📍 Channels & Execution Context
| Guard | Description |
| :--- | :--- |
| `GuildOnly` | Blocks DMs, ensuring execution inside a Discord server. |
| `DmOnly` | Ensures command runs in Direct Messages (blocks servers). |
| `NsfwOnly` | Restricts execution to Age-Restricted (NSFW) channels. |
| `ChannelTypeOnly(types)` | Restricts execution to specific Discord channel types (`GuildText`, `GuildVoice`, `AnnouncementThread`, etc.). |
| `AllowedChannels(ids)` | Whitelists channel IDs. **Supports static IDs, async database queries, and KeyValueStore descriptors!** |
| `DisallowedChannels(ids)` | Blacklists channel IDs. **Supports static IDs, async database queries, and KeyValueStore descriptors!** |

### 🛡️ Permissions & Hierarchy
| Guard | Description |
| :--- | :--- |
| `OwnerOnly` | Restricts command execution exclusively to bot developers (`ownerIds`). |
| `RequireUserPermissions(perms)` | Validates invoking user permissions in the channel with clean error formatting. |
| `RequireBotPermissions(perms)` | Validates bot permissions in the channel. |
| `HasRoles(roleIds, mode?)` | Restricts command to members possessing specific roles. **Supports static IDs and dynamic database queries!** |
| `HigherRoleThanTarget(optionName?)` | Moderation hierarchy guard! Ensures moderator role > target role AND bot role > target role. |

### 👤 User & Target Validation
| Guard | Description |
| :--- | :--- |
| `BotNotTarget(optionName?)` | Prevents moderation/economy actions from targeting bot accounts. |
| `SelfNotTarget(optionName?)` | Prevents users from targeting themselves. |
| `AccountAge(minAgeSeconds)` | Anti-alt guard! Enforces minimum Discord account age. |
| `ServerMemberAge(minJoinSeconds)` | Enforces minimum time a member has been in the server. |

### 🎵 Audio & Voice Engine
| Guard | Description |
| :--- | :--- |
| `InVoiceChannel` | Ensures user is in a voice channel. |
| `BotInVoiceChannel` | Ensures the bot is in a voice channel. |
| `SameVoiceChannel` | Ensures user and bot are in the exact same voice channel. |
| `MusicPlaying` | Ensures audio is actively playing in the server. |
| `MusicPaused` | Ensures music player is currently paused. |
| `MusicQueueNotEmpty` | Ensures queue has at least one track. |

### ⏱️ Rate Limiting
| Guard | Description |
| :--- | :--- |
| `RateLimit({ max, windowSec, key?, message? })` | Sliding window token bucket rate limiter per user/guild. |

---

## 4. Querying the Database Dynamically in Guards

Guards like `AllowedChannels`, `DisallowedChannels`, and `HasRoles` can query the database directly per guild:

```typescript
// 1. Dynamic Resolver Function
export const MusicCommand = defineCommand({
  name: 'play',
  description: 'Play a track',
  guards: [
    // Query database for this server's configured music channel:
    AllowedChannels(async (ctx) => {
      const store = ctx.client.database.getKeyValueStore('guild_settings');
      const settings = await store.get(ctx.guildId);
      return settings?.musicChannelId;
    }),

    // Query database for server's DJ role:
    HasRoles(async (ctx) => {
      const store = ctx.client.database.getKeyValueStore('guild_roles');
      const roles = await store.get(ctx.guildId);
      return roles?.djRoleId;
    }),
  ],
  run: async (ctx) => { ... },
});

// 2. KeyValueStore Descriptor Shortcut:
AllowedChannels({ store: 'guild_config', key: (ctx) => `${ctx.guildId}:bot_channels` });
```
