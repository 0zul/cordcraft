# 💬 Prefix-Based (Message) Commands

Alongside Slash Commands and Context Menus, CordCraft provides first-class support for traditional **prefix commands** (`!ping`, `?ban @user "reason"`, or `@BotName help`) with aliases, quoted argument parsing, cooldowns, permissions, guards, and dynamic per-guild prefixes from your database.

---

## ⚙️ Configuring Prefixes

Remember to enable `GatewayIntentBits.GuildMessages` and `GatewayIntentBits.MessageContent` in your `BotClient` intents (and enable the **Message Content Intent** in the Discord Developer Portal):

```typescript
import { BotClient, GatewayIntentBits } from 'cordcraft';

// 1. Static prefix (or array of prefixes like ['!', '?'])
const client = new BotClient({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
  ],
  prefix: '!',
  mentionPrefix: true, // Also allows "@BotName ping" (default: true)
});

// 2. Dynamic per-guild prefix stored in your database
const dynamicClient = new BotClient({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
  ],
  prefix: async (message, c) => {
    if (!message.guildId) return '!';
    return (await c.database.getKeyValueStore<string>('prefixes').get(message.guildId)) ?? '!';
  },
});
```

---

## 🛠️ Authoring a Prefix Command (`definePrefixCommand`)

```typescript
import { definePrefixCommand, HasRoles } from 'cordcraft';

export const BanPrefixCommand = definePrefixCommand({
  name: 'ban',
  aliases: ['b', 'yeet'],
  description: 'Ban a member with an optional reason',
  usage: '<@user> [reason]',
  cooldown: 5,
  guildOnly: true,
  userPermissions: ['BanMembers'],
  guards: [HasRoles(['MOD_ROLE_ID'])],
  run: async (ctx) => {
    // Supports quoted arguments! e.g. !ban @user "spamming links"
    const target = ctx.getMentionedMember(0);
    const reason = ctx.getArg(1) ?? 'No reason provided';

    if (!target) {
      await ctx.replyWarning('Missing User', `Usage: \`${ctx.prefix}${ctx.commandName} <@user> [reason]\``);
      return;
    }

    await target.ban({ reason });
    await ctx.replySuccess('Member Banned', `Banned **${target.user.tag}** — ${reason}`);
  },
});
```

Place prefix commands directly in your `src/commands/` folder — `client.loadModules({ commandsDir: './src/commands' })` automatically loads and hot-reloads them alongside slash commands, and `client.commands.deploy()` automatically skips them when syncing slash commands to Discord's REST API!

---

## 🔍 `PrefixCommandContext` Helpers

- **Arguments**: `ctx.args` (quoted-string aware), `ctx.rawArgs`, `ctx.prefix`, `ctx.commandName`, `ctx.getArg(i)`, `ctx.getNumberArg(i)`
- **Mentions**: `ctx.getMentionedUser(i)`, `ctx.getMentionedMember(i)`, `ctx.getMentionedRole(i)`, `ctx.getMentionedChannel(i)`
- **Replies**: `ctx.reply(...)`, `ctx.replySuccess(...)`, `ctx.replyError(...)`, `ctx.replyWarning(...)`, `ctx.replyInfo(...)`, `ctx.react(emoji)`
- **Shortcuts**: `ctx.getRepository(...)`, `ctx.getKeyValueStore(...)`, `ctx.music`, `ctx.player`, `ctx.t(...)`

---

## 5. Inspecting Registered Prefix Commands

`CommandManager` exposes public read accessors for registered prefix commands (useful for custom help menus, stats, or diagnostics):

```typescript
// Collection<string, PrefixCommandDefinition>
const prefixMap = client.commands.getPrefixCommands();

// PrefixCommandDefinition[]
const prefixList = client.commands.getAllPrefixCommands();

// Resolve by canonical name or alias
const pingCmd = client.commands.getPrefixCommand('p');

// Total count of registered prefix commands
const count = client.commands.prefixCommandCount;
```

---

## 6. Runtime `devOnly`, `guildIds`, and `allowDm` Scoping

Prevent developer or staff prefix commands (like `!dev health`) from accidentally leaking output into public servers — even if invoked by a bot owner:

```typescript
import { definePrefixCommand } from 'cordcraft';

export const DevHealthCommand = definePrefixCommand({
  name: 'dev',
  devOnly: true,   // Allowed in config.bot.guildId (or DEV_GUILD_ID / DISCORD_GUILD_ID)
  ownerOnly: true, // Restricted to bot ownerIds
  allowDm: true,   // Default true for devOnly (set false to block DMs)
  run: async (ctx) => {
    const report = await ctx.client.health.check();
    await ctx.reply(`Status: ${report.status}`);
  },
});
```

- **Public guilds**: If a `devOnly` or `guildIds` prefix command is triggered in a non-allowed guild, CordCraft **silently ignores** it (no reply is sent) so its existence is never leaked in public channels.
- **Direct Messages**: When `devOnly: true` (and `guildOnly` is not `true`), `allowDm` defaults to `true` so owners can run diagnostics privately in bot DMs. For `guildIds`-only commands, `allowDm` defaults to `false` unless explicitly set to `true`.
