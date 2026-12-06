# 🎨 Fluent UI DSL & Inline Component Handlers

CordCraft provides a streamlined UI toolkit featuring **SmartEmbed**, **Markdown formatting helpers**, and **Inline Component Handlers** (`InlineButton`, `InlineSelectMenu`, `InlineActionRow`) that allow you to attach callback functions directly to buttons and menus without declaring separate component IDs or files.

---

## 🌟 Highlights

- **Inline Callbacks**: Write button and select menu click handlers directly inside your command logic.
- **Auto TTL & Max Uses Cleanup**: Ephemeral handlers automatically unregister after expiration (default 10 minutes) or after being clicked.
- **Conditional Embed Fields**: Fluent `SmartEmbed.addFieldIf(condition, name, value)` cleans up dynamic embed generation.
- **Markdown Utility**: Type-safe helpers for mentions, relative timestamps, code blocks, and spoilers.

---

## 🎛️ Inline Component Callbacks

Say goodbye to manually creating custom IDs and separate component files for simple confirmations:

```typescript
import { defineCommand, InlineActionRow, SmartEmbed } from 'cordcraft';

export const DeleteAccountCommand = defineCommand({
  name: 'deleteaccount',
  description: 'Delete your economy account',
  run: async (ctx) => {
    // Build an action row with inline callbacks
    const row = InlineActionRow.buttons(
      ctx.client,
      // Confirm Button
      {
        label: 'Confirm Delete',
        style: 4, // Danger (Red)
        authorIdOnly: ctx.user.id, // Only the command author can click!
        maxUses: 1,
        onClick: async (btnCtx) => {
          await ctx.client.database.getRepository('users').deleteById(ctx.user.id);
          await btnCtx.interaction.update({
            embeds: [SmartEmbed.success('Account Deleted', 'Your profile and currency have been wiped.')],
            components: [],
          });
        },
      },
      // Cancel Button
      {
        label: 'Cancel',
        style: 2, // Secondary (Grey)
        authorIdOnly: ctx.user.id,
        maxUses: 1,
        onClick: async (btnCtx) => {
          await btnCtx.interaction.update({
            embeds: [SmartEmbed.info('Cancelled', 'No changes were made.')],
            components: [],
          });
        },
      }
    );

    await ctx.reply({
      content: '⚠️ Are you sure you want to permanently delete your account?',
      components: [row],
    });
  },
});
```

---

## 💎 SmartEmbed & Conditional Fields

```typescript
import { SmartEmbed } from 'cordcraft';

const isBanned = user.strikes >= 3;
const isVip = user.donated > 0;

const embed = SmartEmbed.info('User Profile', `Stats for <@${user.id}>`)
  .addFields({ name: 'Level', value: String(user.level), inline: true })
  .addFieldIf(isVip, '⭐ VIP Status', 'Gold Supporter', true)
  .addFieldIf(isBanned, '⛔ Moderation', 'Account Suspended', false)
  .setTimestampNow();

await ctx.reply({ embeds: [embed] });
```

---

## ✍️ Markdown Helpers

Format text cleanly with the `Markdown` object:

```typescript
import { Markdown } from 'cordcraft';

const message = [
  Markdown.bold('Server Announcement'),
  Markdown.quote('Scheduled maintenance starting tonight.'),
  `Begins: ${Markdown.timestamp(date, 'f')} (${Markdown.relativeTimestamp(date)})`,
  `Moderator: ${Markdown.userMention(modId)}`,
  Markdown.codeBlock(JSON.stringify(config, null, 2), 'json'),
].join('\n\n');
```
