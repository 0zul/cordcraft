# 🚀 Getting Started with CordCraft

## 📦 Installation

Install CordCraft and `discord.js` using your package manager of choice:

```bash
# npm
npm install cordcraft discord.js

# bun
bun add cordcraft discord.js

# pnpm
pnpm add cordcraft discord.js
```

### Choose Your Database Driver
CordCraft includes database adapters for 4 major database engines. Install the driver matching your setup:

```bash
# 1. SQLite (Node.js or Bun)
npm install better-sqlite3

# 2. PostgreSQL
npm install pg @types/pg

# 3. MySQL
npm install mysql2

# 4. MongoDB
npm install mongodb
```

---

## 🛠️ Environment Configuration

CordCraft automatically resolves configuration from `.env` files or system environment variables:

Create a `.env` file in the root of your project:

```env
# Discord Bot Credentials
DISCORD_TOKEN=your_bot_token_here
DISCORD_CLIENT_ID=your_client_id_here
DISCORD_OWNER_IDS=123456789012345678

# Database Selection (sqlite, postgres, mysql, mongodb)
DB_DRIVER=sqlite
DB_FILENAME=./bot.sqlite

# Logging
LOG_LEVEL=info
```

---

## 🤖 Writing Your First Bot

Create an `index.ts` file:

```typescript
import {
  BotClient,
  defineCommand,
  defineEvent,
  GatewayIntentBits,
  ApplicationCommandOptionType,
} from 'cordcraft';

// 1. Initialize BotClient
const client = new BotClient({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildVoiceStates,
  ],
  database: {
    driver: 'sqlite',
    filename: './bot.sqlite',
  },
  ownerIds: ['YOUR_DISCORD_USER_ID'],
  autoDeployCommands: true, // Automatically registers slash commands with Discord on start
});

// 2. Define a Slash Command
const pingCommand = defineCommand({
  name: 'ping',
  description: 'Check bot latency and database connection',
  cooldown: 5, // 5-second per-user cooldown
  run: async (ctx) => {
    await ctx.replySuccess(
      'Pong!',
      `Gateway Ping: \`${ctx.client.ws.ping}ms\`\nDatabase: \`${ctx.client.database.driver}\``,
    );
  },
});

// 3. Define an Event Listener
const readyEvent = defineEvent('ready', (c) => {
  c.logger.info(`Logged in as ${c.user?.tag}! Ready to serve.`);
}, { once: true });

// 4. Register and Start the Bot
client.commands.register(pingCommand);
client.events.register(readyEvent);

// Connects to database, logs into Discord, and syncs commands
await client.start();
```

---

## 🏃 Running the Bot

Run directly using **Bun** or **tsx**:

```bash
# Run with Bun
bun run index.ts

# Or with Node & tsx
npx tsx index.ts
```

Next: Check out [BotClient Architecture](./core/bot-client.md) to learn about lifecycle management and configuration.
