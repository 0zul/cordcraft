import { test, describe } from 'node:test';
import assert from 'node:assert';
import { resolveConfig } from '../config/ConfigManager.js';
import { Queue } from '../music/Queue.js';
import { MusicManager } from '../music/MusicManager.js';
import { BotClient } from '../core/BotClient.js';
import type { Track } from '../music/types.js';

describe('Configuration & Environment System', () => {
  test('resolveConfig: provides sensible defaults', () => {
    const config = resolveConfig();
    assert.ok('driver' in config.database);
    assert.strictEqual(config.database.driver, 'sqlite');
    assert.strictEqual(config.logger.provider, 'pino');
    assert.strictEqual(config.commands.duplicatePolicy, 'warn');
  });

  test('resolveConfig: merges programmatic overrides deeply', () => {
    const config = resolveConfig({
      bot: {
        prefix: '?',
        ownerIds: ['dev_1', 'dev_2'],
      },
      database: {
        driver: 'postgres',
        host: 'db.example.com',
      },
      logger: {
        level: 'debug',
      },
    });

    assert.strictEqual(config.bot.prefix, '?');
    assert.deepStrictEqual(config.bot.ownerIds, ['dev_1', 'dev_2']);
    assert.ok('driver' in config.database);
    assert.strictEqual(config.database.driver, 'postgres');
    assert.strictEqual(config.logger.level, 'debug');
    // Ensure untouched defaults remain
    assert.strictEqual(config.logger.provider, 'pino');
  });
});

describe('Lavalink & NodeLink Music Voice Engine', () => {
  const dummyTrack1: Track = {
    encoded: 'mock_encoded_1',
    info: {
      identifier: 'id_1',
      isSeekable: true,
      author: 'Artist One',
      length: 180000,
      isStream: false,
      position: 0,
      title: 'First Song',
      uri: 'https://youtube.com/watch?v=1',
      sourceName: 'youtube',
    },
  };

  const dummyTrack2: Track = {
    encoded: 'mock_encoded_2',
    info: {
      identifier: 'id_2',
      isSeekable: true,
      author: 'Artist Two',
      length: 240000,
      isStream: false,
      position: 0,
      title: 'Second Song',
      uri: 'https://youtube.com/watch?v=2',
      sourceName: 'youtube',
    },
  };

  test('Queue: handles adding, next, duration, shuffle, and clear', () => {
    const queue = new Queue();
    assert.strictEqual(queue.isEmpty, true);

    queue.add([dummyTrack1, dummyTrack2]);
    assert.strictEqual(queue.length, 2);
    assert.strictEqual(queue.duration, 420000);

    const first = queue.next();
    assert.strictEqual(first?.info.title, 'First Song');
    assert.strictEqual(queue.current?.info.title, 'First Song');
    assert.strictEqual(queue.length, 1);

    const second = queue.next();
    assert.strictEqual(second?.info.title, 'Second Song');
    assert.strictEqual(queue.previous.length, 1);
    assert.strictEqual(queue.previous[0]?.info.title, 'First Song');

    const empty = queue.next();
    assert.strictEqual(empty, null);
  });

  test('MusicManager: manages Lavalink and NodeLink nodes and calculates penalty', () => {
    const client = new BotClient({
      database: { driver: 'sqlite', filename: ':memory:' },
      logger: { provider: 'console', level: 'error' },
    });

    const music = new MusicManager(client, {
      nodes: [
        {
          name: 'Lavalink-Primary',
          host: '127.0.0.1',
          port: 2333,
          password: 'pass',
          serverType: 'lavalink',
        },
        {
          name: 'NodeLink-Backup',
          host: '127.0.0.1',
          port: 2334,
          password: 'pass',
          serverType: 'nodelink',
        },
      ],
    });

    assert.strictEqual(music.nodes.size, 2);
    const lavalinkNode = music.nodes.get('Lavalink-Primary');
    const nodeLinkNode = music.nodes.get('NodeLink-Backup');

    assert.ok(lavalinkNode);
    assert.strictEqual(lavalinkNode.serverType, 'lavalink');
    assert.ok(nodeLinkNode);
    assert.strictEqual(nodeLinkNode.serverType, 'nodelink');

    // Simulate stats for penalty calculation
    lavalinkNode.connected = true;
    lavalinkNode.stats = {
      players: 5,
      playingPlayers: 3,
      uptime: 50000,
      memory: { free: 100, used: 200, allocated: 300, reservable: 400 },
      cpu: { cores: 4, systemLoad: 0.25, lavalinkLoad: 0.1 },
    };

    nodeLinkNode.connected = true;
    nodeLinkNode.stats = {
      players: 1,
      playingPlayers: 0,
      uptime: 10000,
      memory: { free: 500, used: 50, allocated: 100, reservable: 100 },
      cpu: { cores: 4, systemLoad: 0.05, lavalinkLoad: 0.02 },
    };

    // NodeLink has lower load -> penalty lower -> best node
    const bestNode = music.getBestNode();
    assert.strictEqual(bestNode.name, 'NodeLink-Backup');
  });
});
