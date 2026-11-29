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
} from '../guards/builtin.js';
import { defineCommand } from '../commands/types.js';
import { CommandBuilder } from '../commands/CommandBuilder.js';
import { ModuleLoader } from '../loader/ModuleLoader.js';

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
});
