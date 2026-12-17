# 🧠 BotClient Architecture

`BotClient` is the core orchestrator of your Discord bot. It extends Discord.js `Client` and automatically binds:
- The **Database Manager** (`client.database`)
- The **Command Manager** (`client.commands`)
- The **Event Manager** (`client.events`)
- The **Component Manager** (`client.components`)
- The **Music Manager** (`client.music`)
- The **Middleware Pipeline** (`client.guards`)
- The **Module Loader** (`client.loader`)
- The **Presence Manager** (`client.presenceManager`)
- The **Logger** (`client.logger`)

---

## ⚙️ Client Options

```typescript
import { BotClient, GatewayIntentBits } from 'cordcraft';

const client = new BotClient({
  // Discord Intents
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildVoiceStates],

  // Bot Developers / Superusers
  ownerIds: ['123456789012345678'],

  // Database Connection
  database: {
    driver: 'postgres',
    connectionString: process.env.DATABASE_URL,
  },

  // Slash Command Synchronization
  autoDeployCommands: true, // true (global) | guildId (instant testing)

  // Duplicate command policy: 'warn' | 'ignore' | 'replace' | 'throw'
  duplicateCommandPolicy: 'warn',

  // Music Voice Engine (Lavalink / NodeLink)
  music: {
    defaultSearchSource: 'youtube',
    nodes: [
      {
        name: 'main-node',
        host: 'localhost',
        port: 2333,
        password: 'youshallnotpass',
      },
    ],
  },
});
```

---

## 🔄 Client Lifecycle & Methods

### `client.start(token?: string): Promise<string>`
Starts the bot in safe sequence:
1. Connects to the database and runs health checks.
2. Logs in to the Discord Gateway using the provided or environment token.
3. Automatically connects to Lavalink/NodeLink voice nodes (if configured).
4. Synchronizes slash commands with Discord's REST API (only if commands have changed).
5. Registers graceful shutdown handlers for `SIGINT` and `SIGTERM`.

### `client.stop(): Promise<void>`
Gracefully shuts down the bot:
- Stops active presence rotation (`PresenceManager`).
- Stops active directory watchers (`ModuleLoader`).
- Disconnects all active music players and leaves voice channels.
- Closes the Discord WebSocket gateway connection.
- Disconnects database connection pools.

### `client.isOwner(userId: string): boolean`
Checks if a given user ID is in the configured `ownerIds` list.

### `client.use(...guards: Guard[]): this`
Registers global middleware guards that execute on every interaction.

### `client.loadModules(options: ModuleLoaderOptions): Promise<LoadResult>`
Autoloads commands, events, and components from filesystem directories with optional hot-reloading.
