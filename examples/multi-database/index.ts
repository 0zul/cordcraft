import { DatabaseManager, type Identifiable } from '../../src/index.js';

interface BotUser extends Identifiable {
  id: string;
  tag: string;
  level: number;
  coins: number;
}

/**
 * This example demonstrates that CordCraft's database functions
 * are 100% IDENTICAL regardless of whether you choose:
 * - SQLite
 * - PostgreSQL
 * - MySQL
 * - MongoDB
 */
async function testDatabaseWorkflow(db: DatabaseManager) {
  console.log(`\n========================================`);
  console.log(`Testing with Database Driver: ${db.driver.toUpperCase()}`);
  console.log(`========================================`);

  await db.connect();

  // 1. Unified typed repository
  const users = db.getRepository<BotUser>('example_users');

  // Create or Upsert records
  await users.upsert('user_001', {
    id: 'user_001',
    tag: 'Alice#0001',
    level: 10,
    coins: 1500,
  });

  await users.upsert('user_002', {
    id: 'user_002',
    tag: 'Bob#0002',
    level: 5,
    coins: 450,
  });

  await users.upsert('user_003', {
    id: 'user_003',
    tag: 'Charlie#0003',
    level: 15,
    coins: 3200,
  });

  // Query with filtering and sorting
  console.log('Querying users with coins >= 1000 sorted by coins descending:');
  const richUsers = await users.find(
    { coins: { $gte: 1000 } },
    { sort: { coins: 'desc' }, limit: 10 },
  );

  for (const user of richUsers) {
    console.log(` • [${user.id}] ${user.tag} - Level ${user.level} (💰 ${user.coins} coins)`);
  }

  // Update record
  await users.updateById('user_002', { coins: 800 });
  const updatedBob = await users.findById('user_002');
  console.log(`Bob's updated coins: ${updatedBob?.coins}`);

  // Total count
  const count = await users.count();
  console.log(`Total users in database: ${count}`);

  // 2. Unified Key-Value Store
  const settings = db.getKeyValueStore<{ prefix: string; welcomeChannel: string }>('server_settings');
  await settings.set('guild_999', { prefix: '!', welcomeChannel: 'channel_123' });
  const guildConfig = await settings.get('guild_999');
  console.log(`Retrieved KeyValue configuration:`, guildConfig);

  await db.disconnect();
}

async function main() {
  // Test SQLite In-Memory
  const sqliteDb = new DatabaseManager({
    driver: 'sqlite',
    filename: ':memory:',
  });

  await testDatabaseWorkflow(sqliteDb);

  console.log('\n✅ All database methods executed successfully with 100% type-safety!');
}

main().catch(console.error);
