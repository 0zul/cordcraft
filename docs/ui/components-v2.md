# 🧩 Discord Components V2

CordCraft provides first-class support for **Discord Components V2** (`MessageFlags.IsComponentsV2`) — including re-exported `discord.js` v14.28+ V2 builders & types, V2-safe interaction context helpers (`replyV2`, `editReplyV2`, `followUpV2`, `updateV2`), bitwise `MessageFlags` handling with zero `{ ephemeral }` deprecation warnings, the fluent `SmartContainer` builder, and a Voice Channel Status helper.

---

## 1. Re-Exported Builders & Types

Import all Components V2 builders directly from `cordcraft` (no dual `discord.js` import needed):

```typescript
import {
  ContainerBuilder,
  SectionBuilder,
  TextDisplayBuilder,
  ThumbnailBuilder,
  SeparatorBuilder,
  SeparatorSpacingSize,
  MediaGalleryBuilder,
  MediaGalleryItemBuilder,
  FileBuilder,
  LabelBuilder,
  MessageFlags,
  SmartContainer,
} from 'cordcraft';
```

All corresponding TypeScript types (`TopLevelComponentData`, `MessageActionRowComponentBuilder`, `AnyComponentV2`, `APIContainerComponent`, `APISectionComponent`, `APITextDisplayComponent`, `APIThumbnailComponent`, `APISeparatorComponent`, `APIMediaGalleryComponent`, `APIFileComponent`) are also exported from `cordcraft`.

---

## 2. `SmartContainer` Fluent V2 Builder

`SmartContainer` wraps `ContainerBuilder` with a chainable API, optional `InlineButton` / `InlineSelectMenu` auto-registration, and dev-time validation against Discord's V2 limits (max **40 components**, max **4,000 TextDisplay characters**).

```typescript
import {
  ButtonBuilder,
  ButtonStyle,
  SeparatorSpacingSize,
  SmartContainer,
  StringSelectMenuBuilder,
  StringSelectMenuOptionBuilder,
} from 'cordcraft';

const settingsSelect = new StringSelectMenuBuilder()
  .setCustomId('tempvoice:settings')
  .setPlaceholder('Channel Settings')
  .addOptions(
    new StringSelectMenuOptionBuilder().setLabel('Rename').setValue('rename'),
    new StringSelectMenuOptionBuilder().setLabel('User Limit').setValue('limit'),
  );

const card = new SmartContainer(ctx.client)
  .setAccentColor(0xf4c44e)
  .addHeaderSection(
    '### ⚙️ Welcome to your temporary voice channel\nControl your room using the menus below.',
    { thumbnailUrl: ctx.client.user.displayAvatarURL() },
  )
  .addDivider(SeparatorSpacingSize.Small)
  .addText('**Channel Settings**')
  .addSelectRow(settingsSelect)
  .addDivider()
  .addButtonRow(
    new ButtonBuilder().setCustomId('tv:claim:123').setLabel('Claim').setStyle(ButtonStyle.Primary),
    // Inline button auto-registered with ComponentManager!
    {
      label: 'Refresh',
      style: ButtonStyle.Secondary,
      onClick: async (btnCtx) => {
        await btnCtx.updateV2([card]);
      },
    },
  );

await ctx.replyV2([card], { ephemeral: false });
```

### Available Methods
- `.setAccentColor(color)` / `.setSpoiler(spoiler?)`
- `.addText(markdown)` / `.addTextIf(condition, markdown)`
- `.addHeaderSection(markdown, { thumbnailUrl | button })`
- `.addSection(sectionBuilder)`
- `.addDivider(spacing?, divider?)` / `.addSpacer(spacing?)`
- `.addButtonRow(...buttons)` — accepts `ButtonBuilder` or `InlineButtonOptions`
- `.addSelectRow(select)` — accepts any SelectMenuBuilder or `InlineSelectMenuOptions`
- `.addActionRow(row)`
- `.addMediaGallery(...items)` / `.addFile(url, { spoiler? })`
- `.validate()` — returns `{ valid, componentCount, textLength, warnings }`
- `.toContainer()` / `.toJSON()`

---

## 3. V2 Response Helpers on Interaction Contexts

Available across `CommandContext`, `ButtonContext`, `SelectMenuContext`, `ModalContext`, `UserCommandContext`, and `MessageCommandContext` (plus `replyV2` on `PrefixCommandContext`):

```typescript
// Public V2 reply (flags: MessageFlags.IsComponentsV2)
await ctx.replyV2([card]);

// Ephemeral V2 reply (flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral)
await ctx.replyV2([card], { ephemeral: true });

// Edit an existing V2 reply
await ctx.editReplyV2([updatedCard]);

// Send a V2 follow-up
await ctx.followUpV2([card], { ephemeral: true });

// Update a V2 message in-place (on ButtonContext & SelectMenuContext)
await btnCtx.updateV2([updatedCard]);
```

### V2-Safe Status Helpers
All `deferReply`, `replySuccess`, `replyError`, `replyWarning`, and `replyInfo` methods use bitwise `MessageFlags.Ephemeral` (zero `{ ephemeral }` deprecation warnings).  
If `replyError` / `replySuccess` / `replyWarning` / `replyInfo` is called **after** a V2 reply or on a V2 component interaction, CordCraft automatically sends an ephemeral `followUp` instead of an illegal `editReply({ embeds })` (avoiding Discord API error `50035`).

---

## 4. Voice Channel Status Helper

Set or clear a Discord Voice Channel's status message (`PUT /channels/{channelId}/voice-status`):

```typescript
import { setVoiceChannelStatus, clearVoiceChannelStatus } from 'cordcraft';

await setVoiceChannelStatus(client, voiceChannelId, '🎮 Playing Valorant');
await clearVoiceChannelStatus(client, voiceChannelId);
```
