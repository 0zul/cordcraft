import { describe, test } from 'node:test';
import * as assert from 'node:assert';
import { EventEmitter } from 'node:events';
import {
  MetricsRegistry,
  Counter,
  Gauge,
  Histogram,
  ShardingCoordinator,
  MassActionQueue,
  EventDiffEngine,
  AuditLogMatcher,
  Markdown,
  SmartEmbed,
  InlineButton,
  InlineActionRow,
  HealthManager,
} from '../index.js';

describe('Prometheus Metrics & Health /metrics Probe', () => {
  test('Counter: records increments with labels and formats Prometheus output', () => {
    const counter = new Counter({
      name: 'test_commands_total',
      help: 'Total test commands executed',
      labelNames: ['command', 'status'],
    });

    counter.inc({ command: 'ping', status: 'success' }, 2);
    counter.inc({ command: 'help', status: 'error' }, 1);

    assert.strictEqual(counter.get({ command: 'ping', status: 'success' }), 2);
    assert.strictEqual(counter.get({ command: 'help', status: 'error' }), 1);

    const output = counter.toPrometheusLines().join('\n');
    assert.ok(output.includes('# HELP test_commands_total Total test commands executed'));
    assert.ok(output.includes('# TYPE test_commands_total counter'));
    assert.ok(output.includes('test_commands_total{command="ping",status="success"} 2'));
    assert.ok(output.includes('test_commands_total{command="help",status="error"} 1'));
  });

  test('Gauge: supports set, inc, dec, and resets', () => {
    const gauge = new Gauge({
      name: 'test_active_users',
      help: 'Current active users',
    });

    gauge.set(100);
    assert.strictEqual(gauge.get(), 100);

    gauge.inc(undefined, 15);
    assert.strictEqual(gauge.get(), 115);

    gauge.dec(undefined, 20);
    assert.strictEqual(gauge.get(), 95);

    const lines = gauge.toPrometheusLines();
    assert.ok(lines.includes('test_active_users 95'));

    gauge.reset();
    assert.strictEqual(gauge.get(), 0);
  });

  test('Histogram: computes buckets, count, sum, and +Inf boundary', () => {
    const hist = new Histogram({
      name: 'test_latency_seconds',
      help: 'Request latency',
      buckets: [0.1, 0.5, 1.0],
    });

    hist.observe(0.05); // <= 0.1, 0.5, 1.0
    hist.observe(0.3);  // <= 0.5, 1.0
    hist.observe(0.8);  // <= 1.0
    hist.observe(2.5);  // > 1.0, only +Inf

    const text = hist.toPrometheusLines().join('\n');
    assert.ok(text.includes('test_latency_seconds_bucket{le="0.1"} 1'));
    assert.ok(text.includes('test_latency_seconds_bucket{le="0.5"} 2'));
    assert.ok(text.includes('test_latency_seconds_bucket{le="1"} 3'));
    assert.ok(text.includes('test_latency_seconds_bucket{le="+Inf"} 4'));
    assert.ok(text.includes('test_latency_seconds_count 4'));
    assert.ok(text.includes('test_latency_seconds_sum 3.65'));
  });

  test('MetricsRegistry: provides standard bot metrics and generates complete scrape text', () => {
    const registry = new MetricsRegistry();

    registry.commandsTotal.inc({ command: 'ping', status: 'success' }, 5);
    registry.gatewayPingMs.set(42);
    registry.guildsCount.set(12);

    const scrape = registry.toPrometheusText();
    assert.ok(scrape.includes('cordcraft_commands_total{command="ping",status="success"} 5'));
    assert.ok(scrape.includes('cordcraft_gateway_ping_ms 42'));
    assert.ok(scrape.includes('cordcraft_guilds_count 12'));
  });

  test('HealthManager: /metrics endpoint responds with text/plain Prometheus payload', async () => {
    const mockClient = {
      ws: { status: 0, ping: 35 },
      guilds: { cache: { size: 10 } },
      users: { cache: { size: 500 } },
      metrics: new MetricsRegistry(),
      logger: { info: () => {}, error: () => {} },
    } as any;

    mockClient.metrics.commandsTotal.inc({ command: 'stats', status: 'success' }, 3);

    const health = new HealthManager(mockClient);
    const server = health.listen({ port: 19890 });

    let responseData = '';
    let responseStatus = 0;
    let contentType = '';

    const fakeReq = { url: '/metrics', method: 'GET' } as any;
    const fakeRes = {
      writeHead: (status: number, headers: any) => {
        responseStatus = status;
        contentType = headers['Content-Type'];
      },
      end: (data: string) => {
        responseData = data;
      },
    } as any;

    server.emit('request', fakeReq, fakeRes);

    assert.strictEqual(responseStatus, 200);
    assert.ok(contentType.includes('text/plain'));
    assert.ok(responseData.includes('cordcraft_commands_total{command="stats",status="success"} 3'));

    await health.closeHttpServer();
  });
});

describe('Sharding & Cross-Process IPC', () => {
  test('ShardingCoordinator: manages broadcasts and cross-shard events', () => {
    const coordinator = new ShardingCoordinator();

    // Setup 2 mock shards
    const shard0Process = new EventEmitter() as any;
    shard0Process.id = 0;
    const shard1Process = new EventEmitter() as any;
    shard1Process.id = 1;

    coordinator.registerShard(shard0Process);
    coordinator.registerShard(shard1Process);
    assert.strictEqual(coordinator.totalShards, 2);

    // Track messages received on shard1
    const shard1Messages: any[] = [];
    shard1Process.send = (msg: any) => shard1Messages.push(msg);
    shard0Process.send = (_msg: any) => {};

    // Shard 0 emits a broadcast through coordinator
    shard0Process.emit('message', {
      id: 'msg_1',
      type: 'BROADCAST',
      sourceShardId: 0,
      event: 'user_level_up',
      payload: { userId: '123', level: 10 },
    });

    assert.strictEqual(shard1Messages.length, 1);
    assert.strictEqual(shard1Messages[0].event, 'user_level_up');
    assert.strictEqual(shard1Messages[0].payload.level, 10);
  });

  test('ShardingCoordinator: evaluates scripts across all shards and aggregates results', async () => {
    const coordinator = new ShardingCoordinator();

    const shard0 = new EventEmitter() as any;
    shard0.id = 0;
    shard0.send = (msg: any) => {
      if (msg.type === 'EVAL_REQUEST') {
        shard0.emit('message', {
          id: msg.id,
          type: 'EVAL_RESPONSE',
          sourceShardId: 0,
          payload: { shardId: 0, guildCount: 50 },
        });
      }
    };

    const shard1 = new EventEmitter() as any;
    shard1.id = 1;
    shard1.send = (msg: any) => {
      if (msg.type === 'EVAL_REQUEST') {
        shard1.emit('message', {
          id: msg.id,
          type: 'EVAL_RESPONSE',
          sourceShardId: 1,
          payload: { shardId: 1, guildCount: 75 },
        });
      }
    };

    coordinator.registerShard(shard0);
    coordinator.registerShard(shard1);

    const results = await coordinator.evalAll<{ shardId: number; guildCount: number }>(
      'client.guilds.cache.size'
    );

    assert.strictEqual(results.length, 2);
    assert.strictEqual(results[0]?.guildCount, 50);
    assert.strictEqual(results[1]?.guildCount, 75);
  });
});

describe('Discord Mass-Action Queue', () => {
  test('executes batch tasks with concurrency, progress tracking, and draining', async () => {
    const queue = new MassActionQueue<number, string>({
      concurrency: 2,
      delayBetweenTasksMs: 5,
    });

    const progressReports: number[] = [];
    queue.on('progress', (p) => progressReports.push(p.completed));

    const results = await queue.addAll([1, 2, 3, 4], async (num) => {
      return `Processed #${num}`;
    });

    assert.deepStrictEqual(results, [
      'Processed #1',
      'Processed #2',
      'Processed #3',
      'Processed #4',
    ]);
    assert.deepStrictEqual(progressReports, [1, 2, 3, 4]);
    assert.strictEqual(queue.completed, 4);
    assert.strictEqual(queue.running, 0);
  });

  test('retries on failure and backoffs before completing', async () => {
    const queue = new MassActionQueue<string, string>({
      concurrency: 1,
      maxRetries: 2,
      initialRetryDelayMs: 20,
    });

    let attempts = 0;
    const result = await queue.add('critical_role_assign', async () => {
      attempts++;
      if (attempts < 2) {
        throw new Error('Rate limit 429');
      }
      return 'Success on retry';
    });

    assert.strictEqual(result, 'Success on retry');
    assert.strictEqual(attempts, 2);
  });

  test('pauses, resumes, and drains properly', async () => {
    const queue = new MassActionQueue<number, number>({
      concurrency: 1,
      delayBetweenTasksMs: 5,
    });

    queue.pause();
    assert.strictEqual(queue.paused, true);

    let executed = false;
    const promise = queue.add(42, async (val) => {
      executed = true;
      return val * 2;
    });

    // While paused, task must not execute
    await new Promise((r) => setTimeout(r, 20));
    assert.strictEqual(executed, false);

    queue.resume();
    assert.strictEqual(queue.paused, false);

    const result = await promise;
    assert.strictEqual(result, 84);
    assert.strictEqual(executed, true);
  });
});

describe('High-Level Event Diffing & Audit Log Matcher', () => {
  test('EventDiffEngine: emits memberRoleAdd and memberRoleRemove', () => {
    const engine = new EventDiffEngine();

    const role1 = { id: 'r1', name: 'Admin' } as any;
    const role2 = { id: 'r2', name: 'VIP' } as any;

    const oldRoles = new Map([['r1', role1]]);
    const newRoles = new Map([['r1', role1], ['r2', role2]]);

    const oldMember = { nickname: 'Alex', roles: { cache: oldRoles }, premiumSince: null } as any;
    const newMember = { nickname: 'Alex', roles: { cache: newRoles }, premiumSince: null } as any;

    let addedRoleName = '';
    engine.on('memberRoleAdd', (_member, role) => {
      addedRoleName = role.name;
    });

    engine.diffGuildMember(oldMember, newMember);
    assert.strictEqual(addedRoleName, 'VIP');

    // Test Role removal
    let removedRoleName = '';
    engine.on('memberRoleRemove', (_member, role) => {
      removedRoleName = role.name;
    });

    engine.diffGuildMember(newMember, oldMember);
    assert.strictEqual(removedRoleName, 'VIP');
  });

  test('EventDiffEngine: emits nickname change and nitro boost events', () => {
    const engine = new EventDiffEngine();

    let oldNickCaptured = '';
    let newNickCaptured = '';
    engine.on('memberNicknameChange', (_m, oldNick, newNick) => {
      oldNickCaptured = oldNick ?? '';
      newNickCaptured = newNick ?? '';
    });

    let boostEmitted = false;
    engine.on('memberBoost', () => {
      boostEmitted = true;
    });

    const oldMember = { nickname: 'Bob', roles: { cache: new Map() }, premiumSince: null } as any;
    const newMember = { nickname: 'Bobby', roles: { cache: new Map() }, premiumSince: new Date() } as any;

    engine.diffGuildMember(oldMember, newMember);
    assert.strictEqual(oldNickCaptured, 'Bob');
    assert.strictEqual(newNickCaptured, 'Bobby');
    assert.strictEqual(boostEmitted, true);
  });

  test('EventDiffEngine: emits voiceChannelJoin, voiceChannelLeave, voiceChannelSwitch', () => {
    const engine = new EventDiffEngine();

    const chanA = { id: 'c1', name: 'General' } as any;
    const chanB = { id: 'c2', name: 'Gaming' } as any;
    const member = { id: 'm1' } as any;

    let eventType = '';
    engine.on('voiceChannelJoin', () => { eventType = 'join'; });
    engine.on('voiceChannelLeave', () => { eventType = 'leave'; });
    engine.on('voiceChannelSwitch', () => { eventType = 'switch'; });

    // Join
    engine.diffVoiceState({ channel: null, member } as any, { channel: chanA, member } as any);
    assert.strictEqual(eventType, 'join');

    // Switch
    engine.diffVoiceState({ channel: chanA, member } as any, { channel: chanB, member } as any);
    assert.strictEqual(eventType, 'switch');

    // Leave
    engine.diffVoiceState({ channel: chanB, member } as any, { channel: null, member } as any);
    assert.strictEqual(eventType, 'leave');
  });

  test('AuditLogMatcher: finds executor matching targetId and action', async () => {
    const matcher = new AuditLogMatcher();

    const mockGuild = {
      fetchAuditLogs: async () => ({
        entries: new Map([
          [
            'entry_1',
            {
              id: 'entry_1',
              action: 20, // Member Kick
              targetId: 'user_target_999',
              executor: { id: 'mod_1', username: 'SuperMod' },
              createdTimestamp: Date.now() - 500,
            },
          ],
        ]),
      }),
    } as any;

    const entry = await matcher.findExecutor(mockGuild, 20, 'user_target_999');
    assert.ok(entry !== null);
    assert.strictEqual(entry?.executor?.username, 'SuperMod');
  });
});

describe('Fluent UI DSL & Inline Component Handlers', () => {
  test('Markdown: produces valid Discord formatted markdown strings', () => {
    assert.strictEqual(Markdown.bold('Hello'), '**Hello**');
    assert.strictEqual(Markdown.italic('World'), '*World*');
    assert.strictEqual(Markdown.code('npm test'), '`npm test`');
    assert.strictEqual(Markdown.codeBlock('const x = 1;', 'ts'), '```ts\nconst x = 1;\n```');
    assert.strictEqual(Markdown.userMention('12345'), '<@12345>');
    assert.strictEqual(Markdown.channelMention('67890'), '<#67890>');
    assert.strictEqual(Markdown.roleMention('99999'), '<@&99999>');
    assert.strictEqual(Markdown.spoiler('Secret'), '||Secret||');
    assert.strictEqual(Markdown.timestamp(1700000000, 'R'), '<t:1700000000:R>');
  });

  test('SmartEmbed: supports addFieldIf, presets, and color assignment', () => {
    const embed = SmartEmbed.success('Operation Successful', 'All items updated')
      .addFieldIf(true, 'Status', 'Active', true)
      .addFieldIf(false, 'Ignored', 'Not active')
      .setTimestampNow();

    const data = embed.toJSON();
    assert.strictEqual(data.title, '✅ Operation Successful');
    assert.strictEqual(data.description, 'All items updated');
    assert.strictEqual(data.fields?.length, 1);
    assert.strictEqual(data.fields?.[0]?.name, 'Status');
    assert.strictEqual(data.fields?.[0]?.value, 'Active');
    assert.strictEqual(data.color, 0x57f287);
  });

  test('InlineButton: auto-registers with ComponentManager and unregisters after maxUses', async () => {
    const mockClient = {
      components: {
        registeredButtons: [] as any[],
        registerButton: function(def: any) { this.registeredButtons.push(def); },
        unregister: function(def: any) {
          const idx = this.registeredButtons.indexOf(def);
          if (idx !== -1) this.registeredButtons.splice(idx, 1);
        },
      },
    } as any;

    let clicked = false;
    const button = InlineButton.primary(mockClient, 'Click Me', async () => {
      clicked = true;
    }, { maxUses: 1 });

    const btnData = button.toJSON() as any;
    assert.strictEqual(btnData.label, 'Click Me');
    assert.match(btnData.custom_id, /__cc_btn_/);
    assert.strictEqual(mockClient.components.registeredButtons.length, 1);

    // Simulate button interaction
    const registered = mockClient.components.registeredButtons[0];
    await registered.run({ user: { id: 'u1' } });

    assert.strictEqual(clicked, true);
    // After 1 use (maxUses: 1), must automatically unregister
    assert.strictEqual(mockClient.components.registeredButtons.length, 0);
  });

  test('InlineActionRow: constructs rows of inline buttons', () => {
    const mockClient = {
      components: {
        registerButton: () => {},
        registerSelectMenu: () => {},
        unregister: () => {},
      },
    } as any;

    const row = InlineActionRow.buttons(
      mockClient,
      { label: 'Yes', onClick: () => {} },
      { label: 'No', onClick: () => {} }
    );

    const rowData = row.toJSON();
    assert.strictEqual(rowData.components.length, 2);
    assert.strictEqual((rowData.components[0] as any).label, 'Yes');
    assert.strictEqual((rowData.components[1] as any).label, 'No');
  });
});
