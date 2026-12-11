import { describe, test } from 'node:test';
import * as assert from 'node:assert';
import {
  createTestClient,
  defineGuard,
  definePrefixCommand,
  parsePrefixArgs,
} from '../index.js';

function createMockMessage(content: string, overrides: Record<string, any> = {}) {
  const replies: any[] = [];
  const reactions: string[] = [];

  const message: any = {
    id: `msg_${Date.now()}`,
    content,
    author: {
      id: overrides.userId ?? '100000000000000001',
      username: 'Alice',
      tag: 'Alice#0001',
      bot: overrides.bot ?? false,
    },
    guild: overrides.guild === undefined ? { id: '200000000000000001', name: 'TestGuild' } : overrides.guild,
    guildId: overrides.guild === null ? null : overrides.guildId ?? '200000000000000001',
    member: overrides.guild === null ? null : { id: overrides.userId ?? '100000000000000001', permissions: { missing: () => [] } },
    channel: { id: '300000000000000001' },
    channelId: '300000000000000001',
    mentions: {
      users: new Map(),
      members: new Map(),
      roles: new Map(),
      channels: new Map(),
    },
    reply: async (payload: any) => {
      replies.push(payload);
      return payload;
    },
    react: async (emoji: string) => {
      reactions.push(emoji);
    },
    ...overrides,
  };

  return { message, replies, reactions };
}

describe('Prefix-Based Commands', () => {
  test('parsePrefixArgs: splits whitespace and preserves quoted phrases', () => {
    assert.deepStrictEqual(parsePrefixArgs('hello world'), ['hello', 'world']);
    assert.deepStrictEqual(parsePrefixArgs('@user "spamming links" 7d'), [
      '@user',
      'spamming links',
      '7d',
    ]);
    assert.deepStrictEqual(parsePrefixArgs("single 'quoted phrase' end"), [
      'single',
      'quoted phrase',
      'end',
    ]);
  });

  test('registers, resolves aliases, executes with parsed args, and unregisters cleanly', async () => {
    const client = createTestClient({ prefix: '!' });

    let capturedArgs: string[] = [];
    let capturedRaw = '';
    let capturedNum: number | null = null;

    const banCmd = definePrefixCommand({
      name: 'ban',
      aliases: ['b', 'yeet'],
      description: 'Ban a user',
      run: async (ctx) => {
        capturedArgs = ctx.args;
        capturedRaw = ctx.rawArgs;
        capturedNum = ctx.getNumberArg(2);
        await ctx.replySuccess('Banned', `Target: ${ctx.getArg(0)} | Reason: ${ctx.getArg(1)}`);
      },
    });

    client.commands.register(banCmd);
    assert.ok(client.commands.getPrefixCommand('ban'));
    assert.ok(client.commands.getPrefixCommand('yeet'));
    // Must not appear in slash commands list
    assert.strictEqual(client.commands.get('ban'), undefined);

    const { message, replies } = createMockMessage('!yeet @baduser "breaking rules" 7');
    await client.commands.handleMessage(message);

    assert.deepStrictEqual(capturedArgs, ['@baduser', 'breaking rules', '7']);
    assert.strictEqual(capturedRaw, '@baduser "breaking rules" 7');
    assert.strictEqual(capturedNum, 7);
    assert.strictEqual(replies.length, 1);
    assert.ok(replies[0].embeds[0].toJSON().description.includes('breaking rules'));

    // Unregister clears command and aliases
    assert.strictEqual(client.commands.unregister('ban', 'prefix'), true);
    assert.strictEqual(client.commands.getPrefixCommand('ban'), undefined);
    assert.strictEqual(client.commands.getPrefixCommand('yeet'), undefined);
  });

  test('supports dynamic per-guild prefix resolver from database and mention prefix', async () => {
    const client = createTestClient({
      prefix: async (msg, c) => {
        if (!msg.guildId) return '!';
        return (await c.database.getKeyValueStore<string>('prefixes').get(msg.guildId)) ?? '!';
      },
      mentionPrefix: true,
    });
    await client.database.connect();
    await client.database.getKeyValueStore<string>('prefixes').set('guild_custom', '?');

    // Simulate logged-in bot user ID for mention prefix
    (client as any).user = { id: '999999999999999999' };

    let hits = 0;
    client.commands.register(
      definePrefixCommand({
        name: 'ping',
        run: async (ctx) => {
          hits++;
          await ctx.reply(`pong via ${ctx.prefix}`);
        },
      }),
    );

    // Custom guild prefix '?'
    const r1 = createMockMessage('?ping', { guildId: 'guild_custom' });
    await client.commands.handleMessage(r1.message);
    assert.strictEqual(hits, 1);
    assert.strictEqual(r1.replies[0].content, 'pong via ?');

    // Wrong prefix '!' for guild_custom -> ignored
    const r2 = createMockMessage('!ping', { guildId: 'guild_custom' });
    await client.commands.handleMessage(r2.message);
    assert.strictEqual(hits, 1);

    // Bot mention prefix works everywhere
    const r3 = createMockMessage('<@999999999999999999> ping', { guildId: 'guild_custom' });
    await client.commands.handleMessage(r3.message);
    assert.strictEqual(hits, 2);

    await client.database.disconnect();
  });

  test('enforces guildOnly, ownerOnly, cooldown, and guards on prefix commands', async () => {
    const client = createTestClient({ prefix: '!', ownerIds: ['owner_1'] });

    const blockGuard = defineGuard(async (ctx) => {
      if (ctx.args[0] === 'deny') {
        await ctx.replyError('Blocked', 'Guard rejected');
        return false;
      }
      return true;
    }, 'BlockGuard');

    let runs = 0;
    client.commands.register(
      definePrefixCommand({
        name: 'admin',
        guildOnly: true,
        ownerOnly: true,
        cooldown: 5,
        guards: [blockGuard],
        run: async (ctx) => {
          runs++;
          await ctx.reply('ok');
        },
      }),
    );

    // DM blocked by guildOnly
    const dm = createMockMessage('!admin', { guild: null, userId: 'owner_1' });
    await client.commands.handleMessage(dm.message);
    assert.strictEqual(runs, 0);

    // Non-owner blocked
    const nonOwner = createMockMessage('!admin', { userId: 'random_user' });
    await client.commands.handleMessage(nonOwner.message);
    assert.strictEqual(runs, 0);

    // Guard blocks 'deny'
    const guarded = createMockMessage('!admin deny', { userId: 'owner_1' });
    await client.commands.handleMessage(guarded.message);
    assert.strictEqual(runs, 0);

    // Allowed run
    const allowed = createMockMessage('!admin allow', { userId: 'owner_1' });
    await client.commands.handleMessage(allowed.message);
    assert.strictEqual(runs, 1);

    // Immediate second run blocked by cooldown
    const cooled = createMockMessage('!admin allow', { userId: 'owner_1' });
    await client.commands.handleMessage(cooled.message);
    assert.strictEqual(runs, 1);
  });
});
