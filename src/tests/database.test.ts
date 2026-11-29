import { test, describe, before, after } from 'node:test';
import assert from 'node:assert';
import { DatabaseManager } from '../database/DatabaseManager.js';
import type { Identifiable } from '../database/types.js';

interface UserProfile extends Identifiable {
  id: string;
  username: string;
  coins: number;
  level: number;
  tags?: string[];
}

interface GuildConfig {
  prefix: string;
  welcomeChannelId: string;
  autoRole: boolean;
}

describe('DatabaseManager & SQLite Adapter', () => {
  let db: DatabaseManager;

  before(async () => {
    db = new DatabaseManager({
      driver: 'sqlite',
      filename: ':memory:',
    });
    await db.connect();
  });

  after(async () => {
    await db.disconnect();
  });

  test('should connect and report correct driver', () => {
    assert.strictEqual(db.isConnected(), true);
    assert.strictEqual(db.driver, 'sqlite');
  });

  test('Repository: create and findById', async () => {
    const users = db.getRepository<UserProfile>('users');

    const created = await users.create({
      id: 'user_1',
      username: 'Alice',
      coins: 100,
      level: 1,
    });

    assert.strictEqual(created.id, 'user_1');
    assert.strictEqual(created.username, 'Alice');

    const found = await users.findById('user_1');
    assert.ok(found);
    assert.strictEqual(found.id, 'user_1');
    assert.strictEqual(found.coins, 100);
  });

  test('Repository: createMany and count', async () => {
    const users = db.getRepository<UserProfile>('users');

    await users.createMany([
      { id: 'user_2', username: 'Bob', coins: 250, level: 2 },
      { id: 'user_3', username: 'Charlie', coins: 50, level: 1 },
      { id: 'user_4', username: 'Diana', coins: 500, level: 5 },
    ]);

    const total = await users.count();
    assert.strictEqual(total, 4);
  });

  test('Repository: filter with operators ($gt, $gte, $in, $like)', async () => {
    const users = db.getRepository<UserProfile>('users');

    // Filter by coins > 100
    const highCoins = await users.find({ coins: { $gt: 100 } });
    assert.strictEqual(highCoins.length, 2); // Bob (250) and Diana (500)

    // Filter by level in [1, 2]
    const lowLevel = await users.find({ level: { $in: [1, 2] } });
    assert.strictEqual(lowLevel.length, 3); // Alice, Bob, Charlie

    // Filter by username like '%li%'
    const likeUsers = await users.find({ username: { $like: '%li%' } });
    assert.strictEqual(likeUsers.length, 2); // Alice, Charlie
  });

  test('Repository: sorting and pagination', async () => {
    const users = db.getRepository<UserProfile>('users');

    const sorted = await users.find(undefined, {
      sort: { coins: 'desc' },
      limit: 2,
    });

    assert.strictEqual(sorted.length, 2);
    assert.strictEqual(sorted[0]?.username, 'Diana'); // 500
    assert.strictEqual(sorted[1]?.username, 'Bob'); // 250

    const page2 = await users.find(undefined, {
      sort: { coins: 'desc' },
      skip: 2,
      limit: 2,
    });

    assert.strictEqual(page2.length, 2);
    assert.strictEqual(page2[0]?.username, 'Alice'); // 100
    assert.strictEqual(page2[1]?.username, 'Charlie'); // 50
  });

  test('Repository: updateById and update with filter', async () => {
    const users = db.getRepository<UserProfile>('users');

    const updatedUser = await users.updateById('user_1', { coins: 150 });
    assert.ok(updatedUser);
    assert.strictEqual(updatedUser.coins, 150);

    const verified = await users.findById('user_1');
    assert.strictEqual(verified?.coins, 150);

    // Update level for users with coins >= 200
    const affected = await users.update({ coins: { $gte: 200 } }, { tags: ['vip'] });
    assert.strictEqual(affected, 2); // Bob and Diana

    const bob = await users.findById('user_2');
    assert.deepStrictEqual(bob?.tags, ['vip']);
  });

  test('Repository: upsert', async () => {
    const users = db.getRepository<UserProfile>('users');

    // Upsert new
    const eve = await users.upsert('user_5', {
      username: 'Eve',
      coins: 300,
      level: 3,
    });
    assert.strictEqual(eve.id, 'user_5');
    assert.strictEqual(eve.username, 'Eve');

    // Upsert existing
    const eveUpdated = await users.upsert('user_5', {
      coins: 350,
    });
    assert.strictEqual(eveUpdated.coins, 350);
    assert.strictEqual(eveUpdated.username, 'Eve');
  });

  test('Repository: delete and deleteById', async () => {
    const users = db.getRepository<UserProfile>('users');

    const deletedOne = await users.deleteById('user_5');
    assert.strictEqual(deletedOne, true);

    const afterDelete = await users.findById('user_5');
    assert.strictEqual(afterDelete, null);

    const deletedCount = await users.delete({ level: 1 });
    assert.strictEqual(deletedCount, 2); // Alice and Charlie
  });

  test('KeyValueStore: get, set, has, delete, all', async () => {
    const settings = db.getKeyValueStore<GuildConfig>('guild_settings');

    await settings.set('guild_123', {
      prefix: '!',
      welcomeChannelId: 'channel_987',
      autoRole: true,
    });

    const hasKey = await settings.has('guild_123');
    assert.strictEqual(hasKey, true);

    const val = await settings.get('guild_123');
    assert.ok(val);
    assert.strictEqual(val.prefix, '!');
    assert.strictEqual(val.autoRole, true);

    const all = await settings.all();
    assert.ok(all['guild_123']);

    const deleted = await settings.delete('guild_123');
    assert.strictEqual(deleted, true);

    const checkAgain = await settings.get('guild_123');
    assert.strictEqual(checkAgain, null);
  });
});
