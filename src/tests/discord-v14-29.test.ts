import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import {
  ButtonStyle,
  CollapsibleBuilder,
  CollapsibleItemBuilder,
  ColorPickerBuilder,
  ComponentType,
  InlineButton,
  MenuActionItemBuilder,
  MenuActionItemStyle,
  MessageFlags,
  OverflowMenuBuilder,
  OverflowMenuGroupBuilder,
  SmartContainer,
  ThumbnailSize,
  defineCommand,
  searchGuildMessages,
  setVoiceChannelStatus,
} from '../index.js';
import {
  createMockButtonContext,
  createMockCommandContext,
  createTestClient,
} from '../testing/index.js';

describe('discord.js@14.29.0 & CordCraft Part A + Part B Features', () => {
  test('re-exports Collapsible, OverflowMenu, ColorPicker, and ThumbnailSize from cordcraft', () => {
    assert.strictEqual(typeof CollapsibleBuilder, 'function');
    assert.strictEqual(typeof CollapsibleItemBuilder, 'function');
    assert.strictEqual(typeof OverflowMenuBuilder, 'function');
    assert.strictEqual(typeof OverflowMenuGroupBuilder, 'function');
    assert.strictEqual(typeof MenuActionItemBuilder, 'function');
    assert.strictEqual(MenuActionItemStyle.Default, 1);
    assert.strictEqual(typeof ColorPickerBuilder, 'function');
    assert.strictEqual(ThumbnailSize.Small, 4);
    assert.strictEqual(ThumbnailSize.Medium, 3);
    assert.strictEqual(ThumbnailSize.Large, 1);
  });

  test('SmartContainer supports ThumbnailSize, OverflowMenu accessory (+ inline buttons), and Collapsible items', async () => {
    const client = createTestClient();
    const clicked: string[] = [];

    const card = new SmartContainer(client)
      .setAccentColor(0x5865f2)
      .addHeaderSection('### Profile Card', {
        thumbnailUrl: 'https://cdn.discordapp.com/embed/avatars/0.png',
        thumbnailSize: ThumbnailSize.Small,
      })
      .addHeaderSection('**Quick Actions**', {
        overflowMenu: [
          {
            label: 'Manage',
            items: [
              {
                customId: 'overflow:edit',
                label: 'Edit Profile',
                description: 'Update your bio and banner',
                style: MenuActionItemStyle.Default,
                onClick: async () => {
                  clicked.push('overflow:edit');
                },
              },
            ],
          },
        ],
      })
      .addCollapsible(
        {
          label: 'Advanced Settings',
          description: 'Expand to view details',
          expanded: false,
          text: 'Hidden details inside collapsible.',
          buttons: [
            {
              customId: 'collapsible:reset',
              label: 'Reset',
              style: ButtonStyle.Danger,
              onClick: async () => {
                clicked.push('collapsible:reset');
              },
            },
          ],
        },
      );

    const json = card.toJSON();
    assert.strictEqual(json.type, ComponentType.Container);
    // Section 0: thumbnail with size
    assert.strictEqual((json.components[0] as any).accessory.size, ThumbnailSize.Small);
    // Section 1: overflow menu accessory
    assert.strictEqual((json.components[1] as any).accessory.type, ComponentType.OverflowMenu);
    // Component 2: collapsible
    assert.strictEqual(json.components[2]?.type, ComponentType.Collapsible);
    assert.strictEqual((json.components[2] as any).items[0].label, 'Advanced Settings');

    // Verify validation passes and counts nested components
    const check = card.validate();
    assert.strictEqual(check.valid, true);
    assert.ok(check.componentCount >= 6);

    // Verify inline button inside overflow menu & collapsible routed cleanly through ComponentManager
    await client.components.handleButton(
      createMockButtonContext(client, { customId: 'overflow:edit', isV2Message: true }).interaction,
    );
    await client.components.handleButton(
      createMockButtonContext(client, { customId: 'collapsible:reset', isV2Message: true }).interaction,
    );
    assert.deepStrictEqual(clicked, ['overflow:edit', 'collapsible:reset']);
  });

  test('InlineButton.premium() builds a ButtonStyle.Premium button with skuId', () => {
    const btn = InlineButton.premium('sku_123456789');
    const json = btn.toJSON() as any;
    assert.strictEqual(json.style, ButtonStyle.Premium);
    assert.strictEqual(json.sku_id, 'sku_123456789');
    assert.strictEqual(json.custom_id, undefined);
  });

  test('setVoiceChannelStatus prefers native VoiceChannel#setStatus() when cached', async () => {
    const nativeCalls: string[] = [];
    const restCalls: string[] = [];
    const mockClient: any = {
      channels: {
        cache: new Map([
          [
            'vc-cached',
            {
              setStatus: async (s: string) => {
                nativeCalls.push(s);
              },
            },
          ],
        ]),
      },
      rest: {
        put: async (route: string) => {
          restCalls.push(route);
        },
      },
      logger: { warn: () => {} },
    };

    await setVoiceChannelStatus(mockClient, 'vc-cached', '🎵 Chill Beats');
    assert.deepStrictEqual(nativeCalls, ['🎵 Chill Beats']);
    assert.deepStrictEqual(restCalls, []);

    await setVoiceChannelStatus(mockClient, 'vc-uncached', '🔥 Live');
    assert.deepStrictEqual(restCalls, ['/channels/vc-uncached/voice-status']);
  });

  test('ctx.paginateV2() renders V2 pages with IsComponentsV2 and handles page navigation', async () => {
    const client = createTestClient();
    const { ctx, interaction, recorded } = createMockCommandContext(client);

    const collector = new EventEmitter();
    const editedMessages: any[] = [];
    const origReply = (interaction as any).reply;
    (interaction as any).reply = async (payload: any) => {
      await origReply(payload);
      return {
        createMessageComponentCollector: () => collector,
        edit: async (p: any) => editedMessages.push(p),
      };
    };

    const page1 = new SmartContainer().addText('Page 1');
    const page2 = new SmartContainer().addText('Page 2');

    await ctx.paginateV2([page1, page2], { ephemeral: true });

    assert.strictEqual(recorded.replies.length, 1);
    assert.strictEqual(
      recorded.replies[0].flags,
      MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
    );
    assert.strictEqual(recorded.replies[0].components.length, 2); // Container + Nav ActionRow

    // Simulate clicking "Next"
    const updates: any[] = [];
    collector.emit('collect', {
      customId: 'page_next',
      user: interaction.user,
      update: async (p: any) => updates.push(p),
      reply: async () => {},
    });
    await new Promise((r) => setTimeout(r, 5));

    assert.strictEqual(updates.length, 1);
    assert.strictEqual(updates[0].flags, MessageFlags.IsComponentsV2);
    assert.strictEqual(updates[0].components[0].toJSON().components[0].content, 'Page 2');

    // Simulate timeout end
    collector.emit('end');
    await new Promise((r) => setTimeout(r, 5));
    assert.strictEqual(editedMessages.length, 1);
    assert.strictEqual(editedMessages[0].flags, MessageFlags.IsComponentsV2);
  });

  test('ctx.confirmV2() renders accented V2 ContainerBuilder and resolves true/false cleanly', async () => {
    const client = createTestClient();
    const { ctx, interaction, recorded } = createMockCommandContext(client);

    // Override reply to simulate clicking Confirm inside V2 container
    const origReply = (interaction as any).reply;
    (interaction as any).reply = async (payload: any) => {
      await origReply(payload);
      return {
        awaitMessageComponent: async ({ filter }: any) => {
          const containerJson = payload.components[0].toJSON();
          const row = containerJson.components.find((c: any) => c.type === ComponentType.ActionRow);
          const confirmBtn = row.components[0];
          const fakeBtn: any = {
            customId: confirmBtn.custom_id,
            user: interaction.user,
            update: async (p: any) => recorded.updates.push(p),
            reply: async () => {},
          };
          assert.strictEqual(filter(fakeBtn), true);
          return fakeBtn;
        },
      };
    };

    const result = await ctx.confirmV2({
      title: 'Delete Channel?',
      description: 'This cannot be undone.',
      confirmMessage: 'Deleted!',
    });

    assert.strictEqual(result, true);
    assert.strictEqual(
      recorded.replies[0].flags,
      MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
    );
    assert.strictEqual(recorded.replies[0].components[0].toJSON().type, ComponentType.Container);
    assert.strictEqual(recorded.updates.length, 1);
    assert.strictEqual(recorded.updates[0].flags, MessageFlags.IsComponentsV2);
  });

  test('ctx.askModal() builds V2 LabelBuilder with ColorPickerBuilder and ModalContext reads getColor()', async () => {
    const client = createTestClient();
    const { ctx, interaction, recorded } = createMockCommandContext(client);

    (interaction as any).awaitModalSubmit = async () => ({
      customId: 'theme_modal',
      user: interaction.user,
      member: interaction.member,
      guild: interaction.guild,
      guildId: interaction.guildId,
      deferred: false,
      replied: false,
      fields: {
        getTextInputValue: (id: string) => (id === 'name' ? 'Ocean' : ''),
        getPickedColor: (id: string) => (id === 'accent' ? 0x3498db : null),
      },
      reply: async () => {},
      deferReply: async () => {},
      editReply: async () => {},
      followUp: async () => {},
    });

    const submitted = await ctx.askModal({
      customId: 'theme_modal',
      title: 'Theme Settings',
      textDisplays: ['Choose your server theme below.'],
      labels: [
        {
          label: 'Theme Name',
          description: 'Displayed on your dashboard',
          textInput: { customId: 'name', placeholder: 'Ocean' },
        },
        {
          label: 'Accent Color',
          description: 'Pick a container accent color',
          colorPicker: { customId: 'accent', defaultColor: 0x5865f2 },
        },
      ],
    });

    assert.strictEqual(recorded.modalsShown.length, 1);
    const modalJson = recorded.modalsShown[0].toJSON();
    assert.strictEqual(modalJson.components.length, 3); // 1 TextDisplay + 2 LabelBuilders
    assert.strictEqual(modalJson.components[1].type, ComponentType.Label);
    assert.strictEqual(modalJson.components[2].component.type, ComponentType.ColorPicker);

    assert.ok(submitted);
    assert.strictEqual(submitted!.getText('name'), 'Ocean');
    assert.strictEqual(submitted!.getColor('accent'), 0x3498db);
  });

  test('cacheCooldowns: true stores and enforces cooldowns via client.cache', async () => {
    const client = createTestClient({ cacheCooldowns: true });
    await client.cache.connect();

    let runs = 0;
    client.commands.register(
      defineCommand({
        name: 'daily',
        description: 'Daily reward',
        cooldown: 60,
        run: async (ctx) => {
          runs++;
          await ctx.reply('Claimed!');
        },
      }),
    );

    const first = createMockCommandContext(client, { commandName: 'daily' });
    await client.commands.handleInteraction(first.interaction);
    assert.strictEqual(runs, 1);

    // Verify cooldown key was persisted in client.cache
    const cachedExpiry = await client.cache.get<number>(
      `cc:cooldown:daily:${first.interaction.user.id}`,
    );
    assert.strictEqual(typeof cachedExpiry, 'number');

    // Second invocation within cooldown should be blocked
    const second = createMockCommandContext(client, { commandName: 'daily' });
    await client.commands.handleInteraction(second.interaction);
    assert.strictEqual(runs, 1);
    assert.strictEqual(second.recorded.replies.length, 1);
    assert.strictEqual(second.recorded.replies[0].flags, MessageFlags.Ephemeral);
  });

  test('EventDiffEngine emits voiceChannelStatusUpdate with oldStatus and newStatus', () => {
    const client = createTestClient();
    const events: Array<{ id: string; oldStatus: string | null; newStatus: string | null }> = [];

    client.diffEngine.on('voiceChannelStatusUpdate', (channel, oldStatus, newStatus) => {
      events.push({ id: channel.id, oldStatus, newStatus });
    });

    const mockVoiceChannel: any = { id: 'vc-42', name: 'Lounge' };
    client.diffEngine.diffVoiceChannelStatus(mockVoiceChannel, '🎮 Playing Halo');
    client.diffEngine.diffVoiceChannelStatus(mockVoiceChannel, '🎮 Playing Halo'); // no-op duplicate
    client.diffEngine.diffVoiceChannelStatus(mockVoiceChannel, '🎵 Listening to Music');
    client.diffEngine.diffVoiceChannelStatus(mockVoiceChannel, '');

    assert.deepStrictEqual(events, [
      { id: 'vc-42', oldStatus: null, newStatus: '🎮 Playing Halo' },
      { id: 'vc-42', oldStatus: '🎮 Playing Halo', newStatus: '🎵 Listening to Music' },
      { id: 'vc-42', oldStatus: '🎵 Listening to Music', newStatus: null },
    ]);
  });

  test('searchGuildMessages wraps Guild#searchMessages() cleanly', async () => {
    const capturedQueries: any[] = [];
    const mockGuild: any = {
      searchMessages: async (query: any) => {
        capturedQueries.push(query);
        return {
          totalResults: 2,
          messages: new Map([
            ['m1', { id: 'm1', content: 'hello world' }],
            ['m2', { id: 'm2', content: 'hello again' }],
          ]),
        };
      },
    };

    const res = await searchGuildMessages(mockGuild, {
      content: 'hello',
      authorIds: ['u1'],
      limit: 10,
      sortBy: 'timestamp',
      sortOrder: 'desc',
    });

    assert.strictEqual(capturedQueries.length, 1);
    assert.deepStrictEqual(capturedQueries[0], {
      content: 'hello',
      authors: ['u1'],
      limit: 10,
      sortBy: 'timestamp',
      sortOrder: 'desc',
    });
    assert.strictEqual(res.totalResults, 2);
    assert.strictEqual(res.messages.length, 2);
    assert.strictEqual((res.messages[0] as any).id, 'm1');
  });
});
