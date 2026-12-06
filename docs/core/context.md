# 🎯 Interaction Contexts

When an interaction executes, CordCraft wraps the raw Discord.js interaction in a feature-rich, strongly typed **Context** object.

| Context Type | Triggered By | Specialized Properties |
| :--- | :--- | :--- |
| `CommandContext` | Slash Commands (`/command`) | `ctx.getString`, `ctx.getUser`, `ctx.subcommand`, `ctx.subcommandGroup` |
| `UserCommandContext` | User Context Menus (Right-click User ➔ Apps) | `ctx.targetUser`, `ctx.targetMember` |
| `MessageCommandContext` | Message Context Menus (Right-click Msg ➔ Apps) | `ctx.targetMessage` |
| `ButtonContext` | Button clicks | `ctx.interaction.customId`, `ctx.params` |
| `SelectMenuContext` | String / User / Role / Channel Selects | `ctx.values`, `ctx.interaction.customId`, `ctx.params` |
| `ModalContext` | Modal submissions | `ctx.getText(customId)`, `ctx.interaction.customId`, `ctx.params` |

---

## 🛠️ Common Response Helpers

Command contexts (`CommandContext`, `UserCommandContext`, `MessageCommandContext`) include high-level response and embed helpers (`reply`, `deferReply`, `editReply`, `followUp`, `replySuccess`, `replyError`, `replyWarning`, `replyInfo`). Component contexts (`ButtonContext`, `SelectMenuContext`, `ModalContext`) provide `reply`, `deferReply`, `replySuccess`, `replyError` (and `deferUpdate` on buttons and select menus).

### 1. Preset Embed Replies
```typescript
// Success (Green Embed)
await ctx.replySuccess('Title', 'Description here...', ephemeral);

// Error (Red Embed)
await ctx.replyError('Error Title', 'Something went wrong...', ephemeral);

// Warning (Yellow Embed) — CommandContext, UserCommandContext, MessageCommandContext
await ctx.replyWarning('Warning', 'Check your parameters.', ephemeral);

// Info (Blue Embed) — CommandContext, UserCommandContext, MessageCommandContext
await ctx.replyInfo('Notice', 'Information message.');
```

### 2. Custom Embed Replies
```typescript
import { CustomEmbed } from 'cordcraft';

const embed = new CustomEmbed()
  .setTitle('User Statistics')
  .setColor(0x5865F2)
  .addFields(
    { name: 'Level', value: '15', inline: true },
    { name: 'Balance', value: '5,000 coins', inline: true },
  )
  .setThumbnail(ctx.user.displayAvatarURL());

await ctx.reply({ embeds: [embed] });
```

### 3. One-Line Interactive Pagination (`CommandContext`)
```typescript
const pages = [
  new CustomEmbed().setTitle('Page 1').setDescription('First page content'),
  new CustomEmbed().setTitle('Page 2').setDescription('Second page content'),
  new CustomEmbed().setTitle('Page 3').setDescription('Third page content'),
];

// Renders an interactive embed with ⏮️ ◀️ ▶️ ⏭️ buttons
await ctx.paginate(pages, { timeoutMs: 60_000 });
```

---

## 🗄️ Database Shortcuts on Context

You don't need to import `client` or `db` instances into your commands:

```typescript
// Fetch typed repository directly:
const users = ctx.getRepository<UserEconomy>('user_economy');
const profile = await users.findById(ctx.user.id);

// Fetch KeyValueStore directly:
const settings = ctx.getKeyValueStore<GuildSettings>('guild_settings');
const config = await settings.get(ctx.guildId!);
```

---

## 🎵 Music Player Shortcut on Context

```typescript
// Access player for current guild:
const player = ctx.player; // Player instance

if (player) {
  await player.skip();
  await ctx.replySuccess('Skipped', 'Skipped to the next track.');
}
```
