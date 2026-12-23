import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { ActivityType, MessageFlags, Routes, type PresenceData } from 'discord.js';
import {
  BotClient,
  defineCommand,
  defineMessageCommand,
  definePrefixCommand,
  defineUserCommand,
  type PresencePersistenceAdapter,
  type PresenceState,
} from '../index.js';

function createMockRest() {
  const remoteByRoute = new Map<string, any[]>();
  const putCalls: Array<{ route: string; body: any[] }> = [];

  const rest = {
    get: async (route: string) => {
      if (route === Routes.oauth2CurrentApplication()) {
        return { id: 'app-123' };
      }
      return remoteByRoute.get(route) ?? [];
    },
    put: async (route: string, opts?: { body?: unknown }) => {
      const body = Array.isArray(opts?.body) ? opts.body : [];
      putCalls.push({ route, body });
      remoteByRoute.set(route, body);
      return body;
    },
  };

  return { rest: rest as any, remoteByRoute, putCalls };
}

describe('Per-Command Guild Scoping & Prefix Command Getters', () => {
  test('exposes getPrefixCommands(), getAllPrefixCommands(), and prefixCommandCount', () => {
    const client = new BotClient({ logger: { level: 'error' } });
    assert.strictEqual(client.commands.prefixCommandCount, 0);
    assert.strictEqual(client.commands.getPrefixCommands().size, 0);
    assert.deepStrictEqual(client.commands.getAllPrefixCommands(), []);

    client.commands.registerMany([
      definePrefixCommand({ name: 'ping', aliases: ['p'], run: async () => {} }),
      definePrefixCommand({ name: 'stats', run: async () => {} }),
    ]);

    assert.strictEqual(client.commands.prefixCommandCount, 2);
    assert.strictEqual(client.commands.getPrefixCommands().size, 2);
    assert.strictEqual(client.commands.getAllPrefixCommands().length, 2);
    assert.ok(client.commands.getPrefixCommands().has('ping'));
  });

  test('global deploy() excludes guildIds/devOnly commands from global scope and auto-deploys them to target guilds', async () => {
    const client = new BotClient({
      config: { bot: { guildId: 'dev-guild-1' } },
      logger: { level: 'error' },
    });

    client.commands.registerMany([
      defineCommand({ name: 'ping', description: 'Public ping', run: async () => {} }),
      defineCommand({
        name: 'dev',
        description: 'Dev tools',
        devOnly: true,
        run: async () => {},
      }),
      defineCommand({
        name: 'partner',
        description: 'Partner-only command',
        guildIds: ['partner-guild-1', 'partner-guild-2'],
        run: async () => {},
      }),
      defineUserCommand({
        name: 'Inspect Dev User',
        devOnly: true,
        run: async () => {},
      }),
      defineMessageCommand({
        name: 'Public Bookmark',
        run: async () => {},
      }),
    ]);

    const { rest, putCalls } = createMockRest();
    const result = await client.deployCommands(undefined, { rest });

    assert.strictEqual(result.scope, 'global');
    assert.strictEqual(result.deployed, true);
    assert.strictEqual(result.totalCommands, 2); // ping + Public Bookmark

    // Verify global payload contains ONLY public commands
    const globalPut = putCalls.find((c) => c.route === Routes.applicationCommands('app-123'));
    assert.ok(globalPut);
    assert.deepStrictEqual(
      globalPut.body.map((c: any) => c.name).sort(),
      ['Public Bookmark', 'ping'],
    );

    // Verify dev-guild-1 got both dev slash & dev user context commands
    const devGuildPut = putCalls.find(
      (c) => c.route === Routes.applicationGuildCommands('app-123', 'dev-guild-1'),
    );
    assert.ok(devGuildPut);
    assert.deepStrictEqual(
      devGuildPut.body.map((c: any) => c.name).sort(),
      ['Inspect Dev User', 'dev'],
    );

    // Verify partner guilds got partner command
    const p1Put = putCalls.find(
      (c) => c.route === Routes.applicationGuildCommands('app-123', 'partner-guild-1'),
    );
    const p2Put = putCalls.find(
      (c) => c.route === Routes.applicationGuildCommands('app-123', 'partner-guild-2'),
    );
    assert.ok(p1Put);
    assert.ok(p2Put);
    assert.deepStrictEqual(
      p1Put.body.map((c: any) => c.name),
      ['partner'],
    );
    assert.deepStrictEqual(
      p2Put.body.map((c: any) => c.name),
      ['partner'],
    );

    // Verify guildResults populated
    assert.ok(result.guildResults);
    assert.strictEqual(result.guildResults['dev-guild-1']?.totalCommands, 2);
    assert.strictEqual(result.guildResults['partner-guild-1']?.totalCommands, 1);
    assert.strictEqual(result.guildResults['partner-guild-2']?.totalCommands, 1);
  });

  test('global deploy() never leaks devOnly commands globally when no dev guildId is configured', async () => {
    const prevDev = process.env.DEV_GUILD_ID;
    const prevGuild = process.env.DISCORD_GUILD_ID;
    delete process.env.DEV_GUILD_ID;
    delete process.env.DISCORD_GUILD_ID;

    try {
      const client = new BotClient({ logger: { level: 'error' } });
      client.commands.registerMany([
        defineCommand({ name: 'help', description: 'Help', run: async () => {} }),
        defineCommand({ name: 'secret', description: 'Secret', devOnly: true, run: async () => {} }),
      ]);

      const { rest, putCalls } = createMockRest();
      const result = await client.deployCommands(undefined, { rest });

      assert.strictEqual(result.totalCommands, 1);
      assert.strictEqual(putCalls.length, 1);
      assert.deepStrictEqual(
        putCalls[0]!.body.map((c: any) => c.name),
        ['help'],
      );
      assert.strictEqual(result.guildResults, undefined);
    } finally {
      if (prevDev !== undefined) process.env.DEV_GUILD_ID = prevDev;
      if (prevGuild !== undefined) process.env.DISCORD_GUILD_ID = prevGuild;
    }
  });

  test('targeted deploy(guildId) includes global commands and matching guildIds, excluding other guilds', async () => {
    const client = new BotClient({ logger: { level: 'error' } });
    client.commands.registerMany([
      defineCommand({ name: 'globalcmd', description: 'Global', run: async () => {} }),
      defineCommand({
        name: 'guildacmd',
        description: 'Only A',
        guildIds: ['guild-A'],
        run: async () => {},
      }),
      defineCommand({
        name: 'guildbcmd',
        description: 'Only B',
        guildIds: ['guild-B'],
        run: async () => {},
      }),
    ]);

    const { rest, putCalls } = createMockRest();
    const res = await client.deployCommands('guild-A', { rest });

    assert.strictEqual(res.scope, 'guild');
    assert.strictEqual(res.guildId, 'guild-A');
    assert.strictEqual(res.totalCommands, 2);
    assert.deepStrictEqual(
      putCalls[0]!.body.map((c: any) => c.name).sort(),
      ['globalcmd', 'guildacmd'],
    );
  });
});

describe('Runtime devOnly, guildIds & allowDm Enforcement', () => {
  function createMockMessage(opts: {
    content: string;
    authorId: string;
    guildId?: string | null;
  }) {
    const replies: any[] = [];
    const message: any = {
      content: opts.content,
      author: { id: opts.authorId, bot: false, tag: 'Tester#0001' },
      guild: opts.guildId ? { id: opts.guildId } : null,
      guildId: opts.guildId ?? null,
      channel: {
        id: 'chan-1',
        send: async (payload: any) => {
          replies.push(payload);
          return payload;
        },
      },
      reply: async (payload: any) => {
        replies.push(payload);
        return payload;
      },
    };
    return { message, replies };
  }

  function createMockSlashInteraction(opts: {
    commandName: string;
    userId: string;
    guildId?: string | null;
  }) {
    const replies: any[] = [];
    const interaction: any = {
      commandName: opts.commandName,
      user: { id: opts.userId, tag: 'Owner#0001' },
      guildId: opts.guildId ?? null,
      guild: opts.guildId ? { id: opts.guildId } : null,
      channelId: 'chan-1',
      replied: false,
      deferred: false,
      inGuild: () => Boolean(opts.guildId),
      inCachedGuild: () => false,
      options: {
        getSubcommand: () => null,
        getSubcommandGroup: () => null,
      },
      reply: async (payload: any) => {
        interaction.replied = true;
        replies.push(payload);
        return payload;
      },
    };
    return { interaction, replies };
  }

  test('devOnly prefix command: allowed in dev guild, allowed in DM (when allowDm !== false), silently blocked in public guild even for owners', async () => {
    const client = new BotClient({
      ownerIds: ['owner-1'],
      prefix: '!',
      config: { bot: { guildId: 'dev-guild-1' } },
      logger: { level: 'error' },
    });

    const runs: string[] = [];
    client.commands.register(
      definePrefixCommand({
        name: 'dev',
        devOnly: true,
        ownerOnly: true,
        run: async (ctx) => {
          runs.push(ctx.guildId ?? 'DM');
          await ctx.reply('ok');
        },
      }),
    );

    client.commands.register(
      definePrefixCommand({
        name: 'devnodm',
        devOnly: true,
        ownerOnly: true,
        allowDm: false,
        run: async (ctx) => {
          runs.push(`nodm:${ctx.guildId ?? 'DM'}`);
        },
      }),
    );

    // 1. Dev guild -> allowed
    const devMsg = createMockMessage({
      content: '!dev health',
      authorId: 'owner-1',
      guildId: 'dev-guild-1',
    });
    await client.commands.handleMessage(devMsg.message);
    assert.deepStrictEqual(runs, ['dev-guild-1']);
    assert.strictEqual(devMsg.replies.length, 1);

    // 2. Bot DM -> allowed by default for devOnly when ownerOnly passes
    const dmMsg = createMockMessage({
      content: '!dev health',
      authorId: 'owner-1',
      guildId: null,
    });
    await client.commands.handleMessage(dmMsg.message);
    assert.deepStrictEqual(runs, ['dev-guild-1', 'DM']);
    assert.strictEqual(dmMsg.replies.length, 1);

    // 3. Bot DM with allowDm: false -> silently blocked even for owner
    const dmBlocked = createMockMessage({
      content: '!devnodm',
      authorId: 'owner-1',
      guildId: null,
    });
    await client.commands.handleMessage(dmBlocked.message);
    assert.deepStrictEqual(runs, ['dev-guild-1', 'DM']);
    assert.strictEqual(dmBlocked.replies.length, 0);

    // 4. Public guild -> silently blocked even for bot owner (no leak in public channel)
    const publicMsg = createMockMessage({
      content: '!dev health',
      authorId: 'owner-1',
      guildId: 'public-guild-999',
    });
    await client.commands.handleMessage(publicMsg.message);
    assert.deepStrictEqual(runs, ['dev-guild-1', 'DM']);
    assert.strictEqual(publicMsg.replies.length, 0);
  });

  test('guildIds prefix command enforces allowed guilds and respects allowDm opt-in', async () => {
    const client = new BotClient({
      prefix: '!',
      logger: { level: 'error' },
    });

    const runs: string[] = [];
    client.commands.register(
      definePrefixCommand({
        name: 'staff',
        guildIds: ['staff-guild'],
        run: async (ctx) => {
          runs.push(`staff:${ctx.guildId ?? 'DM'}`);
        },
      }),
    );
    client.commands.register(
      definePrefixCommand({
        name: 'staffdm',
        guildIds: ['staff-guild'],
        allowDm: true,
        run: async (ctx) => {
          runs.push(`staffdm:${ctx.guildId ?? 'DM'}`);
        },
      }),
    );

    // Allowed guild
    await client.commands.handleMessage(
      createMockMessage({ content: '!staff', authorId: 'u1', guildId: 'staff-guild' }).message,
    );
    // Other guild -> blocked
    await client.commands.handleMessage(
      createMockMessage({ content: '!staff', authorId: 'u1', guildId: 'other-guild' }).message,
    );
    // DM without allowDm -> blocked for guildIds-only
    await client.commands.handleMessage(
      createMockMessage({ content: '!staff', authorId: 'u1', guildId: null }).message,
    );
    // DM with allowDm: true -> allowed
    await client.commands.handleMessage(
      createMockMessage({ content: '!staffdm', authorId: 'u1', guildId: null }).message,
    );

    assert.deepStrictEqual(runs, ['staff:staff-guild', 'staffdm:DM']);
  });

  test('slash command enforces devOnly & guildIds at runtime as defense-in-depth', async () => {
    const client = new BotClient({
      ownerIds: ['owner-1'],
      config: { bot: { guildId: 'dev-guild-1' } },
      logger: { level: 'error' },
    });

    const runs: string[] = [];
    client.commands.register(
      defineCommand({
        name: 'devslash',
        description: 'Dev slash command',
        devOnly: true,
        ownerOnly: true,
        run: async (ctx) => {
          runs.push(ctx.guildId ?? 'DM');
        },
      }),
    );

    // Public guild -> blocked with ephemeral error even for owner
    const pub = createMockSlashInteraction({
      commandName: 'devslash',
      userId: 'owner-1',
      guildId: 'public-guild-999',
    });
    await client.commands.handleInteraction(pub.interaction);
    assert.deepStrictEqual(runs, []);
    assert.strictEqual(pub.replies.length, 1);
    assert.strictEqual(
      Boolean((pub.replies[0]?.flags ?? 0) & MessageFlags.Ephemeral),
      true,
    );

    // Dev guild -> allowed
    const dev = createMockSlashInteraction({
      commandName: 'devslash',
      userId: 'owner-1',
      guildId: 'dev-guild-1',
    });
    await client.commands.handleInteraction(dev.interaction);
    assert.deepStrictEqual(runs, ['dev-guild-1']);

    // DM -> allowed (devOnly defaults allowDm to true)
    const dm = createMockSlashInteraction({
      commandName: 'devslash',
      userId: 'owner-1',
      guildId: null,
    });
    await client.commands.handleInteraction(dm.interaction);
    assert.deepStrictEqual(runs, ['dev-guild-1', 'DM']);
  });
});

describe('PresenceManager (client.presenceManager)', () => {
  function attachMockUser(client: BotClient) {
    const calls: PresenceData[] = [];
    Object.defineProperty(client, 'user', {
      value: {
        id: 'bot-1',
        setPresence(data: PresenceData) {
          calls.push(data);
          return data;
        },
      },
      configurable: true,
    });
    return calls;
  }

  test('supports Playing, Listening, Watching, Competing, Streaming, Custom (+ emoji), setStatus, and clear', async () => {
    const client = new BotClient({ logger: { level: 'error' } });
    const calls = attachMockUser(client);

    await client.presenceManager.playing('CordCraft');
    assert.strictEqual(calls.at(-1)?.activities?.[0]?.type, ActivityType.Playing);
    assert.strictEqual(calls.at(-1)?.activities?.[0]?.name, 'CordCraft');

    await client.presenceManager.listening('lo-fi beats', { status: 'idle' });
    assert.strictEqual(calls.at(-1)?.status, 'idle');
    assert.strictEqual(calls.at(-1)?.activities?.[0]?.type, ActivityType.Listening);

    await client.presenceManager.watching('the server');
    assert.strictEqual(calls.at(-1)?.activities?.[0]?.type, ActivityType.Watching);

    await client.presenceManager.competing('Hackathon');
    assert.strictEqual(calls.at(-1)?.activities?.[0]?.type, ActivityType.Competing);

    await client.presenceManager.streaming('Live Coding', 'https://twitch.tv/cordcraft');
    assert.strictEqual(calls.at(-1)?.activities?.[0]?.type, ActivityType.Streaming);
    assert.strictEqual((calls.at(-1)?.activities?.[0] as any)?.url, 'https://twitch.tv/cordcraft');

    await client.presenceManager.custom('Guarding servers', { emoji: '✨', status: 'dnd' });
    assert.strictEqual(calls.at(-1)?.status, 'dnd');
    assert.strictEqual(calls.at(-1)?.activities?.[0]?.type, ActivityType.Custom);
    assert.strictEqual((calls.at(-1)?.activities?.[0] as any)?.state, '✨ Guarding servers');

    // Should not duplicate emoji if state already starts with it
    await client.presenceManager.custom('✨ Already prefixed', { emoji: '✨' });
    assert.strictEqual((calls.at(-1)?.activities?.[0] as any)?.state, '✨ Already prefixed');

    await client.presenceManager.setStatus('online');
    assert.strictEqual(calls.at(-1)?.status, 'online');
    assert.strictEqual((calls.at(-1)?.activities?.[0] as any)?.state, '✨ Already prefixed');

    await client.presenceManager.clear();
    assert.deepStrictEqual(calls.at(-1)?.activities, []);
    assert.strictEqual(client.presenceManager.getCurrent(), null);
  });

  test('interpolates {guilds}, {users}, {commands}, and custom template variables in rotation', async () => {
    const client = new BotClient({ logger: { level: 'error' } });
    const calls = attachMockUser(client);

    // Populate mock guilds cache
    (client.guilds.cache as any).set('g1', { id: 'g1', memberCount: 120 });
    (client.guilds.cache as any).set('g2', { id: 'g2', memberCount: 80 });
    client.commands.register(
      defineCommand({ name: 'ping', description: 'Ping', run: async () => {} }),
    );
    client.commands.register(definePrefixCommand({ name: 'help', run: async () => {} }));

    client.presenceManager.startRotation(
      [
        {
          status: 'online',
          activities: [
            {
              name: 'Custom Status',
              type: ActivityType.Custom,
              state: '✨ {guilds} servers | {users} users',
            },
          ],
        },
        () => ({
          status: 'idle',
          activities: [
            {
              name: '{commands} commands ({env})',
              type: ActivityType.Watching,
            },
          ],
        }),
      ],
      {
        intervalMs: 60_000,
        immediate: false,
        variables: { env: () => 'prod' },
      },
    );

    assert.strictEqual(client.presenceManager.isRotating, true);

    await client.presenceManager.tickRotation();
    assert.strictEqual((calls.at(-1)?.activities?.[0] as any)?.state, '✨ 2 servers | 200 users');

    await client.presenceManager.tickRotation();
    assert.strictEqual(calls.at(-1)?.activities?.[0]?.name, '2 commands (prod)');
    assert.strictEqual(calls.at(-1)?.status, 'idle');

    client.presenceManager.stopRotation();
    assert.strictEqual(client.presenceManager.isRotating, false);
  });

  test('persists custom presence and restores automatically on ready and shardResume', async () => {
    let stored: PresenceState | null = null;
    const persistence: PresencePersistenceAdapter = {
      save: (state) => {
        stored = state;
      },
      load: () => stored,
      clear: () => {
        stored = null;
      },
    };

    // First client saves a custom presence
    const client1 = new BotClient({
      logger: { level: 'error' },
      presenceManager: { persistence },
    });
    attachMockUser(client1);
    await client1.presenceManager.custom('Persisted status', { emoji: '🔥', status: 'dnd' });
    assert.ok(stored);

    // Second client boots with same persistence adapter and restores on ready + shardResume
    const client2 = new BotClient({
      logger: { level: 'error' },
      presenceManager: { persistence },
    });
    const calls2 = attachMockUser(client2);

    client2.emit('ready' as any, client2);
    await new Promise((r) => setTimeout(r, 10));

    assert.strictEqual(calls2.length, 1);
    assert.strictEqual(calls2[0]!.status, 'dnd');
    assert.strictEqual((calls2[0]!.activities?.[0] as any)?.state, '🔥 Persisted status');

    // Simulate shard resume — should re-apply persisted presence for that shard
    client2.emit('shardResume', 2, 0);
    await new Promise((r) => setTimeout(r, 10));

    assert.strictEqual(calls2.length, 2);
    assert.strictEqual(calls2[1]!.shardId, 2);
    assert.strictEqual((calls2[1]!.activities?.[0] as any)?.state, '🔥 Persisted status');
  });
});
