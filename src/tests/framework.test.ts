import { test, describe } from 'node:test';
import assert from 'node:assert';
import { defineCommand } from '../commands/types.js';
import { CommandManager } from '../commands/CommandManager.js';
import { defineEvent } from '../events/types.js';
import { defineButton, defineSelectMenu } from '../components/types.js';
import { ComponentManager } from '../components/ComponentManager.js';
import { CustomEmbed } from '../helpers/Embeds.js';
import { BotClient } from '../core/BotClient.js';
import { createPinoLogger, ConsoleLogger } from '../utils/Logger.js';
import { GatewayIntentBits } from 'discord.js';

describe('Framework Core & Definitions', () => {
  const dummyClient = new BotClient({
    intents: [GatewayIntentBits.Guilds],
    database: { driver: 'sqlite', filename: ':memory:' },
    ownerIds: ['owner_123'],
    logger: { provider: 'console', level: 'error' },
  });

  test('defineCommand: correctly produces command metadata', () => {
    const pingCmd = defineCommand({
      name: 'ping',
      description: 'Replies with pong latency',
      category: 'General',
      cooldown: 5,
      run: (ctx) => {
        ctx.reply('pong');
      },
    });

    assert.strictEqual(pingCmd.name, 'ping');
    assert.strictEqual(pingCmd.description, 'Replies with pong latency');
    assert.strictEqual(pingCmd.category, 'General');
    assert.strictEqual(pingCmd.cooldown, 5);
  });

  test('CommandManager: registers and retrieves commands', () => {
    const manager = new CommandManager(dummyClient);

    const helpCmd = defineCommand({
      name: 'help',
      description: 'Show help message',
      run: () => {},
    });

    manager.register(helpCmd);
    assert.strictEqual(manager.get('help')?.name, 'help');
    assert.strictEqual(manager.getAll().length, 1);
  });

  test('CommandManager: duplicate command protection policies', () => {
    const manager = new CommandManager(dummyClient);

    const cmdV1 = defineCommand({
      name: 'test',
      description: 'Version 1',
      run: () => {},
    });

    const cmdV2 = defineCommand({
      name: 'test',
      description: 'Version 2',
      run: () => {},
    });

    // 1. Policy: 'warn' (default) -> Keeps original V1
    manager.register(cmdV1);
    manager.register(cmdV2, { duplicatePolicy: 'warn' });
    assert.strictEqual(manager.get('test')?.description, 'Version 1');

    // 2. Policy: 'ignore' -> Keeps original V1
    manager.register(cmdV2, { duplicatePolicy: 'ignore' });
    assert.strictEqual(manager.get('test')?.description, 'Version 1');

    // 3. Policy: 'throw' -> Throws error
    assert.throws(
      () => manager.register(cmdV2, { duplicatePolicy: 'throw' }),
      /Duplicate command registered: "test"/,
    );

    // 4. Policy: 'replace' -> Replaces with V2
    manager.register(cmdV2, { duplicatePolicy: 'replace' });
    assert.strictEqual(manager.get('test')?.description, 'Version 2');
  });

  test('defineEvent: creates strongly typed event definitions', () => {
    const readyEvent = defineEvent('ready', (client) => {
      client.logger.info('Ready!');
    }, { once: true });

    assert.strictEqual(readyEvent.name, 'ready');
    assert.strictEqual(readyEvent.once, true);
  });

  test('ComponentManager: parameterized customId matching', async () => {
    const compManager = new ComponentManager(dummyClient);

    let capturedParams: Record<string, string> | null = null;
    const btn = defineButton('ticket:close:{ticketId}', (ctx) => {
      capturedParams = ctx.params;
    });

    compManager.registerButton(btn);

    const fakeInteraction = {
      customId: 'ticket:close:4589',
      user: { id: 'user_1' },
      replied: false,
      deferred: false,
    } as any;

    await compManager.handleButton(fakeInteraction);

    assert.ok(capturedParams);
    assert.strictEqual((capturedParams as any).ticketId, '4589');
  });

  test('ComponentManager: regex customId matching', async () => {
    const compManager = new ComponentManager(dummyClient);

    let called = false;
    const menu = defineSelectMenu(/^select_role_(\d+)$/, () => {
      called = true;
    });

    compManager.registerSelectMenu(menu);

    const fakeInteraction = {
      customId: 'select_role_99',
      values: ['role_admin'],
      user: { id: 'user_1' },
      replied: false,
      deferred: false,
    } as any;

    await compManager.handleSelectMenu(fakeInteraction);
    assert.strictEqual(called, true);
  });

  test('CustomEmbed: generates preset styled embeds', () => {
    const success = CustomEmbed.success('Profile Updated', 'Your nickname was saved.');
    assert.strictEqual(success.data.title, '✅ Profile Updated');
    assert.strictEqual(success.data.description, 'Your nickname was saved.');

    const error = CustomEmbed.error('Access Denied', 'You cannot run this command.');
    assert.strictEqual(error.data.title, '❌ Access Denied');

    const warning = CustomEmbed.warning('Rate Limit', 'Slow down.');
    assert.strictEqual(warning.data.title, '⚠️ Rate Limit');
  });

  test('BotClient: verifies owner status', () => {
    assert.strictEqual(dummyClient.isOwner('owner_123'), true);
    assert.strictEqual(dummyClient.isOwner('stranger_456'), false);
  });

  test('PinoLogger & ConsoleLogger: initializes and supports child tags', () => {
    const pinoLog = createPinoLogger({ level: 'debug', tag: 'TestBot' });
    assert.ok(pinoLog.rawPino);
    const childPino = pinoLog.child('Database');
    assert.ok(childPino);

    const consoleLog = new ConsoleLogger('TestConsole', 'info');
    const childConsole = consoleLog.child('Commands');
    assert.ok(childConsole);
  });
});
