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
  ThumbnailSize,
  SeparatorBuilder,
  SeparatorSpacingSize,
  MediaGalleryBuilder,
  MediaGalleryItemBuilder,
  FileBuilder,
  LabelBuilder,
  CollapsibleBuilder,
  CollapsibleItemBuilder,
  OverflowMenuBuilder,
  OverflowMenuGroupBuilder,
  ColorPickerBuilder,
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
- `.addHeaderSection(markdown, { thumbnailUrl, thumbnailSize?, button?, overflowMenu? })`
- `.addSection(sectionBuilder)`
- `.addCollapsible(...items)` — expandable `CollapsibleBuilder` accordion sections (discord.js 14.29+)
- `.addDivider(spacing?, divider?)` / `.addSpacer(spacing?)`
- `.addButtonRow(...buttons)` — accepts `ButtonBuilder` or `InlineButtonOptions` (including `InlineButton.premium(skuId)`)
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

## 4. V2 Paginator, V2 Confirm & V2 Modals (`LabelBuilder` + `ColorPickerBuilder`)

```typescript
// Paginate SmartContainer / ContainerBuilder pages
await ctx.paginateV2([page1, page2, page3], { ephemeral: false });

// Components V2 confirmation card
const ok = await ctx.confirmV2({
  title: 'Delete Voice Room?',
  description: 'All connected members will be moved out.',
  confirmMessage: 'Room deleted.',
});

// Modern V2 Modal with LabelBuilder + ColorPickerBuilder (discord.js 14.29+)
const submitted = await ctx.askModal({
  title: 'Server Theme',
  textDisplays: ['Customize your dashboard appearance below.'],
  labels: [
    {
      label: 'Theme Name',
      description: 'Shown on your embed headers',
      textInput: { customId: 'name', placeholder: 'Midnight' },
    },
    {
      label: 'Accent Color',
      description: 'Pick a container accent color',
      colorPicker: { customId: 'accent', defaultColor: 0x5865f2 },
    },
  ],
});

if (submitted) {
  const name = submitted.getText('name');
  const color = submitted.getColor('accent'); // number | null
}
```

---

## 5. Voice Channel Status & Guild Message Search (`discord.js@14.29.0`)

```typescript
import {
  setVoiceChannelStatus,
  clearVoiceChannelStatus,
  searchGuildMessages,
} from 'cordcraft';

// Uses native VoiceChannel#setStatus() when cached, REST fallback when uncached
await setVoiceChannelStatus(client, voiceChannelId, '🎮 Playing Valorant');
await clearVoiceChannelStatus(client, voiceChannelId);

// Listen for voice channel status diffs via EventDiffEngine
client.diffEngine.on('voiceChannelStatusUpdate', (channel, oldStatus, newStatus) => {
  client.logger.info(`${channel.name}: "${oldStatus}" -> "${newStatus}"`);
});

// Typed Guild#searchMessages() helper
const { totalResults, messages } = await searchGuildMessages(guild, {
  content: 'scam link',
  limit: 25,
  sortBy: 'timestamp',
  sortOrder: 'desc',
});
```
