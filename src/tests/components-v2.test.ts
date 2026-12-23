import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ButtonBuilder,
  ButtonStyle,
  ComponentType,
  ContainerBuilder,
  FileBuilder,
  LabelBuilder,
  MediaGalleryBuilder,
  MediaGalleryItemBuilder,
  MessageFlags,
  SectionBuilder,
  SeparatorBuilder,
  SeparatorSpacingSize,
  SmartContainer,
  StringSelectMenuBuilder,
  StringSelectMenuOptionBuilder,
  TextDisplayBuilder,
  ThumbnailBuilder,
  buildMessageFlags,
  clearVoiceChannelStatus,
  defineButton,
  defineSelectMenu,
  setVoiceChannelStatus,
} from '../index.js';
import {
  createMockButtonContext,
  createMockCommandContext,
  createMockModalContext,
  createMockSelectMenuContext,
  createTestClient,
} from '../testing/index.js';

describe('Discord Components V2 Support', () => {
  test('re-exports all 10 Components V2 builders and SeparatorSpacingSize from cordcraft', () => {
    assert.strictEqual(typeof ContainerBuilder, 'function');
    assert.strictEqual(typeof SectionBuilder, 'function');
    assert.strictEqual(typeof TextDisplayBuilder, 'function');
    assert.strictEqual(typeof ThumbnailBuilder, 'function');
    assert.strictEqual(typeof SeparatorBuilder, 'function');
    assert.strictEqual(typeof MediaGalleryBuilder, 'function');
    assert.strictEqual(typeof MediaGalleryItemBuilder, 'function');
    assert.strictEqual(typeof FileBuilder, 'function');
    assert.strictEqual(typeof LabelBuilder, 'function');
    assert.strictEqual(typeof SeparatorSpacingSize, 'object');
    assert.strictEqual(SeparatorSpacingSize.Small, 1);
    assert.strictEqual(SeparatorSpacingSize.Large, 2);
  });

  test('Context uses bitwise MessageFlags.Ephemeral instead of deprecated { ephemeral }', async () => {
    const client = createTestClient();
    const { ctx, recorded } = createMockCommandContext(client);

    await ctx.replyError('Oops', 'Something failed', true);
    assert.strictEqual(recorded.replies.length, 1);
    assert.strictEqual('ephemeral' in recorded.replies[0], false);
    assert.strictEqual(recorded.replies[0].flags, MessageFlags.Ephemeral);

    const { ctx: ctx2, recorded: rec2 } = createMockCommandContext(client);
    await ctx2.deferReply(true);
    assert.strictEqual('ephemeral' in rec2.replies[0], false);
    assert.strictEqual(rec2.replies[0].flags, MessageFlags.Ephemeral);

    const { ctx: ctx3, recorded: rec3 } = createMockCommandContext(client);
    await ctx3.deferReply(false);
    assert.strictEqual('ephemeral' in rec3.replies[0], false);
    assert.strictEqual(rec3.replies[0].flags, undefined);
  });

  test('buildMessageFlags combines IsComponentsV2 and Ephemeral bitwise flags cleanly', () => {
    assert.strictEqual(buildMessageFlags({ v2: true }), MessageFlags.IsComponentsV2);
    assert.strictEqual(buildMessageFlags({ ephemeral: true }), MessageFlags.Ephemeral);
    assert.strictEqual(
      buildMessageFlags({ v2: true, ephemeral: true }),
      MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
    );
    assert.strictEqual(buildMessageFlags({}), undefined);
  });

  test('replyV2, editReplyV2, followUpV2, and updateV2 set IsComponentsV2 (+ Ephemeral) without content/embeds', async () => {
    const client = createTestClient();
    const card = new SmartContainer(client)
      .setAccentColor(0xf4c44e)
      .addText('### Hello V2');

    // CommandContext: replyV2 (public + ephemeral), editReplyV2, followUpV2
    const { ctx, recorded } = createMockCommandContext(client);
    await ctx.replyV2([card], { ephemeral: true });
    assert.strictEqual(
      recorded.replies[0].flags,
      MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
    );
    assert.strictEqual('content' in recorded.replies[0], false);
    assert.strictEqual('embeds' in recorded.replies[0], false);
    assert.strictEqual(recorded.replies[0].components[0].toJSON().type, ComponentType.Container);

    await ctx.editReplyV2([card]);
    assert.strictEqual(recorded.edits[0].flags, MessageFlags.IsComponentsV2);
    assert.strictEqual('embeds' in recorded.edits[0], false);

    await ctx.followUpV2([card], { ephemeral: false });
    assert.strictEqual(recorded.followUps[0].flags, MessageFlags.IsComponentsV2);

    // ButtonContext: updateV2
    const { ctx: btnCtx, recorded: btnRec } = createMockButtonContext(client, {
      customId: 'panel:refresh',
      isV2Message: true,
    });
    await btnCtx.updateV2([card]);
    assert.strictEqual(btnRec.updates.length, 1);
    assert.strictEqual(btnRec.updates[0].flags, MessageFlags.IsComponentsV2);
    assert.strictEqual('embeds' in btnRec.updates[0], false);

    // SelectMenuContext: updateV2
    const { ctx: selCtx, recorded: selRec } = createMockSelectMenuContext(client, {
      customId: 'panel:select',
      values: ['opt1'],
      isV2Message: true,
    });
    await selCtx.updateV2([card]);
    assert.strictEqual(selRec.updates.length, 1);
    assert.strictEqual(selRec.updates[0].flags, MessageFlags.IsComponentsV2);

    // ModalContext: replyV2
    const { ctx: modCtx, recorded: modRec } = createMockModalContext(client, {
      customId: 'panel:modal',
    });
    await modCtx.replyV2([card], { ephemeral: true });
    assert.strictEqual(
      modRec.replies[0].flags,
      MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
    );
  });

  test('replyError/replySuccess after replyV2 sends ephemeral followUp instead of illegal embeds editReply', async () => {
    const client = createTestClient();
    const { ctx, recorded } = createMockCommandContext(client);

    const card = new SmartContainer().addText('Dashboard');
    await ctx.replyV2([card]);
    await ctx.replyError('Action Failed', 'Cannot edit V2 with embeds');

    // Must NOT have called editReply with embeds
    assert.strictEqual(recorded.edits.length, 0);
    // Must have sent an ephemeral followUp instead
    assert.strictEqual(recorded.followUps.length, 1);
    assert.strictEqual(recorded.followUps[0].flags, MessageFlags.Ephemeral);
    assert.strictEqual(recorded.followUps[0].embeds.length, 1);
  });

  test('SmartContainer serializes sections, thumbnails, dividers, selects, buttons, gallery, and files accurately', () => {
    const client = createTestClient();

    const settingsSelect = new StringSelectMenuBuilder()
      .setCustomId('tempvoice:settings')
      .setPlaceholder('Channel Settings')
      .addOptions(
        new StringSelectMenuOptionBuilder().setLabel('Rename').setValue('rename'),
        new StringSelectMenuOptionBuilder().setLabel('User Limit').setValue('limit'),
      );

    const loadBtn = new ButtonBuilder()
      .setCustomId('tempvoice:load')
      .setLabel('Load')
      .setStyle(ButtonStyle.Secondary);
    const claimBtn = new ButtonBuilder()
      .setCustomId('tempvoice:claim')
      .setLabel('Claim')
      .setStyle(ButtonStyle.Primary);

    const card = new SmartContainer(client)
      .setAccentColor(0xf4c44e)
      .addHeaderSection(
        '### ⚙️ Temp Voice Panel\nControl your room using the menus below.',
        { thumbnailUrl: 'https://cdn.discordapp.com/embed/avatars/0.png' },
      )
      .addDivider(SeparatorSpacingSize.Small)
      .addText('**Channel Settings**')
      .addTextIf(false, 'Should not appear')
      .addTextIf(true, 'Conditional info')
      .addSelectRow(settingsSelect)
      .addSpacer(SeparatorSpacingSize.Large)
      .addButtonRow(loadBtn, claimBtn)
      .addMediaGallery({ url: 'https://cdn.discordapp.com/embed/avatars/1.png', description: 'Preview' })
      .addFile('attachment://transcript.txt');

    const validation = card.validate();
    assert.strictEqual(validation.valid, true);
    assert.ok(validation.componentCount > 0 && validation.componentCount <= 40);
    assert.ok(validation.textLength > 0 && validation.textLength <= 4000);

    const json = card.toJSON();
    assert.strictEqual(json.type, ComponentType.Container);
    assert.strictEqual(json.accent_color, 0xf4c44e);
    assert.strictEqual(json.components[0]?.type, ComponentType.Section);
    assert.strictEqual((json.components[0] as any).accessory?.type, ComponentType.Thumbnail);
    assert.strictEqual(json.components[1]?.type, ComponentType.Separator);
    assert.strictEqual((json.components[1] as any).divider, true);
    assert.strictEqual(json.components[2]?.type, ComponentType.TextDisplay);
    assert.strictEqual((json.components[2] as any).content, '**Channel Settings**');
    assert.strictEqual((json.components[3] as any).content, 'Conditional info');
    assert.strictEqual(json.components[4]?.type, ComponentType.ActionRow);
    assert.strictEqual(json.components[5]?.type, ComponentType.Separator);
    assert.strictEqual((json.components[5] as any).divider, false);
    assert.strictEqual(json.components[6]?.type, ComponentType.ActionRow);
    assert.strictEqual(json.components[7]?.type, ComponentType.MediaGallery);
    assert.strictEqual(json.components[8]?.type, ComponentType.File);
  });

  test('SmartContainer.validate() flags payloads exceeding 40 components or 4,000 text characters', () => {
    const client = createTestClient();

    // > 4,000 characters across multiple TextDisplay nodes
    const hugeText = new SmartContainer(client)
      .addText('a'.repeat(2500))
      .addText('b'.repeat(2500));
    const textCheck = hugeText.validate();
    assert.strictEqual(textCheck.valid, false);
    assert.strictEqual(textCheck.textLength, 5000);
    assert.ok(textCheck.warnings.some((w) => w.includes('4000')));

    // > 40 components
    const manyComponents = new SmartContainer(client);
    for (let i = 0; i < 42; i++) {
      manyComponents.addText(`Line ${i}`);
    }
    const countCheck = manyComponents.validate();
    assert.strictEqual(countCheck.valid, false);
    assert.ok(countCheck.warnings.some((w) => w.includes('40')));
  });

  test('ComponentManager routes buttons and select menus nested inside SmartContainer & SectionBuilder accessories', async () => {
    const client = createTestClient();
    const events: string[] = [];

    // 1. Declarative parameterized handlers (defineButton + defineSelectMenu)
    client.components.registerButton(
      defineButton('tv:claim:{channelId}', async (ctx) => {
        events.push(`claim:${ctx.params.channelId}`);
      }),
    );
    client.components.registerSelectMenu(
      defineSelectMenu('tv:perm:{channelId}', async (ctx) => {
        events.push(`perm:${ctx.params.channelId}:${ctx.values.join(',')}`);
      }),
    );

    // 2. Inline handlers nested inside SmartContainer (both section button accessory & action row)
    const card = new SmartContainer(client)
      .addHeaderSection('### Room Controls', {
        button: {
          customId: 'tv:inline:accessory',
          label: 'Rename',
          style: ButtonStyle.Secondary,
          onClick: async () => {
            events.push('inline:accessory');
          },
        },
      })
      .addSelectRow({
        customId: 'tv:inline:select',
        placeholder: 'Pick mode',
        options: [{ label: 'Locked', value: 'locked' }],
        onSelect: async (ctx) => {
          events.push(`inline:select:${ctx.values[0]}`);
        },
      })
      .addButtonRow(
        new ButtonBuilder()
          .setCustomId('tv:claim:999888')
          .setLabel('Claim')
          .setStyle(ButtonStyle.Primary),
      );

    // Serialize to make sure structure is valid
    const json = card.toJSON();
    assert.strictEqual(json.type, ComponentType.Container);

    // Simulate interactions arriving from each nested component
    const claimBtn = createMockButtonContext(client, {
      customId: 'tv:claim:999888',
      isV2Message: true,
    });
    await client.components.handleButton(claimBtn.interaction);

    const permSel = createMockSelectMenuContext(client, {
      customId: 'tv:perm:999888',
      values: ['lock', 'hide'],
      isV2Message: true,
    });
    await client.components.handleSelectMenu(permSel.interaction);

    const accBtn = createMockButtonContext(client, {
      customId: 'tv:inline:accessory',
      isV2Message: true,
    });
    await client.components.handleButton(accBtn.interaction);

    const inlineSel = createMockSelectMenuContext(client, {
      customId: 'tv:inline:select',
      values: ['locked'],
      isV2Message: true,
    });
    await client.components.handleSelectMenu(inlineSel.interaction);

    assert.deepStrictEqual(events, [
      'claim:999888',
      'perm:999888:lock,hide',
      'inline:accessory',
      'inline:select:locked',
    ]);
  });

  test('setVoiceChannelStatus & clearVoiceChannelStatus send PUT /channels/{id}/voice-status and truncate >500 chars', async () => {
    const calls: Array<{ route: string; body: any }> = [];
    const mockClient: any = {
      rest: {
        put: async (route: string, opts: { body: any }) => {
          calls.push({ route, body: opts.body });
        },
      },
      logger: { warn: () => {} },
    };

    await setVoiceChannelStatus(mockClient, 'vc-123', '🎮 Playing Valorant');
    assert.deepStrictEqual(calls[0], {
      route: '/channels/vc-123/voice-status',
      body: { status: '🎮 Playing Valorant' },
    });

    await clearVoiceChannelStatus(mockClient, 'vc-123');
    assert.deepStrictEqual(calls[1], {
      route: '/channels/vc-123/voice-status',
      body: { status: '' },
    });

    await setVoiceChannelStatus(mockClient, 'vc-123', 'x'.repeat(600));
    assert.strictEqual(calls[2]!.body.status.length, 500);
  });
});
