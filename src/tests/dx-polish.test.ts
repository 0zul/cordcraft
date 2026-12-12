import { describe, test, afterEach } from 'node:test';
import * as assert from 'node:assert';
import {
  ApplicationCommandOptionType,
  configureEmojis,
  createMockButtonContext,
  createMockCommandContext,
  createTestClient,
  CustomEmbed,
  DatabaseManager,
  defineButton,
  defineCommand,
  defineMessageCommand,
  definePrefixCommand,
  defineUserCommand,
  formatTextEmoji,
  resetFrameworkEmojis,
  resolveButtonEmoji,
  SmartEmbed,
  type Migration,
} from '../index.js';

describe('Customizable Framework Emojis', () => {
  afterEach(() => {
    resetFrameworkEmojis();
  });

  test('resolveButtonEmoji and formatTextEmoji handle Unicode, custom <:name:id>, animated <a:name:id>, and objects', () => {
    assert.strictEqual(resolveButtonEmoji('◀️'), '◀️');
    assert.deepStrictEqual(resolveButtonEmoji('<:prev:123456789012345678>'), {
      animated: false,
      name: 'prev',
      id: '123456789012345678',
    });
    assert.deepStrictEqual(resolveButtonEmoji('<a:sparkle:987654321098765432>'), {
      animated: true,
      name: 'sparkle',
      id: '987654321098765432',
    });

    assert.strictEqual(
      formatTextEmoji({ id: '111', name: 'check', animated: false }),
      '<:check:111>',
    );
    assert.strictEqual(
      formatTextEmoji({ id: '222', name: 'glow', animated: true }),
      '<a:glow:222>',
    );
  });

  test('configureEmojis and BotClient({ emojis }) customize CustomEmbed, SmartEmbed, and ctx.confirm buttons', async () => {
    const client = createTestClient({
      emojis: {
        success: '<:luma_ok:111111111111111111>',
        error: '<:luma_err:222222222222222222>',
        confirm: '<:luma_yes:333333333333333333>',
        cancel: '<a:luma_no:444444444444444444>',
      },
    });

    const okEmbed = CustomEmbed.success('Saved', 'All done').toJSON();
    assert.strictEqual(okEmbed.title, '<:luma_ok:111111111111111111> Saved');

    const smartErr = SmartEmbed.error('Failed').toJSON();
    assert.strictEqual(smartErr.title, '<:luma_err:222222222222222222> Failed');

    // Confirm prompt should attach custom emojis to both buttons
    const { ctx, recorded } = createMockCommandContext(client, {
      simulateConfirm: 'confirm',
    });
    const accepted = await ctx.confirm('Proceed?');
    assert.strictEqual(accepted, true);

    const rowJson = recorded.replies[0].components[0].toJSON();
    assert.deepStrictEqual(rowJson.components[0].emoji, {
      animated: false,
      name: 'luma_yes',
      id: '333333333333333333',
    });
    assert.deepStrictEqual(rowJson.components[1].emoji, {
      animated: true,
      name: 'luma_no',
      id: '444444444444444444',
    });

    // Reset restores defaults
    configureEmojis({ success: '✨' });
    assert.strictEqual(CustomEmbed.success('Hi').toJSON().title, '✨ Hi');
    resetFrameworkEmojis();
    assert.strictEqual(CustomEmbed.success('Hi').toJSON().title, '✅ Hi');
  });
});

describe('Global Error Boundary (client.onError)', () => {
  test('intercepts slash command errors and suppresses default reply when returning true', async () => {
    const client = createTestClient();
    const seen: { source: string; name?: string; message: string }[] = [];

    class CustomDomainError extends Error {}

    const unsub = client.onError(async ({ error, source, name, ctx }) => {
      seen.push({
        source,
        name,
        message: error instanceof Error ? error.message : String(error),
      });
      if (error instanceof CustomDomainError) {
        await ctx.replyWarning('Custom Handled', error.message, true);
        return true; // suppress default generic error reply
      }
      return false;
    });

    client.commands.register(
      defineCommand({
        name: 'buy',
        description: 'Buy an item',
        run: async () => {
          throw new CustomDomainError('Not enough Luma Coins!');
        },
      }),
    );

    const { interaction, recorded } = createMockCommandContext(client, { commandName: 'buy' });
    await client.commands.handleInteraction(interaction);

    assert.strictEqual(seen.length, 1);
    assert.strictEqual(seen[0]?.source, 'slash');
    assert.strictEqual(seen[0]?.name, 'buy');
    assert.strictEqual(recorded.replies.length, 1);
    assert.ok(recorded.lastReply.embeds[0].toJSON().title.includes('Custom Handled'));

    // Unsubscribe works cleanly
    unsub();
    assert.strictEqual(client.errors.size, 0);
  });

  test('intercepts button component errors', async () => {
    const client = createTestClient();
    let capturedSource = '';

    client.onError(async ({ source, ctx }) => {
      capturedSource = source;
      await ctx.replyError('Button Failed', 'Handled globally');
      return true;
    });

    client.components.registerButton(
      defineButton('boom', async () => {
        throw new Error('Kaboom');
      }),
    );

    const { interaction, recorded } = createMockButtonContext(client, { customId: 'boom' });
    await client.components.handleButton(interaction);

    assert.strictEqual(capturedSource, 'button');
    assert.strictEqual(recorded.replies.length, 1);
    assert.ok(recorded.lastReply.embeds[0].toJSON().title.includes('Button Failed'));
  });
});

describe('Lightweight Database Migration Runner', () => {
  test('runs pending migrations, skips applied ones, supports Multi-DB, and rolls back', async () => {
    const db = new DatabaseManager({
      default: 'main',
      connections: {
        main: { driver: 'sqlite', filename: ':memory:' },
        analytics: { driver: 'sqlite', filename: ':memory:' },
      },
    });
    await db.connect();

    const migrations: Migration[] = [
      {
        id: '001_init_settings',
        description: 'Seed default guild config',
        connection: 'main',
        up: async (conn) => {
          await conn.getKeyValueStore<string>('settings').set('currency', 'Luma Coins');
        },
        down: async (conn) => {
          await conn.getKeyValueStore<string>('settings').delete('currency');
        },
      },
      {
        id: '002_init_analytics',
        description: 'Seed analytics counter',
        connection: 'analytics',
        up: async (conn) => {
          await conn.getKeyValueStore<number>('stats').set('version', 1);
        },
        down: async (conn) => {
          await conn.getKeyValueStore<number>('stats').delete('version');
        },
      },
    ];

    // First run applies both
    const first = await db.migrate(migrations);
    assert.deepStrictEqual(first.applied, ['001_init_settings', '002_init_analytics']);
    assert.deepStrictEqual(first.skipped, []);
    assert.strictEqual(
      await db.use('main').getKeyValueStore<string>('settings').get('currency'),
      'Luma Coins',
    );
    assert.strictEqual(
      await db.use('analytics').getKeyValueStore<number>('stats').get('version'),
      1,
    );

    // Second run skips both
    const second = await db.migrate(migrations);
    assert.deepStrictEqual(second.applied, []);
    assert.deepStrictEqual(second.skipped, ['001_init_settings', '002_init_analytics']);

    // Check applied records per connection
    const mainApplied = await db.getAppliedMigrations('main');
    assert.strictEqual(mainApplied.length, 1);
    assert.strictEqual(mainApplied[0]?.id, '001_init_settings');

    // Roll back last 1 migration (002_init_analytics)
    const rolled = await db.rollbackMigrations(migrations, 1);
    assert.deepStrictEqual(rolled.rolledBack, ['002_init_analytics']);
    assert.strictEqual(
      await db.use('analytics').getKeyValueStore<number>('stats').get('version'),
      null,
    );

    // Re-running migrate only re-applies 002
    const third = await db.migrate(migrations);
    assert.deepStrictEqual(third.applied, ['002_init_analytics']);
    assert.deepStrictEqual(third.skipped, ['001_init_settings']);

    await db.disconnect();
  });
});

describe('Command Catalog / Help Introspection', () => {
  test('groups slash, prefix, and context menu commands by category and filters ownerOnly', () => {
    const client = createTestClient();

    client.commands.register(
      defineCommand({
        name: 'ban',
        description: 'Ban a user',
        category: 'Moderation',
        cooldown: 5,
        options: [
          {
            name: 'user',
            description: 'Target user',
            type: ApplicationCommandOptionType.User,
            required: true,
          },
        ],
        run: async () => {},
      }),
    );

    client.commands.register(
      defineCommand({
        name: 'eval',
        description: 'Owner eval',
        category: 'Developer',
        ownerOnly: true,
        run: async () => {},
      }),
    );

    client.commands.register(
      definePrefixCommand({
        name: 'ping',
        aliases: ['p'],
        description: 'Check latency',
        category: 'Utility',
        usage: '[verbose]',
        run: async () => {},
      }),
    );

    client.commands.register(
      defineUserCommand({
        name: 'Inspect User',
        category: 'Moderation',
        run: async () => {},
      }),
    );

    client.commands.register(
      defineMessageCommand({
        name: 'Bookmark',
        category: 'Utility',
        run: async () => {},
      }),
    );

    // Default catalog excludes ownerOnly
    const publicCatalog = client.commands.getCatalog();
    assert.strictEqual(publicCatalog.total, 4);
    assert.strictEqual(publicCatalog.categories.Moderation?.length, 2);
    assert.strictEqual(publicCatalog.categories.Utility?.length, 2);
    assert.strictEqual(publicCatalog.categories.Developer, undefined);

    // Include ownerOnly
    const fullCatalog = client.commands.getCatalog({ includeOwnerOnly: true });
    assert.strictEqual(fullCatalog.total, 5);
    assert.strictEqual(fullCatalog.categories.Developer?.length, 1);

    // Filter by category and kind
    const modSlash = client.commands.getCatalog({ category: 'moderation', kinds: ['slash'] });
    assert.strictEqual(modSlash.total, 1);
    assert.strictEqual(modSlash.all[0]?.name, 'ban');
    assert.strictEqual(modSlash.all[0]?.options?.[0]?.name, 'user');
  });
});
