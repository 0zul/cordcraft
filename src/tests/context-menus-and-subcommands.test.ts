import { test, describe } from 'node:test';
import assert from 'node:assert';
import {
  defineCommand,
  defineUserCommand,
  defineMessageCommand,
  CommandBuilder,
} from '../commands/index.js';
import { CommandManager } from '../commands/CommandManager.js';
import { BotClient } from '../core/BotClient.js';
import { ApplicationCommandOptionType, ApplicationCommandType, GatewayIntentBits } from 'discord.js';

describe('Context Menu Commands & Subcommand Helpers', () => {
  const dummyClient = new BotClient({
    intents: [GatewayIntentBits.Guilds],
    database: { driver: 'sqlite', filename: ':memory:' },
    logger: { provider: 'console', level: 'error' },
  });

  test('defineUserCommand: produces valid user context command definition', () => {
    const userCmd = defineUserCommand({
      name: 'View Profile',
      category: 'General',
      cooldown: 5,
      run: (ctx) => {
        ctx.reply(`Target is ${ctx.targetUser.username}`);
      },
    });

    assert.strictEqual(userCmd.name, 'View Profile');
    assert.strictEqual(userCmd.type, ApplicationCommandType.User);
    assert.strictEqual(userCmd.category, 'General');
    assert.strictEqual(userCmd.cooldown, 5);
  });

  test('defineMessageCommand: produces valid message context command definition', () => {
    const msgCmd = defineMessageCommand({
      name: 'Report Message',
      guildOnly: true,
      run: (ctx) => {
        ctx.reply(`Reported message: ${ctx.targetMessage.content}`);
      },
    });

    assert.strictEqual(msgCmd.name, 'Report Message');
    assert.strictEqual(msgCmd.type, ApplicationCommandType.Message);
    assert.strictEqual(msgCmd.guildOnly, true);
  });

  test('CommandManager: registers and dispatches user context command', async () => {
    const manager = new CommandManager(dummyClient);

    let executed = false;
    let targetReceived = '';

    const cmd = defineUserCommand({
      name: 'Get Avatar',
      run: (ctx) => {
        executed = true;
        targetReceived = ctx.targetUser.id;
      },
    });

    manager.register(cmd);
    assert.ok(manager.getUserCommand('Get Avatar'));

    // Simulate user context menu interaction
    const fakeInteraction = {
      commandName: 'Get Avatar',
      isUserContextMenuCommand: () => true,
      isMessageContextMenuCommand: () => false,
      targetUser: { id: 'user_target_99', username: 'Alex' },
      targetMember: null,
      targetId: 'user_target_99',
      user: { id: 'invoker_1' },
      member: null,
      guild: null,
      guildId: null,
      inGuild: () => false,
      inCachedGuild: () => false,
      replied: false,
      deferred: false,
    } as any;

    await manager.handleContextMenu(fakeInteraction);
    assert.strictEqual(executed, true);
    assert.strictEqual(targetReceived, 'user_target_99');
  });

  test('CommandManager: registers and dispatches message context command', async () => {
    const manager = new CommandManager(dummyClient);

    let executed = false;
    let messageContent = '';

    const cmd = defineMessageCommand({
      name: 'Translate',
      run: (ctx) => {
        executed = true;
        messageContent = ctx.targetMessage.content;
      },
    });

    manager.register(cmd);
    assert.ok(manager.getMessageCommand('Translate'));

    // Simulate message context menu interaction
    const fakeInteraction = {
      commandName: 'Translate',
      isUserContextMenuCommand: () => false,
      isMessageContextMenuCommand: () => true,
      targetMessage: { id: 'msg_123', content: 'Bonjour!' },
      targetId: 'msg_123',
      user: { id: 'invoker_1' },
      member: null,
      guild: null,
      guildId: null,
      inGuild: () => false,
      inCachedGuild: () => false,
      replied: false,
      deferred: false,
    } as any;

    await manager.handleContextMenu(fakeInteraction);
    assert.strictEqual(executed, true);
    assert.strictEqual(messageContent, 'Bonjour!');
  });

  test('defineCommand: automatically compiles subcommands into Discord options and routes execution', async () => {
    let getExecuted = false;
    let setExecuted = false;

    const configCmd = defineCommand({
      name: 'config',
      description: 'Server configuration settings',
      subcommands: {
        get: {
          description: 'Get setting',
          run: () => {
            getExecuted = true;
          },
        },
        set: {
          description: 'Set setting',
          run: () => {
            setExecuted = true;
          },
        },
      },
    });

    // Verify option generation
    assert.ok(configCmd.options);
    assert.strictEqual(configCmd.options.length, 2);
    assert.strictEqual(configCmd.options[0]?.name, 'get');
    assert.strictEqual(configCmd.options[0]?.type, ApplicationCommandOptionType.Subcommand);
    assert.strictEqual(configCmd.options[1]?.name, 'set');
    assert.strictEqual(configCmd.options[1]?.type, ApplicationCommandOptionType.Subcommand);

    // Simulate execution of "set" subcommand
    const fakeContext = {
      subcommand: 'set',
      subcommandGroup: null,
      interaction: {
        options: {
          getSubcommand: () => 'set',
          getSubcommandGroup: () => null,
        },
      },
    } as any;

    await configCmd.run!(fakeContext);
    assert.strictEqual(setExecuted, true);
    assert.strictEqual(getExecuted, false);
  });

  test('defineCommand: automatically compiles subcommand groups and routes execution', async () => {
    let roleAddExecuted = false;

    const adminCmd = defineCommand({
      name: 'admin',
      description: 'Admin operations',
      groups: {
        roles: {
          description: 'Role operations',
          subcommands: {
            add: {
              description: 'Add a role',
              run: () => {
                roleAddExecuted = true;
              },
            },
          },
        },
      },
    });

    // Verify option generation
    assert.ok(adminCmd.options);
    assert.strictEqual(adminCmd.options.length, 1);
    assert.strictEqual(adminCmd.options[0]?.name, 'roles');
    assert.strictEqual(adminCmd.options[0]?.type, ApplicationCommandOptionType.SubcommandGroup);

    // Simulate execution of "/admin roles add"
    const fakeContext = {
      subcommand: 'add',
      subcommandGroup: 'roles',
      interaction: {
        options: {
          getSubcommand: () => 'add',
          getSubcommandGroup: () => 'roles',
        },
      },
    } as any;

    await adminCmd.run!(fakeContext);
    assert.strictEqual(roleAddExecuted, true);
  });

  test('CommandBuilder: builds fluent slash command with subcommands and options', () => {
    let pingRan = false;

    const cmd = new CommandBuilder('tools', 'Utility tools')
      .setCategory('Utility')
      .setCooldown(3)
      .addSubcommand('calc', 'Calculator tool', (sub) =>
        sub
          .addStringOption('expression', 'Math expression', true)
          .setHandler(() => {
            pingRan = true;
          }),
      )
      .build();

    assert.strictEqual(cmd.name, 'tools');
    assert.strictEqual(cmd.category, 'Utility');
    assert.strictEqual(cmd.cooldown, 3);
    assert.strictEqual(cmd.options?.length, 1);
    assert.strictEqual(cmd.options?.[0]?.name, 'calc');
    assert.strictEqual(cmd.options?.[0]?.type, ApplicationCommandOptionType.Subcommand);

    assert.strictEqual(pingRan, false);
    cmd.run!({
      subcommand: 'calc',
      subcommandGroup: null,
      interaction: {
        options: {
          getSubcommand: () => 'calc',
          getSubcommandGroup: () => null,
        },
      },
    } as any);
    assert.strictEqual(pingRan, true);
  });
});
