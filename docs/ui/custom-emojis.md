# ✨ Custom Framework Emojis

Customize every built-in emoji used across CordCraft — embeds (`CustomEmbed`, `SmartEmbed`), paginator buttons (`⏮️ ◀️ ▶️ ⏭️`), and `ctx.confirm()` buttons — using either standard Unicode emojis or **custom Discord emojis** (`'<:name:id>'`, `'<a:name:id>'`, or `{ id, name, animated }`).

```typescript
import { BotClient } from 'cordcraft';

const client = new BotClient({
  emojis: {
    success: '<:luma_ok:123456789012345678>',
    error: '<:luma_err:234567890123456789>',
    warning: '<:luma_warn:345678901234567890>',
    info: '<:luma_info:456789012345678901>',
    firstPage: '<:first:567890123456789012>',
    prevPage: '<:prev:678901234567890123>',
    nextPage: '<:next:789012345678901234>',
    lastPage: '<:last:890123456789012345>',
    confirm: '<:yes:901234567890123456>',
    cancel: '<a:no:912345678901234567>',
  },
});

// Update at runtime or override per call:
client.setEmojis({ success: '✨' });
await ctx.paginate(pages, { emojis: { prevPage: '⬅️', nextPage: '➡️' } });
await ctx.confirm({ description: 'Delete?', confirmEmoji: '<:trash:123456789>' });
```
