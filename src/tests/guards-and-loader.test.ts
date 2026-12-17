import { describe, test } from 'node:test';
import * as assert from 'node:assert';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { BotClient } from '../core/BotClient.js';
import { MiddlewarePipeline } from '../guards/Pipeline.js';
import {
  defineGuard,
  InVoiceChannel,
  NsfwOnly,
  HasRoles,
  RateLimit,
  GuildOnly,
  DmOnly,
  OwnerOnly,
  AllowedChannels,
  DisallowedChannels,
  HigherRoleThanTarget,
  BotNotTarget,
  SelfNotTarget,
  AccountAge,
  MusicPlaying,
} from '../guards/builtin.js';
import { defineCommand } from '../commands/types.js';
import { CommandBuilder } from '../commands/CommandBuilder.js';
import { ModuleLoader } from '../loader/ModuleLoader.js';
import { defineButton, defineSelectMenu, defineModal } from '../components/types.js';

describe('Middleware & Precondition Pipeline (Guards)', () => {
  test('MiddlewarePipeline: executes global guards and passes context', async () => {
    const pipeline = new MiddlewarePipeline();
    const order: number[] = [];

    pipeline.use(async (_ctx, next) => {
      order.push(1);
      await next();
      order.push(4);
    });

    pipeline.use(async () => {
      order.push(2);
      return true; // Predicate guard
    });

    const contextualGuard = defineGuard(async () => {
      order.push(3);
      return true;
    });

    const result = await pipeline.execute({ test: true }, [contextualGuard]);

    assert.strictEqual(result.allowed, true);
    assert.deepStrictEqual(order, [1, 2, 3, 4]);
  });

  test('MiddlewarePipeline: halts execution when a guard returns false', async () => {
    const pipeline = new MiddlewarePipeline();
    let secondGuardRan = false;

    pipeline.use(async () => {
      return false; // Stop!
    });

    pipeline.use(async () => {
      secondGuardRan = true;
    });

    const result = await pipeline.execute({});

    assert.strictEqual(result.allowed, false);
    assert.strictEqual(secondGuardRan, false);
  });

  test('MiddlewarePipeline: halts execution when a middleware does not call next()', async () => {
    const pipeline = new MiddlewarePipeline();
    let downstreamRan = false;

    pipeline.use(async (_ctx, _next) => {
      // Deliberately do not call next()
    });

    pipeline.use(async () => {
      downstreamRan = true;
    });

    const result = await pipeline.execute({});

    assert.strictEqual(result.allowed, false);
    assert.strictEqual(downstreamRan, false);
  });

  test('Built-in Guards: InVoiceChannel verifies voice channel presence', async () => {
    let errorSent = false;
    const fakeCtxNoVoice = {
      member: { voice: { channelId: null } },
      replyError: async () => {
        errorSent = true;
      },
    };

    const allowedNoVoice = await InVoiceChannel.run(fakeCtxNoVoice, async () => {});
    assert.strictEqual(allowedNoVoice, false);
    assert.strictEqual(errorSent, true);

    const fakeCtxWithVoice = {
      member: { voice: { channelId: '123456789' } },
    };
    const allowedWithVoice = await InVoiceChannel.run(fakeCtxWithVoice, async () => {});
    assert.strictEqual(allowedWithVoice, true);
  });

  test('Built-in Guards: NsfwOnly verifies channel age restriction', async () => {
    let errorSent = false;
    const fakeCtxSfw = {
      channel: { nsfw: false },
      replyError: async () => {
        errorSent = true;
      },
    };

    const allowedSfw = await NsfwOnly.run(fakeCtxSfw, async () => {});
    assert.strictEqual(allowedSfw, false);
    assert.strictEqual(errorSent, true);

    const fakeCtxNsfw = {
      channel: { nsfw: true },
    };
    const allowedNsfw = await NsfwOnly.run(fakeCtxNsfw, async () => {});
    assert.strictEqual(allowedNsfw, true);
  });

  test('Built-in Guards: HasRoles checks role membership', async () => {
    const guard = HasRoles(['mod-role', 'admin-role'], 'any');

    const fakeMemberWithoutRole = {
      member: { roles: { cache: new Set(['user-role']) } },
      replyError: async () => {},
    };
    assert.strictEqual(await guard.run(fakeMemberWithoutRole, async () => {}), false);

    const fakeMemberWithRole = {
      member: { roles: { cache: new Set(['user-role', 'mod-role']) } },
    };
    assert.strictEqual(await guard.run(fakeMemberWithRole, async () => {}), true);
  });

  test('Built-in Guards: RateLimit enforces sliding window maximum calls', async () => {
    const rateLimiter = RateLimit({ max: 2, windowSec: 10, key: () => 'user123' });
    const fakeCtx = {
      replyWarning: async () => {},
    };

    assert.strictEqual(await rateLimiter.run(fakeCtx, async () => {}), true);
    assert.strictEqual(await rateLimiter.run(fakeCtx, async () => {}), true);
    // 3rd call within window should be rejected
    assert.strictEqual(await rateLimiter.run(fakeCtx, async () => {}), false);
  });

  test('Built-in Guards: GuildOnly and DmOnly enforce execution context', async () => {
    const fakeGuildCtx = { guildId: '123', replyError: async () => {} };
    const fakeDmCtx = { guildId: null, interaction: { inGuild: () => false }, replyError: async () => {} };

    assert.strictEqual(await GuildOnly.run(fakeGuildCtx, async () => {}), true);
    assert.strictEqual(await GuildOnly.run(fakeDmCtx, async () => {}), false);

    assert.strictEqual(await DmOnly.run(fakeDmCtx, async () => {}), true);
    assert.strictEqual(await DmOnly.run(fakeGuildCtx, async () => {}), false);
  });

  test('Built-in Guards: OwnerOnly verifies bot owner status', async () => {
    const fakeOwnerCtx = {
      userId: 'owner1',
      client: { isOwner: (id: string) => id === 'owner1' },
      replyError: async () => {},
    };
    const fakeRegularCtx = {
      userId: 'user2',
      client: { isOwner: (id: string) => id === 'owner1' },
      replyError: async () => {},
    };

    assert.strictEqual(await OwnerOnly.run(fakeOwnerCtx, async () => {}), true);
    assert.strictEqual(await OwnerOnly.run(fakeRegularCtx, async () => {}), false);
  });

  test('Built-in Guards: AllowedChannels and DisallowedChannels', async () => {
    const whitelist = AllowedChannels(['chan-1', 'chan-2']);
    const blacklist = DisallowedChannels(['blocked-1']);

    assert.strictEqual(await whitelist.run({ channelId: 'chan-1', replyError: async () => {} }, async () => {}), true);
    assert.strictEqual(await whitelist.run({ channelId: 'chan-3', replyError: async () => {} }, async () => {}), false);

    assert.strictEqual(await blacklist.run({ channelId: 'blocked-1', replyError: async () => {} }, async () => {}), false);
    assert.strictEqual(await blacklist.run({ channelId: 'allowed-1', replyError: async () => {} }, async () => {}), true);

    // Dynamic database resolver function test
    const dynamicWhitelist = AllowedChannels(async (ctx: any) => {
      // Simulate database lookup:
      return ctx.guildId === 'guildA' ? ['chan-A1', 'chan-A2'] : [];
    });

    assert.strictEqual(
      await dynamicWhitelist.run({ guildId: 'guildA', channelId: 'chan-A1', replyError: async () => {} }, async () => {}),
      true,
    );
    assert.strictEqual(
      await dynamicWhitelist.run({ guildId: 'guildA', channelId: 'chan-B1', replyError: async () => {} }, async () => {}),
      false,
    );
    // When no channels configured for guildB, allows by default (allowIfUnset: true)
    assert.strictEqual(
      await dynamicWhitelist.run({ guildId: 'guildB', channelId: 'chan-B1', replyError: async () => {} }, async () => {}),
      true,
    );

    // KeyValueStore descriptor test
    const kvStoreWhitelist = AllowedChannels({ store: 'guild_settings', key: (ctx) => `${ctx.guildId}:channels` });
    const fakeClientCtx = {
      guildId: 'guild1',
      channelId: 'chan-special',
      client: {
        database: {
          getKeyValueStore: () => ({
            get: async () => ['chan-special'],
          }),
        },
      },
      replyError: async () => {},
    };
    assert.strictEqual(await kvStoreWhitelist.run(fakeClientCtx, async () => {}), true);
  });

  test('Built-in Guards: HasRoles with dynamic database resolver and KeyValueStore', async () => {
    // Dynamic resolver function: fetches role ID from database/kv store
    const dynamicRoles = HasRoles(async (ctx: any) => {
      return ctx.guildId === 'guildA' ? 'admin-role' : null;
    });

    const memberWithAdmin = {
      guildId: 'guildA',
      member: { roles: { cache: new Set(['admin-role']) } },
      replyError: async () => {},
    };
    const memberWithoutAdmin = {
      guildId: 'guildA',
      member: { roles: { cache: new Set(['user-role']) } },
      replyError: async () => {},
    };

    assert.strictEqual(await dynamicRoles.run(memberWithAdmin, async () => {}), true);
    assert.strictEqual(await dynamicRoles.run(memberWithoutAdmin, async () => {}), false);

    // When guild has no role configured, allows by default
    const guildWithoutRole = {
      guildId: 'guildB',
      member: { roles: { cache: new Set(['user-role']) } },
      replyError: async () => {},
    };
    assert.strictEqual(await dynamicRoles.run(guildWithoutRole, async () => {}), true);
  });

  test('Built-in Guards: BotNotTarget and SelfNotTarget', async () => {
    const noBots = BotNotTarget();
    const noSelf = SelfNotTarget();

    const botTarget = { getUser: () => ({ id: '99', bot: true }), replyError: async () => {} };
    const humanTarget = { getUser: () => ({ id: '88', bot: false }), replyError: async () => {} };

    assert.strictEqual(await noBots.run(botTarget, async () => {}), false);
    assert.strictEqual(await noBots.run(humanTarget, async () => {}), true);

    const selfTarget = { userId: '111', getUser: () => ({ id: '111' }), replyError: async () => {} };
    const otherTarget = { userId: '111', getUser: () => ({ id: '222' }), replyError: async () => {} };

    assert.strictEqual(await noSelf.run(selfTarget, async () => {}), false);
    assert.strictEqual(await noSelf.run(otherTarget, async () => {}), true);
  });

  test('Built-in Guards: HigherRoleThanTarget enforces role hierarchy', async () => {
    const hierarchyGuard = HigherRoleThanTarget();

    // Mod (pos 10), Target (pos 5), Bot (pos 15) -> Allowed
    const validMod = {
      member: { id: 'mod', roles: { highest: { position: 10 } } },
      targetMember: { id: 'target', roles: { highest: { position: 5 } } },
      guild: { ownerId: 'owner', members: { me: { roles: { highest: { position: 15 } } } } },
      replyError: async () => {},
    };
    assert.strictEqual(await hierarchyGuard.run(validMod, async () => {}), true);

    // Mod (pos 5), Target (pos 10) -> Rejected
    const weakMod = {
      ...validMod,
      member: { id: 'mod', roles: { highest: { position: 5 } } },
      targetMember: { id: 'target', roles: { highest: { position: 10 } } },
    };
    assert.strictEqual(await hierarchyGuard.run(weakMod, async () => {}), false);
  });

  test('Built-in Guards: AccountAge checks account creation date', async () => {
    const ageGuard = AccountAge(86400); // 1 day
    const oldAccount = { user: { createdTimestamp: Date.now() - 172800 * 1000 }, replyError: async () => {} };
    const newAccount = { user: { createdTimestamp: Date.now() - 3600 * 1000 }, replyError: async () => {} };

    assert.strictEqual(await ageGuard.run(oldAccount, async () => {}), true);
    assert.strictEqual(await ageGuard.run(newAccount, async () => {}), false);
  });

  test('Built-in Guards: MusicPlaying verifies active audio playback', async () => {
    const activePlayback = {
      guildId: '123',
      client: { music: { getPlayer: () => ({ playing: true }) } },
      replyError: async () => {},
    };
    const idlePlayback = {
      guildId: '123',
      client: { music: { getPlayer: () => ({ playing: false }) } },
      replyError: async () => {},
    };

    assert.strictEqual(await MusicPlaying.run(activePlayback, async () => {}), true);
    assert.strictEqual(await MusicPlaying.run(idlePlayback, async () => {}), false);
  });

  test('Command & Subcommand Guards: executes guards during command dispatch', async () => {
    const client = new BotClient();
    let commandRan = false;
    let guardRan = false;

    const testGuard = defineGuard(async () => {
      guardRan = true;
      return true;
    });

    const cmd = defineCommand({
      name: 'guarded',
      description: 'Test command with guards',
      guards: [testGuard],
      run: () => {
        commandRan = true;
      },
    });

    client.commands.register(cmd);

    await client.commands.handleInteraction({
      commandName: 'guarded',
      inGuild: () => true,
      inCachedGuild: () => false,
      user: { id: '999' },
      reply: async () => {},
      options: {
        getSubcommand: () => null,
        getSubcommandGroup: () => null,
      },
    } as any);

    assert.strictEqual(guardRan, true);
    assert.strictEqual(commandRan, true);
  });

  test('CommandBuilder: chains and builds guards', () => {
    const dummyGuard = defineGuard(async () => true);

    const cmd = new CommandBuilder('secure', 'Secure command')
      .addGuard(dummyGuard)
      .addSubcommand('action', 'Action subcommand', (sub) =>
        sub.addGuard(dummyGuard).setHandler(() => {}),
      )
      .build();

    assert.strictEqual(cmd.guards?.length, 1);
    assert.strictEqual(cmd.subcommands?.['action']?.guards?.length, 1);
  });
});

describe('Automatic File-System Module Loader & Hot-Reloading', () => {
  const tempDir = path.resolve(process.cwd(), '.tmp_loader_test');

  test('ModuleLoader: recursively discovers, loads, and registers modules', async () => {
    // Setup temporary directory with a command, event, and component
    if (fs.existsSync(tempDir)) {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
    fs.mkdirSync(tempDir, { recursive: true });

    const commandsSubdir = path.join(tempDir, 'commands', 'general');
    fs.mkdirSync(commandsSubdir, { recursive: true });

    // 1. Create a command file
    const commandContent = `
      export const ping = {
        name: 'ping_test',
        description: 'Ping test command',
        run: () => {},
      };
    `;
    fs.writeFileSync(path.join(commandsSubdir, 'ping.js'), commandContent, 'utf-8');

    // 2. Create an event file
    const eventsSubdir = path.join(tempDir, 'events');
    fs.mkdirSync(eventsSubdir, { recursive: true });
    const eventContent = `
      export const readyEvent = {
        name: 'ready',
        once: true,
        run: () => {},
      };
    `;
    fs.writeFileSync(path.join(eventsSubdir, 'ready.js'), eventContent, 'utf-8');

    const client = new BotClient();
    const loader = new ModuleLoader(client);

    const result = await loader.load({
      commandsDir: path.join(tempDir, 'commands'),
      eventsDir: path.join(tempDir, 'events'),
    });

    assert.strictEqual(result.commands, 1);
    assert.strictEqual(result.events, 1);
    assert.strictEqual(result.files, 2);
    assert.strictEqual(result.errors.length, 0);

    // Verify registered in client
    assert.ok(client.commands.get('ping_test'));
    assert.strictEqual(client.events.getAll().length, 1);

    // Test unregistering file
    loader.unregisterFile(path.join(commandsSubdir, 'ping.js'));
    assert.strictEqual(client.commands.get('ping_test'), undefined);

    // Cleanup
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  test('ModuleLoader & ComponentManager.registerMany: routes defineButton, defineSelectMenu, and defineModal to their respective registries', async () => {
    const btnDef = defineButton('action:btn:{id}', async () => {});
    const selDef = defineSelectMenu('setup:modules:{guildId}', async () => {});
    const modDef = defineModal('ticket:modal:{ticketId}', async () => {});

    assert.strictEqual(btnDef.type, 'button');
    assert.strictEqual(selDef.type, 'select');
    assert.strictEqual(modDef.type, 'modal');

    // 1. Verify ComponentManager.registerMany dispatches by type
    const client1 = new BotClient();
    const hits1: string[] = [];
    client1.components.registerMany([
      defineButton('btn:{id}', async (ctx) => { hits1.push(`btn:${ctx.params.id}`); }),
      defineSelectMenu('sel:{id}', async (ctx) => { hits1.push(`sel:${ctx.params.id}`); }),
      defineModal('mod:{id}', async (ctx) => { hits1.push(`mod:${ctx.params.id}`); }),
    ]);

    await client1.components.handleButton({ customId: 'btn:1', user: { id: 'u1' } } as any);
    await client1.components.handleSelectMenu({ customId: 'sel:2', values: ['a'], user: { id: 'u1' } } as any);
    await client1.components.handleModal({ customId: 'mod:3', fields: { getTextInputValue: () => '' }, user: { id: 'u1' } } as any);
    assert.deepStrictEqual(hits1, ['btn:1', 'sel:2', 'mod:3']);

    // 2. Verify ModuleLoader registers components from componentsDir into correct registries
    const compDir = path.join(tempDir, 'components_routing');
    fs.mkdirSync(compDir, { recursive: true });
    const compFile = path.join(compDir, 'mixed.ts');
    const typesImportPath = path.resolve(process.cwd(), 'src/components/types.ts').replace(/\\/g, '/');

    fs.writeFileSync(
      compFile,
      `
      import { defineButton, defineSelectMenu, defineModal } from '${typesImportPath}';
      export const myBtn = defineButton('loader:btn:{id}', async (ctx) => {
        (ctx.interaction as any).__handled = 'button:' + ctx.params.id;
      });
      export const mySelect = defineSelectMenu('loader:sel:{guildId}', async (ctx) => {
        (ctx.interaction as any).__handled = 'select:' + ctx.params.guildId;
      });
      export const myModal = defineModal('loader:mod:{ticketId}', async (ctx) => {
        (ctx.interaction as any).__handled = 'modal:' + ctx.params.ticketId;
      });
      `,
      'utf-8',
    );

    try {
      const client2 = new BotClient();
      const loader2 = new ModuleLoader(client2);
      const loadRes = await loader2.load({ componentsDir: compDir });
      assert.strictEqual(loadRes.components, 3);
      assert.strictEqual(loadRes.errors.length, 0);

      const btnInt: any = { customId: 'loader:btn:10', user: { id: 'u1' } };
      const selInt: any = { customId: 'loader:sel:20', values: ['mod'], user: { id: 'u1' } };
      const modInt: any = { customId: 'loader:mod:30', fields: { getTextInputValue: () => '' }, user: { id: 'u1' } };

      await client2.components.handleButton(btnInt);
      await client2.components.handleSelectMenu(selInt);
      await client2.components.handleModal(modInt);

      assert.strictEqual(btnInt.__handled, 'button:10');
      assert.strictEqual(selInt.__handled, 'select:20');
      assert.strictEqual(modInt.__handled, 'modal:30');
    } finally {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });
});
