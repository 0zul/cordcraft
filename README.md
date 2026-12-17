# 🛠️ CordCraft

[![npm version](https://img.shields.io/npm/v/cordcraft?style=flat-square&logo=npm&color=cb3837)](https://www.npmjs.com/package/cordcraft)
[![npm downloads](https://img.shields.io/npm/dm/cordcraft?style=flat-square&logo=npm&color=blue)](https://www.npmjs.com/package/cordcraft)
[![Documentation](https://img.shields.io/badge/docs-0zul.github.io%2Fcordcraft-5865F2?style=flat-square&logo=vitepress&logoColor=white)](https://0zul.github.io/cordcraft/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.x-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![discord.js](https://img.shields.io/badge/discord.js-v14-5865F2?style=flat-square&logo=discord&logoColor=white)](https://discord.js.org/)
[![Runtime](https://img.shields.io/badge/runtime-Node.js%20%7C%20Bun-111827?style=flat-square&logo=bun&logoColor=white)](https://bun.sh/)
[![License: MIT](https://img.shields.io/badge/license-MIT-22c55e?style=flat-square)](./LICENSE)

> An extensive, developer-friendly, fully-typed Discord Bot Framework for TypeScript with out-of-the-box support for **MongoDB**, **PostgreSQL**, **MySQL**, and **SQLite**.

📚 **Documentation:** [https://0zul.github.io/cordcraft/](https://0zul.github.io/cordcraft/)

---

## ✨ Features

- 💎 **100% Fully Typed**: Built with strict TypeScript inference for commands, options, events, components, and database models.
- 🗄️ **Multi-Database Support & Workload Allocation Out of the Box**: Switch between **MongoDB**, **PostgreSQL**, **MySQL**, and **SQLite** with zero code changes — or connect multiple databases simultaneously (e.g., PostgreSQL as your primary DB and MongoDB for logs/analytics) with declarative repository & key-value store routing.
- 🧠 **Ergonomic Data Layer**:
  - **Typed Repository Pattern**: `findById`, `findOne`, `find`, `create`, `update`, `updateById`, `upsert`, `delete`, `count`.
  - **Filter Operators**: `$gt`, `$gte`, `$lt`, `$lte`, `$eq`, `$ne`, `$in`, `$nin`, and `$like`.
  - **Key-Value Store**: Built-in persistent namespace stores for guild settings, user cache, or temporary state with optional TTL.
  - **Native Client Access**: Escape hatch via `repo.raw()` or `db.raw()` to access underlying `pg.Pool`, `mysql.Pool`, `mongodb.Db`, or SQLite database.
- ⚡ **Intuitive Command Authoring & Smart Deployment**:
  - `defineCommand(...)` with automatic option getters (`ctx.getString`, `ctx.getUser`, `ctx.getInteger`, etc.).
  - Built-in per-user cooldowns, user permissions, bot permissions, and owner-only guards.
  - **Context Menu Commands**: Right-click User and Message context menu commands via `defineUserCommand` and `defineMessageCommand`.
  - **Subcommand & Subcommand Groups**: Declarative routing or fluent `CommandBuilder` with automatic option generation and type-safe routing.
  - **No Duplicate Commands**:
    - **Local Deduplication**: Configurable duplicate policies (`'warn'`, `'ignore'`, `'replace'`, `'throw'`) so registering the same command twice is handled safely.
    - **Smart Remote Diffing**: Compares registered commands against Discord's live REST API. If nothing has changed, it **skips deployment entirely**, saving rate limits and preventing redundant registrations!
- 📂 **Automatic File-System Module Loader & Hot-Reloading**:
  - Recursively discovers and registers commands, events, context menus, and interactive components from directories.
  - Built-in file watcher (`watch: true`) with smart debounce for instant hot-reloading in development without restarting the bot!
- 🛡️ **Extensible Middleware & Precondition Pipeline (Guards)**:
  - Global middlewares (`client.use(...)`) and command/subcommand guards (`guards: [InVoiceChannel, HasRoles(...), RateLimit(...)]`).
  - Precondition guards, Koa/Express-style chained middlewares, custom failure responses, and error containment.
- ⚡ **Optional Redis & In-Memory Caching Layer**:
  - High-performance caching facade (`client.cache`) supporting in-memory TTL caching and optional enterprise **Redis** (`ioredis`).
  - Cache-aside pattern (`client.cache.wrap(...)`), isolated namespaces (`getKeyValueStore`), and graceful fallback with zero required peer dependencies.
- ⏰ **Background Task & Cron Scheduler**:
  - Native background scheduler (`client.tasks`) supporting standard 5-field cron syntax (`'0 0 * * *'`), duration strings (`'15s'`, `'5m'`, `'2h'`), and delayed tasks.
  - Full task control (`pause`, `resume`, `cancel`, `runNow`) with complete unhandled error isolation.
- 🌐 **Built-in Internationalization (i18n)**:
  - Direct interaction locale detection (`ctx.interaction.locale`), directory dictionary loaders, dot-notation keys, and parameter interpolation via `ctx.t(...)`.
- 🩺 **Health Diagnostics & Embedded HTTP Probes**:
  - Comprehensive health metrics (`client.health.check()`): Discord gateway latency, database round-trip ping, process memory (RSS/heap), and uptime.
  - Built-in zero-dependency HTTP probe server (`node:http`) serving `/health`, `/live`, and `/ready` for Kubernetes and Docker deployments.
- 📊 **Prometheus Metrics & Observability (`client.metrics`)**:
  - Built-in metrics registry tracking command counts, duration histograms, gateway latency, and guild/user gauges.
  - Zero-dependency Prometheus scrape endpoint served directly on `GET /metrics`.
- 🔀 **Multi-Process Sharding & Cross-Process IPC (`client.sharding`)**:
  - Cross-shard event broadcasting (`client.sharding.broadcast`) and cluster query evaluator (`broadcastEval`) across all worker shards.
- 📬 **Discord Mass-Action Queue (`client.queue`)**:
  - Rate-limit resilient bulk operations queue for mass role assignments, channel purges, and member sweeps with concurrency control and automatic exponential backoff.
- 🎯 **High-Level Event Diffing & Audit Log Matcher (`client.diffEngine`)**:
  - Synthesizes domain events like `memberRoleAdd`, `memberRoleRemove`, `memberNicknameChange`, `memberBoost`, `voiceChannelSwitch`.
  - Race-condition tolerant `AuditLogMatcher` resolves which moderator performed a kick, ban, or channel deletion.
- 🎨 **Fluent UI DSL & Inline Component Handlers**:
  - Attach button and select menu click handlers inline directly inside commands with automatic TTL and use-limit cleanup.
  - One-line confirmation & modal prompts (`ctx.confirm()`, `ctx.askModal()`), `SmartEmbed` conditional fields (`addFieldIf`), and `Markdown` text formatting utilities.
- 🌐 **External Webhook Ingestion Receiver (`client.webhooks`)**:
  - Plugs into `client.health.listen(port)` to receive Top.gg votes, GitHub & Stripe HMAC-SHA256 verified webhooks, or custom webhook routes.
- 🧪 **Built-in Testing Harness (`cordcraft/testing`)**:
  - `createTestClient()`, `createMockCommandContext()`, `createMockButtonContext()`, and `createMockModalContext()` for fast unit-testing of commands, guards, and components.
- 🖥️ **Interactive CLI (`npx cordcraft`)**:
  - `cordcraft init` project scaffolder, `cordcraft g` module generator, `cordcraft doctor` diagnostics, and `cordcraft deploy` command sync.
- 🎨 **Beautiful Colored Logging with Pino**:
  - Powered by **Pino** and **`pino-pretty`** out of the box with vibrant colored levels, timestamps, tags, and structured JSON logs.
  - Custom tag namespaces and child loggers (`client.logger.child('Economy')`).
- 🧩 **Interactive Component Routing**:
  - `defineButton`, `defineSelectMenu`, `defineModal` with parameterized route matching (e.g. `'role:claim:{roleId}'` ➔ `ctx.params.roleId`) and RegEx support.
- 📖 **Built-in Interactive Pagination**: Multi-page embed paginator (`⏮️`, `◀️`, `▶️`, `⏭️`) ready with one line of code: `await ctx.paginate(pages)`.
- 🎨 **Beautiful Embedded UI Helpers**: `CustomEmbed.success()`, `CustomEmbed.error()`, `CustomEmbed.warning()`, `CustomEmbed.info()`.
- 🚀 **Runtime Agnostic**: Runs smoothly on both **Node.js** (v18+) and **Bun** (v1+).

---

## 📦 Installation

```bash
npm install cordcraft discord.js
# or with bun:
bun add cordcraft discord.js
# or with pnpm:
pnpm add cordcraft discord.js
```

### Database Drivers
Install the driver corresponding to your preferred database:

```bash
# For SQLite (Node.js or Bun)
npm install better-sqlite3

# For PostgreSQL
npm install pg @types/pg

# For MySQL
npm install mysql2

# For MongoDB
npm install mongodb
```

---

## 🚀 Quick Start

Here is a complete bot in less than 50 lines:

```typescript
import {
  BotClient,
  defineCommand,
  defineEvent,
  CustomEmbed,
  GatewayIntentBits,
  ApplicationCommandOptionType,
} from 'cordcraft';

// 1. Initialize BotClient with your database of choice
const client = new BotClient({
  intents: [GatewayIntentBits.Guilds],
  database: {
    driver: 'sqlite',
    filename: './bot.sqlite', // or postgres, mysql, mongodb
  },
  ownerIds: ['YOUR_DISCORD_USER_ID'],
  autoDeployCommands: true, // Automatically registers slash commands with Discord
});

// 2. Define a typed command
const pingCommand = defineCommand({
  name: 'ping',
  description: 'Check bot latency and database connection',
  cooldown: 5, // 5 second cooldown per user
  run: async (ctx) => {
    await ctx.replySuccess('Pong!', `Gateway Ping: \`${ctx.client.ws.ping}ms\``);
  },
});

// 3. Define a typed event
const readyEvent = defineEvent('ready', (c) => {
  c.logger.info(`Logged in as ${c.user?.tag}! Database: ${c.database.driver}`);
}, { once: true });

// 4. Register and start
client.commands.register(pingCommand);
client.events.register(readyEvent);

client.start(process.env.DISCORD_TOKEN);
```

---

## 🗄️ Multi-Database Setup

You can change databases at any time without changing how you write your commands or repositories!

### 1. SQLite
```typescript
const client = new BotClient({
  database: {
    driver: 'sqlite',
    filename: './data/bot.sqlite', // or ':memory:'
  },
});
```

### 2. PostgreSQL
```typescript
const client = new BotClient({
  database: {
    driver: 'postgres',
    connectionString: process.env.DATABASE_URL, // or host, port, user, password, database
  },
});
```

### 3. MySQL
```typescript
const client = new BotClient({
  database: {
    driver: 'mysql',
    host: 'localhost',
    port: 3306,
    user: 'root',
    password: 'password',
    database: 'discord_bot',
  },
});
```

### 4. MongoDB
```typescript
const client = new BotClient({
  database: {
    driver: 'mongodb',
    uri: 'mongodb://localhost:27017',
    dbName: 'discord_bot',
  },
});
```

### 5. Simultaneous Multi-Database Allocation (e.g. PostgreSQL + MongoDB)
Allocate different databases to specific tables, collections, or Key-Value namespaces:
```typescript
const client = new BotClient({
  database: {
    default: 'main',
    connections: {
      main: { driver: 'postgres', connectionString: process.env.DATABASE_URL },
      analytics: { driver: 'mongodb', uri: process.env.MONGO_URI!, dbName: 'analytics' },
    },
    routing: {
      repositories: {
        audit_logs: 'analytics',
        'metrics_*': 'analytics', // wildcard pattern matching
      },
      keyValueStores: {
        guild_settings: 'main',
        'temp_*': 'analytics',
      },
    },
  },
});

// Routed automatically based on rules:
const users = client.database.getRepository('users');           // -> PostgreSQL ('main')
const logs = client.database.getRepository('audit_logs');       // -> MongoDB ('analytics')

// Or target a specific connection explicitly:
const mongo = client.database.use('analytics');
const custom = client.database.getRepository('users', 'analytics');
```

---

## 📝 Writing Database Functions

### Type-Safe Repository
Repositories give you standard CRUD operations on any database:

```typescript
import type { Identifiable } from 'cordcraft';

interface UserEconomy extends Identifiable {
  id: string; // User ID
  username: string;
  coins: number;
  level: number;
}

// In any command or event handler:
const users = ctx.getRepository<UserEconomy>('user_economy');

// Upsert (Insert or update if exists)
await users.upsert('123456789', {
  id: '123456789',
  username: 'Alex',
  coins: 500,
  level: 1,
});

// Find by ID
const user = await users.findById('123456789');

// Query with filter operators, sorting, and pagination
const topUsers = await users.find(
  { coins: { $gte: 100 } },
  { sort: { coins: 'desc' }, limit: 10 }
);

// Update by ID or filter
await users.updateById('123456789', { coins: 600 });
await users.update({ level: 1 }, { level: 2 });

// Delete
await users.deleteById('123456789');

// Count
const totalRich = await users.count({ coins: { $gte: 1000 } });
```

### Query Filter Operators
| Operator | Description | Example |
| :--- | :--- | :--- |
| `$eq` | Equal to | `{ level: { $eq: 5 } }` |
| `$ne` | Not equal to | `{ status: { $ne: 'banned' } }` |
| `$gt` | Greater than | `{ coins: { $gt: 100 } }` |
| `$gte` | Greater than or equal | `{ level: { $gte: 10 } }` |
| `$lt` | Less than | `{ strikes: { $lt: 3 } }` |
| `$lte` | Less than or equal | `{ balance: { $lte: 0 } }` |
| `$in` | In array | `{ role: { $in: ['admin', 'mod'] } }` |
| `$nin` | Not in array | `{ id: { $nin: ['blacklisted_id'] } }` |
| `$like` | SQL LIKE pattern | `{ username: { $like: '%bot%' } }` |

### Key-Value Store
For simple guild settings, user preferences, or caches:

```typescript
interface GuildConfig {
  prefix: string;
  welcomeChannelId: string;
}

const settings = ctx.getKeyValueStore<GuildConfig>('guild_config');

// Set with optional TTL in seconds
await settings.set(ctx.guildId!, { prefix: '!', welcomeChannelId: '987654' });

// Get with fallback
const config = await settings.getOrDefault(ctx.guildId!, {
  prefix: '/',
  welcomeChannelId: '',
});

// Check existence
const exists = await settings.has(ctx.guildId!);

// Delete
await settings.delete(ctx.guildId!);
```

---

## 💻 Writing Commands

`defineCommand` provides clean autocompletion, type checking, and guards:

```typescript
import {
  defineCommand,
  ApplicationCommandOptionType,
  PermissionFlagsBits,
} from 'cordcraft';

export const GiveCoinsCommand = defineCommand({
  name: 'give',
  description: 'Give coins to another user',
  category: 'Economy',
  cooldown: 5, // Cooldown in seconds
  guildOnly: true, // Server only
  userPermissions: [PermissionFlagsBits.ManageGuild], // Required user permissions
  options: [
    {
      name: 'target',
      description: 'The user to give coins to',
      type: ApplicationCommandOptionType.User,
      required: true,
    },
    {
      name: 'amount',
      description: 'Number of coins to give',
      type: ApplicationCommandOptionType.Integer,
      required: true,
      minValue: 1,
    },
  ],
  run: async (ctx) => {
    // Strongly-typed option extraction:
    const target = ctx.getUser('target', true);
    const amount = ctx.getInteger('amount', true);

    const users = ctx.getRepository('user_economy');
    const existing = await users.findById(target.id);

    await users.upsert(target.id, {
      id: target.id,
      username: target.username,
      coins: (existing?.coins ?? 0) + amount,
    });

    // Preset embeds
    await ctx.replySuccess(
      'Coins Transferred',
      `Successfully granted **${amount.toLocaleString()} coins** to ${target}!`,
    );
  },
});
```

### Subcommands & Subcommand Groups
CordCraft lets you declare subcommands and subcommand groups directly in `defineCommand`. Discord options are automatically compiled and executions are automatically routed to the matching subcommand handler!

```typescript
export const ConfigCommand = defineCommand({
  name: 'config',
  description: 'Manage guild configuration',
  subcommands: {
    view: {
      description: 'View current server configuration',
      run: async (ctx) => {
        await ctx.reply('Here is your server configuration...');
      },
    },
  },
  groups: {
    roles: {
      description: 'Manage role settings',
      subcommands: {
        add: {
          description: 'Add an autorole',
          options: [
            {
              name: 'role',
              description: 'The role to add',
              type: ApplicationCommandOptionType.Role,
              required: true,
            },
          ],
          run: async (ctx) => {
            const role = ctx.getRole('role', true);
            await ctx.replySuccess('Role Added', `Autorole set to ${role.name}`);
          },
        },
      },
    },
  },
});
```

### Fluent CommandBuilder
Prefer builder syntax? `CommandBuilder` provides a chainable, fluent interface for slash commands, options, and subcommands:

```typescript
import { CommandBuilder } from 'cordcraft';

export const UtilityCommand = new CommandBuilder('tool', 'Utility tools')
  .setCategory('Utility')
  .setCooldown(3)
  .addSubcommand('calc', 'Calculate a math expression', (sub) =>
    sub
      .addStringOption('expr', 'Expression to evaluate', true)
      .setHandler(async (ctx) => {
        const expr = ctx.getString('expr', true);
        await ctx.reply(`Evaluating: ${expr}`);
      }),
  )
  .build();
```

---

## 🎯 Context Menu Commands

Context menus allow users to right-click a user or a message in Discord and trigger bot actions.

### User Context Menu (`defineUserCommand`)
```typescript
import { defineUserCommand, CustomEmbed } from 'cordcraft';

export const UserInfoCommand = defineUserCommand({
  name: 'View Profile',
  cooldown: 5,
  run: async (ctx) => {
    // ctx.targetUser and ctx.targetMember are automatically populated
    const user = ctx.targetUser;
    const member = ctx.targetMember;

    const embed = new CustomEmbed()
      .setTitle(`${user.username}'s Profile`)
      .setThumbnail(user.displayAvatarURL())
      .addFields(
        { name: 'User ID', value: user.id, inline: true },
        { name: 'Joined', value: member?.joinedAt?.toLocaleDateString() ?? 'N/A', inline: true },
      );

    await ctx.reply({ embeds: [embed] });
  },
});
```

### Message Context Menu (`defineMessageCommand`)
```typescript
import { defineMessageCommand } from 'cordcraft';

export const QuoteMessageCommand = defineMessageCommand({
  name: 'Bookmark Message',
  run: async (ctx) => {
    // ctx.targetMessage is automatically populated
    const msg = ctx.targetMessage;

    await ctx.replySuccess(
      'Message Saved',
      `Saved message by **${msg.author.tag}**: "${msg.content.slice(0, 100)}"`,
      true, // ephemeral
    );
  },
});
```

---

## 📂 Automatic File-System Module Loader & Hot-Reloading

Stop manually importing and registering dozens of commands, events, and buttons! `client.loadModules` scans your project folders, automatically identifies definitions, and registers them into CordCraft.

```typescript
await client.loadModules({
  commandsDir: './src/commands',       // Recursively loads slash and context menu commands
  eventsDir: './src/events',           // Recursively loads event listeners
  componentsDir: './src/components',   // Recursively loads buttons, select menus, and modals
  watch: process.env.NODE_ENV === 'development', // 🔄 Hot-reloads files on save without restarting!
});
```

### Hot-Reloading in Development
When `watch: true` is enabled:
- CordCraft monitors module directories using debounced file watchers.
- When you edit and save a file, it unregisters previous handlers, busts the ESM/CJS module cache, and re-registers updated definitions in memory instantly.
- When a file is deleted, its commands or components are cleanly detached.

---

## 🛡️ Middleware & Precondition Pipeline (Guards)

CordCraft provides an extensible middleware and guard pipeline that intercepts commands, context menus, and interactions before your command logic executes.

### 1. Global Middleware (`client.use`)
Run logic across every interaction (e.g. logging, maintenance mode, global blacklist):
```typescript
client.use(async (ctx, next) => {
  // Check global maintenance mode
  const isMaintenance = await client.database.getKeyValueStore('settings').get('maintenance');
  if (isMaintenance && !client.isOwner(ctx.user.id)) {
    return ctx.replyWarning('Maintenance', 'The bot is undergoing scheduled maintenance.');
  }

  // Continue to next guard or command
  await next();
});
```

### 2. Command & Subcommand Guards
Attach reusable guards to commands, subcommands, or context menus:
```typescript
import {
  defineCommand,
  defineGuard,
  InVoiceChannel,
  SameVoiceChannel,
  HasRoles,
  RateLimit,
} from 'cordcraft';

// Custom Guard
export const HasVoted = defineGuard(async (ctx) => {
  const voted = await checkTopGgVote(ctx.user.id);
  if (!voted) {
    await ctx.replyError('Vote Required', 'You must vote for the bot on top.gg to use this reward!');
    return false; // Halts command execution
  }
  return true;
}, 'HasVoted');

export const PlayCommand = defineCommand({
  name: 'play',
  description: 'Play a music track',
  guards: [InVoiceChannel, SameVoiceChannel], // 👈 Pre-packaged voice checks
  run: async (ctx) => {
    // Guaranteed that user is in the same voice channel!
  },
});

export const PremiumCommand = defineCommand({
  name: 'daily-premium',
  description: 'Claim daily premium tokens',
  guards: [
    HasRoles('PREMIUM_ROLE_ID'),
    RateLimit({ max: 1, windowSec: 86400, message: 'You can only claim this once every 24 hours.' }),
  ],
  run: async (ctx) => {
    await ctx.replySuccess('Claimed!', 'Here are your premium tokens.');
  },
});
```

### Built-in Guards Library:
CordCraft comes with a comprehensive suite of pre-built guards for every common Discord bot requirement:

#### 📍 Channels & Execution Context
- `GuildOnly`: Ensures command runs inside a server (blocks DMs).
- `DmOnly`: Ensures command runs in Direct Messages (blocks servers).
- `NsfwOnly`: Restricts command to Age-Restricted (NSFW) channels.
- `ChannelTypeOnly(types)`: Restricts command to specific channel types (`GuildText`, `GuildVoice`, `AnnouncementThread`, etc.).
- `AllowedChannels(channelIds)`: Whitelists specific channel IDs. **Supports static IDs, async database resolvers, or KeyValueStore descriptors!**
- `DisallowedChannels(channelIds)`: Blacklists specific channel IDs. **Supports static IDs, async database resolvers, or KeyValueStore descriptors!**

#### 🛡️ Permissions, Roles & Hierarchy
- `OwnerOnly`: Restricts command exclusively to bot owners/superusers.
- `RequireUserPermissions(permissions)`: Verifies invoking user has specific permissions with clean error formatting.
- `RequireBotPermissions(permissions)`: Verifies the bot has required permissions in the channel.
- `HasRoles(roleIds, 'any' | 'all')`: Restricts command to members possessing specific roles. **Supports static IDs, async database resolvers, or KeyValueStore descriptors!**
- `HigherRoleThanTarget(optionName?)`: Moderation hierarchy guard! Ensures the moderator's highest role is strictly higher than the target member, and the bot's role is also higher.

#### 💡 Dynamic Database & KeyValueStore Resolvers in Guards
Guards can fetch configurations dynamically per guild directly from the database or KeyValueStore:
```typescript
// 1. Fetching allowed channel IDs from Database KeyValueStore
AllowedChannels({ store: 'guild_config', key: (ctx) => `${ctx.guildId}:bot_channels` })

// 2. Fetching moderator / admin roles dynamically via async database query
HasRoles(async (ctx) => {
  const store = ctx.client.database.getKeyValueStore('guild_roles');
  const config = await store.get(ctx.guildId);
  return config?.adminRoleId; // return single ID or array of IDs
})

// 3. Custom repository query
AllowedChannels(async (ctx) => {
  const settings = await ctx.client.database.getRepository('guild_settings').findById(ctx.guildId);
  return settings?.whitelistedChannels ?? [];
})
```

#### 👤 User & Target Validation
- `BotNotTarget(optionName?)`: Prevents commands (rob, marry, warn, ban) from targeting bot accounts.
- `SelfNotTarget(optionName?)`: Prevents users from targeting themselves.
- `AccountAge(minAgeSeconds)`: Anti-alt & anti-raid guard! Enforces minimum Discord account age.
- `ServerMemberAge(minJoinSeconds)`: Enforces minimum time a member has been in the server.

#### 🎵 Audio & Voice Engine
- `InVoiceChannel`: Verifies user is currently in a voice channel.
- `BotInVoiceChannel`: Verifies the bot is currently in a voice channel.
- `SameVoiceChannel`: Verifies user and bot are in the same voice channel.
- `MusicPlaying`: Ensures audio is actively playing in the server.
- `MusicPaused`: Ensures the music player is currently paused.
- `MusicQueueNotEmpty`: Ensures there is at least one track in the music queue.

#### ⏱️ Rate Limiting
- `RateLimit({ max, windowSec, key?, message? })`: In-memory sliding window rate limiter per user/guild.

---

## 🛡️ Preventing Duplicate Commands & Smart REST Sync

CordCraft handles duplicate commands at two distinct layers:

### 1. Local Registration Policy
If code tries to register a command with the same name twice:
```typescript
const client = new BotClient({
  database: { driver: 'sqlite', filename: './bot.sqlite' },
  // 'warn' (default) | 'ignore' | 'replace' | 'throw'
  duplicateCommandPolicy: 'warn',
});
```

### 2. Smart Discord REST Diffing (Zero Redundant Deploys)
When `client.deployCommands()` (or `autoDeployCommands: true`) runs:
1. CordCraft automatically queries Discord for existing deployed commands via the REST API.
2. It performs a deep comparison of names, descriptions, options (types, choices, nested subcommands), and `dmPermission`.
3. If no changes are detected, it **skips the deployment call**:
   ```
   [INFO] [Commands] All 15 commands are already in sync with Discord (global). Skipping deployment.
   ```
4. If changes are detected, only then does it sync and log:
   ```
   [INFO] [Commands] Syncing 15 commands to Discord (global) [1 new, 2 updated, 0 removed]...
   ```
5. You can also pass `{ force: true }` or clear commands with `client.clearCommands(guildId)`:
   ```typescript
   await client.deployCommands(guildId, { force: true });
   await client.clearCommands(guildId); // wipes guild commands to avoid global/guild duplicates
   ```

---

## 🪵 Beautiful Colored Console Logging (Pino)

CordCraft integrates **Pino** and **`pino-pretty`** out of the box:

```typescript
const client = new BotClient({
  database: { driver: 'sqlite', filename: './bot.sqlite' },
  logger: {
    provider: 'pino',    // 'pino' (default) or 'console'
    level: 'debug',       // 'trace' | 'debug' | 'info' | 'warn' | 'error' | 'fatal'
    tag: 'MyBot',        // Prefix tag
    colorize: true,      // Colorized console output
  },
});

// Logs are beautifully colored with timestamps and tags:
client.logger.info('Bot initialized successfully');
client.logger.debug({ userId: '123' }, 'User logged in');

// Child loggers with custom sub-tags:
const economyLogger = client.logger.child('Economy');
economyLogger.info('Transferred 500 coins to Alex');
```

---

## 🎵 Music Voice Engine (Lavalink & NodeLink)

CordCraft features built-in voice audio support compatible with both **Lavalink v4** and **NodeLink**:

### Setup Music Nodes
You can configure nodes via `.env` or in `BotClient`:

```typescript
const client = new BotClient({
  music: {
    nodes: [
      {
        name: 'Primary-Lavalink',
        host: 'localhost',
        port: 2333,
        password: 'youshallnotpass',
        serverType: 'lavalink',
      },
      {
        name: 'Backup-NodeLink',
        host: 'localhost',
        port: 2334,
        password: 'youshallnotpass',
        serverType: 'nodelink',
      },
    ],
    defaultSearchSource: 'youtube', // 'youtube' | 'youtubemusic' | 'soundcloud' | 'spotify'
    defaultVolume: 80,
    autoLeaveOnEmpty: true,
  },
});
```

### Music Commands in Minutes
```typescript
import { defineCommand } from 'cordcraft';

export const PlayCommand = defineCommand({
  name: 'play',
  description: 'Play a song or playlist',
  options: [{ name: 'query', description: 'Song title or link', type: 3, required: true }],
  run: async (ctx) => {
    const voiceChannel = ctx.member?.voice?.channel;
    if (!voiceChannel) return ctx.replyError('Error', 'Join a voice channel first!');

    await ctx.deferReply();
    const query = ctx.getString('query', true);
    const res = await ctx.music.search(query);

    const player = ctx.music.createPlayer({
      guildId: ctx.guildId!,
      voiceChannelId: voiceChannel.id,
      textChannelId: ctx.channelId,
    });

    if (res.loadType === 'playlist') {
      player.queue.add((res.data as any).tracks);
      await ctx.replySuccess('Playlist Added', `Enqueued ${(res.data as any).tracks.length} tracks.`);
    } else {
      const track = Array.isArray(res.data) ? res.data[0] : res.data;
      player.queue.add(track);
      await ctx.replySuccess('Enqueued', `Playing: **${track.info.title}**`);
    }

    if (!player.playing) await player.play();
  },
});
```

---

## ⚙️ Environment Variables (.env) Support

CordCraft automatically loads from `.env` files with sensible type coercions:

```bash
# Bot
DISCORD_TOKEN=your_bot_token_here
DISCORD_CLIENT_ID=your_client_id
DISCORD_GUILD_ID=your_test_guild_id
DISCORD_OWNER_IDS=123456789,987654321

# Database (sqlite | postgres | mysql | mongodb)
DB_DRIVER=sqlite
SQLITE_FILE=./data/bot.sqlite

# Logging
LOG_LEVEL=info
LOG_PROVIDER=pino
LOG_COLORIZE=true

# Lavalink & NodeLink
LAVALINK_HOST=localhost
LAVALINK_PORT=2333
LAVALINK_PASSWORD=youshallnotpass

NODELINK_HOST=localhost
NODELINK_PORT=2334
NODELINK_PASSWORD=youshallnotpass
```

---

## 🎛️ Interactive Components (Buttons, Select Menus, Modals)

CordCraft supports parameterized routing for component `customId`s:

### Buttons with Route Parameters
```typescript
import { defineButton } from 'cordcraft';

// Pattern matches 'ticket:close:1234' and binds params.ticketId = '1234'
export const CloseTicketButton = defineButton(
  'ticket:close:{ticketId}',
  async (ctx) => {
    const { ticketId } = ctx.params;
    await ctx.replySuccess('Ticket Closed', `Closed ticket #${ticketId}`);
  }
);

client.components.registerButton(CloseTicketButton);
```

### Select Menus
```typescript
import { defineSelectMenu } from 'cordcraft';

export const RoleSelect = defineSelectMenu('select:roles', async (ctx) => {
  const selected = ctx.values; // string[] of selected values
  await ctx.replySuccess('Roles Updated', `You selected: ${selected.join(', ')}`);
});

client.components.registerSelectMenu(RoleSelect);
```

### Modals
```typescript
import { defineModal } from 'cordcraft';

export const FeedbackModal = defineModal('modal:feedback', async (ctx) => {
  const comment = ctx.getText('input_comment');
  await ctx.replySuccess('Feedback Received', `Thank you: "${comment}"`);
});

client.components.registerModal(FeedbackModal);
```

---

## 📄 Interactive Embed Pagination

Need a leaderboard or multi-page menu? Paginating takes one method call:

```typescript
import { CustomEmbed, defineCommand } from 'cordcraft';

export const LeaderboardCommand = defineCommand({
  name: 'leaderboard',
  description: 'View the leaderboard',
  run: async (ctx) => {
    const pages = [
      CustomEmbed.info('Top Players - Page 1', '1. Alice (1000)\n2. Bob (900)'),
      CustomEmbed.info('Top Players - Page 2', '3. Charlie (800)\n4. Diana (700)'),
      CustomEmbed.info('Top Players - Page 3', '5. Eve (600)\n6. Frank (500)'),
    ];

    // Automatically renders buttons: ⏮️ ◀️ 1/3 ▶️ ⏭️
    await ctx.paginate(pages, { timeoutMs: 60_000, authorIdOnly: true });
  },
});
```

---

## ⚡ Optional Redis & In-Memory Caching

Accelerate your bot with `client.cache`:

```typescript
// 1. Cache-Aside pattern: wrap(key, ttlSeconds, fn) queries the DB only on a cache miss
const topUsers = await client.cache.wrap('leaderboard:top10', 60, () =>
  client.database.getRepository('users').find({}, { sort: { xp: 'desc' }, limit: 10 }),
);

// 2. Direct key-value operations with TTL
await client.cache.set('session:user_123', { token: 'xyz' }, 300);
const session = await client.cache.get('session:user_123');

// 3. Optional Redis backend (falls back to memory if ioredis/Redis is unavailable)
const client = new BotClient({
  cache: {
    driver: 'redis',
    defaultTTL: 300,
    redis: { host: '127.0.0.1', port: 6379, password: process.env.REDIS_PASS, keyPrefix: 'mybot:' },
  },
});
```

---

## ⏰ Background Tasks & Cron Scheduler

Run recurring background jobs without external dependencies:

```typescript
// Cron job: run every day at midnight
client.tasks.schedule('daily-cleanup', '0 0 * * *', async () => {
  client.logger.info('Performing daily database maintenance...');
  await client.database.getRepository('temp_codes').delete({ expiresAt: { $lt: new Date() } });
});

// Human-readable interval: update presence every 5 minutes
client.tasks.interval('update-presence', '5m', async () => {
  client.user?.setActivity(`${client.guilds.cache.size} servers!`);
}, { runImmediately: true });

// One-off timeout
client.tasks.after('delayed-alert', '30s', async () => {
  client.logger.info('30 seconds elapsed!');
});
```

---

## 🌐 Built-in Internationalization (i18n)

Speak your users' native language automatically:

```typescript
// 1. Configure i18n
const client = new BotClient({
  i18n: {
    defaultLocale: 'en-US',
    localesDir: './locales', // loads ./locales/en-US.json, ./locales/es-ES.json, etc.
  },
});

// 2. Use ctx.t in commands (automatically resolves user/guild locale)
export const pingCommand = defineCommand({
  name: 'ping',
  description: 'Check latency',
  run: async (ctx) => {
    // en-US.json: { "ping": { "response": "Pong! {{latency}}ms" } }
    const message = ctx.t('ping.response', { latency: ctx.client.ws.ping });
    await ctx.reply(message);
  },
});
```

---

## 🩺 Health Diagnostics & HTTP Probes

Ship to Kubernetes, Docker, or Cloud Run with production-ready health checks:

```typescript
const client = new BotClient();

// Start embedded HTTP probe server (node:http); closes automatically on client.stop()
client.health.listen({ port: 8080, path: '/health' });

// Serves:
// GET /health  -> Full diagnostic JSON (Discord ws ping, DB latency, memory RSS/heap, uptime)
// GET /live    -> 200 OK (Kubernetes liveness probe)
// GET /ready   -> 200 OK when Discord WS & DB are connected; 503 Service Unavailable otherwise
// GET /metrics -> Prometheus metrics scrape format
```

---

## 🎨 Inline Component Handlers & Fluent UI DSL

Attach button click and menu select callbacks inline without declaring separate component IDs:

```typescript
import { defineCommand, InlineActionRow, SmartEmbed, Markdown } from 'cordcraft';

export const ConfirmCommand = defineCommand({
  name: 'nuke',
  description: 'Server wipe test with confirmation',
  run: async (ctx) => {
    const embed = SmartEmbed.warning('Dangerous Action', 'Do you wish to proceed?')
      .addFieldIf(Boolean(ctx.guild), 'Server', Markdown.bold(ctx.guild?.name ?? 'DM'));

    // Inline action row with auto-expiring callbacks
    const row = InlineActionRow.buttons(
      ctx.client,
      {
        label: 'Confirm',
        style: 4, // Danger
        authorIdOnly: ctx.user.id, // Only command author can click
        maxUses: 1,
        onClick: async (btnCtx) => {
          await btnCtx.interaction.update({
            embeds: [SmartEmbed.success('Confirmed', 'Action was carried out.')],
            components: [],
          });
        },
      },
      {
        label: 'Cancel',
        style: 2, // Secondary
        authorIdOnly: ctx.user.id,
        maxUses: 1,
        onClick: async (btnCtx) => {
          await btnCtx.interaction.update({
            embeds: [SmartEmbed.info('Cancelled', 'Action aborted.')],
            components: [],
          });
        },
      }
    );

    await ctx.reply({ embeds: [embed], components: [row] });
  },
});
```

---

## 📬 Discord Mass-Action Queue

Execute bulk actions with concurrency limits and automatic rate-limit backoff:

```typescript
import { MassActionQueue } from 'cordcraft';

const queue = new MassActionQueue({
  concurrency: 2,          // Max 2 concurrent REST operations
  delayBetweenTasksMs: 75,  // Pacing delay to avoid burst limits
  maxRetries: 3,           // Exponential backoff on HTTP 429
});

queue.on('progress', (p) => {
  console.log(`Processed: ${p.completed}/${p.total} (${p.percentage}%)`);
});

// Enqueue bulk tasks
await queue.addAll(guildMembers, async (member) => {
  await member.roles.add(vipRoleId);
});
```

---

## 🎯 High-Level Events & Audit Log Matcher

```typescript
// Refined high-level events out of the box
client.diffEngine.on('memberRoleAdd', (member, role) => {
  client.logger.info(`${member.user.tag} received role "${role.name}"`);
});

client.diffEngine.on('voiceChannelSwitch', (member, oldChan, newChan) => {
  client.logger.info(`${member.user.tag} moved to #${newChan.name}`);
});

// Asynchronous audit log executor resolution
client.on('guildBanAdd', async (ban) => {
  const entry = await client.auditLogs.findExecutor(ban.guild, 22, ban.user.id);
  client.logger.warn(`${ban.user.tag} was banned by ${entry?.executor?.tag ?? 'Unknown'}`);
});
```

---

## 🧪 Testing

The framework includes a test suite covering repository operations, filter operators, component parameter routing, and client utilities:

```bash
# Run tests with Node:
npm test

# Run tests with Bun:
bun test
```

---

## 📜 License

MIT License. Crafted for Discord bot developers.
