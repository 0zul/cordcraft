# 🛡️ Command Deployment & REST Diffing

Managing Discord slash commands via Discord's REST API can easily exhaust rate limits if redeployed needlessly on every bot restart.

CordCraft implements a **two-layer duplicate prevention and smart diffing architecture**:

---

## 1. Local Duplicate Registration Policy

If your code or loaded modules attempt to register a command with an identical name:

```typescript
const client = new BotClient({
  // 'warn' (default) | 'ignore' | 'replace' | 'throw'
  duplicateCommandPolicy: 'warn',
});
```

| Policy | Behavior |
| :--- | :--- |
| `'warn'` | Logs a warning and keeps the existing registration, skipping the duplicate. |
| `'ignore'` | Silently ignores the duplicate registration, keeping the original. |
| `'replace'` | Silently overwrites the existing command with the new definition. |
| `'throw'` | Throws an error, preventing the bot from starting. |

---

## 2. Smart Discord REST Diffing (Zero Redundant Deploys)

When `client.deployCommands()` or `autoDeployCommands: true` runs:
1. CordCraft queries Discord for already registered commands via REST.
2. It differentiates commands by `${type}:${name}` so Slash Commands, User Context Menus, and Message Context Menus never conflict even if they share the exact same name.
3. It performs a deep comparison of names, descriptions, options, option types, choices, nested subcommands, and permissions.
4. **If no changes exist, it skips the deployment call entirely**:
   ```
   [INFO] [Commands] All 18 commands are already in sync with Discord (global). Skipping deployment.
   ```
5. If changes are detected, it updates Discord and logs the exact diff:
   ```
   [INFO] [Commands] Syncing 18 commands to Discord (global) [2 new, 1 updated, 0 removed]...
   ```

### Force Deployment
To force a sync regardless of diffing:
```typescript
await client.deployCommands(undefined, { force: true });
```

---

## 3. Per-Command Guild Scoping (`guildIds`, `devOnly`, `scope`)

You can keep developer, staff, or partner commands restricted to specific guilds while deploying public commands globally — all from a single `client.deployCommands()` or `autoDeployCommands: true` call.

Supported on **Slash Commands** (`defineCommand`), **User Context Menus** (`defineUserCommand`), and **Message Context Menus** (`defineMessageCommand`):

| Option | Type | Behavior |
| :--- | :--- | :--- |
| `guildIds` | `string[]` | Deploys the command **exclusively** to these guild IDs and excludes it from global deployment. |
| `devOnly` | `boolean` | Marks the command as dev-guild-only. Automatically deploys only to your configured dev guild (`config.bot.guildId`, `DEV_GUILD_ID`, `DISCORD_GUILD_ID`, or `options.devGuildId`) and is **never** deployed globally. |
| `scope` | `'global' \| 'guild'` | Explicit scope override. Setting `scope: 'guild'` without `guildIds` targets your configured dev guild. |
| `allowDm` | `boolean` | Controls runtime DM execution when `devOnly` or `guildIds` is set (defaults to `true` for `devOnly`, `false` for `guildIds`-only). |

> **Runtime Defense-in-Depth:** `devOnly`, `guildIds`, and `allowDm` are also enforced at **runtime** in `CommandManager.handleInteraction()`, `handleContextMenu()`, and `handleMessage()` (prefix commands). Application commands reply with an ephemeral error if invoked outside allowed guilds, while prefix commands silently ignore invocations in public guilds so they never leak.

### Example

```typescript
import { defineCommand, OwnerOnly } from 'cordcraft';

// Deployed globally to every server
export const PingCommand = defineCommand({
  name: 'ping',
  description: 'Check bot latency',
  run: async (ctx) => {
    await ctx.reply('Pong!');
  },
});

// Deployed ONLY to your dev guild (config.bot.guildId / DEV_GUILD_ID / DISCORD_GUILD_ID)
export const DevCommand = defineCommand({
  name: 'dev',
  description: 'Developer diagnostics',
  devOnly: true,
  guards: [OwnerOnly],
  run: async (ctx) => {
    await ctx.reply('Dev tools ready!');
  },
});

// Deployed ONLY to specific partner/testing guilds
export const PartnerCommand = defineCommand({
  name: 'partner',
  description: 'Partner server controls',
  guildIds: ['111111111111111111', '222222222222222222'],
  run: async (ctx) => {
    await ctx.reply('Partner panel');
  },
});
```

### How Global vs. Targeted Deployment Works

1. **Global deployment (`client.deployCommands()` or `autoDeployCommands: true`)**:
   - Public commands (no `guildIds`, `devOnly`, or `scope: 'guild'`) are synced to global scope (`Routes.applicationCommands`).
   - Guild-scoped commands are **excluded** from the global payload and automatically synced to each target guild (`Routes.applicationGuildCommands`).
   - Per-guild sync results are returned on `result.guildResults`:
     ```typescript
     const result = await client.deployCommands();
     console.log(result.totalCommands); // global commands synced
     console.log(result.guildResults);  // Record<guildId, DeployResult>
     ```
   - **Leak protection**: If a command has `devOnly: true` (or `scope: 'guild'`) and no dev guild ID is configured anywhere, CordCraft logs a warning and skips deploying it rather than leaking it globally.
   - Pass `{ skipGuildScoped: true }` if you want a global deploy to skip syncing guild-scoped commands.

2. **Targeted guild deployment (`client.deployCommands('123456789012345678')`)**:
   - Deploys all global commands **plus** any guild-scoped commands whose `guildIds` include that guild (and `devOnly` commands matching your dev guild), while excluding commands restricted to other guilds.

### `DeployOptions`

```typescript
await client.deployCommands(undefined, {
  force: false,           // Skip diff check and force PUT to Discord
  devGuildId: '123456',   // Override dev guild ID for devOnly commands
  skipGuildScoped: false, // Skip auto-deploying guild-scoped commands during global deploy
});
```
