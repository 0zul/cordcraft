# ⚡ Slash Commands (`defineCommand`)

CordCraft provides an ergonomic, strongly-typed way to define slash commands with Discord option autocompletion and guards.

---

## 💻 Authoring a Slash Command

Use `defineCommand`:

```typescript
import {
  defineCommand,
  ApplicationCommandOptionType,
  PermissionFlagsBits,
} from 'cordcraft';

export const GiveCoinsCommand = defineCommand({
  name: 'give',
  description: 'Transfer coins to another user',
  category: 'Economy',
  cooldown: 5, // Cooldown in seconds per user
  guildOnly: true, // Only usable in servers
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
      description: 'The amount of coins',
      type: ApplicationCommandOptionType.Integer,
      required: true,
      minValue: 1,
    },
  ],
  run: async (ctx) => {
    // 1. Strongly typed option getters
    const target = ctx.getUser('target', true);
    const amount = ctx.getInteger('amount', true);

    // 2. Perform database logic
    const users = ctx.getRepository('economy');
    await users.upsert(target.id, {
      id: target.id,
      coins: amount,
    });

    // 3. Preset embed response
    await ctx.replySuccess(
      'Coins Sent',
      `Transferred **${amount} coins** to ${target}!`,
    );
  },
});
```

---

## 🔍 Option Getters on `CommandContext`

| Method | Return Type | Description |
| :--- | :--- | :--- |
| `ctx.getString(name, required?)` | `string` / `string \| null` | Resolves string argument |
| `ctx.getInteger(name, required?)` | `number` / `number \| null` | Resolves integer argument |
| `ctx.getNumber(name, required?)` | `number` / `number \| null` | Resolves float / double argument |
| `ctx.getBoolean(name, required?)` | `boolean` / `boolean \| null` | Resolves boolean argument |
| `ctx.getUser(name, required?)` | `User` / `User \| null` | Resolves Discord User |
| `ctx.getMember(name)` | `GuildMember \| null` | Resolves server GuildMember |
| `ctx.getChannel(name, required?)` | `GuildBasedChannel` / `GuildBasedChannel \| null` | Resolves Discord Channel |
| `ctx.getRole(name, required?)` | `Role` / `null` | Resolves Discord Role |
| `ctx.getAttachment(name, required?)`| `Attachment` / `null` | Resolves uploaded file |

---

## 🔍 Autocomplete Support

CordCraft supports dynamic autocompletion for options:

```typescript
export const TagCommand = defineCommand({
  name: 'tag',
  description: 'Display a stored server tag',
  options: [
    {
      name: 'name',
      description: 'Tag name',
      type: ApplicationCommandOptionType.String,
      required: true,
      autocomplete: true, // 👈 Enable Discord autocomplete
    },
  ],
  autocomplete: async (ctx) => {
    const focused = ctx.focusedOption; // { name: 'name', value: '...' }
    const tags = ['rules', 'faq', 'links', 'support', 'roles'];

    const filtered = tags
      .filter((t) => t.toLowerCase().includes(String(focused.value).toLowerCase()))
      .slice(0, 25);

    await ctx.respond(filtered.map((t) => ({ name: t, value: t })));
  },
  run: async (ctx) => {
    const tagName = ctx.getString('name', true);
    await ctx.reply(`Displaying tag: ${tagName}`);
  },
});
```
