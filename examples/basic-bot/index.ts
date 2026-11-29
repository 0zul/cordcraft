import {
  BotClient,
  defineCommand,
  defineEvent,
  defineButton,
  ApplicationCommandOptionType,
  GatewayIntentBits,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  CustomEmbed,
  type Identifiable,
} from '../../src/index.js';
import dotenv from 'dotenv';

dotenv.config();

// 1. Define our strongly-typed database models
interface UserEconomy extends Identifiable {
  id: string; // User ID
  username: string;
  balance: number;
  bank: number;
  dailyStreak: number;
  lastDaily?: number;
}

interface GuildSettings {
  prefix: string;
  announcementChannelId?: string;
  economyEnabled: boolean;
}

// 2. Initialize the BotClient with SQLite (or MongoDB, Postgres, MySQL)
const client = new BotClient({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
  ],
  ownerIds: ['123456789012345678'], // Replace with your Discord User ID
  database: {
    driver: 'sqlite',
    filename: './bot.sqlite',
  },
  logger: {
    tag: 'EconomyBot',
    level: 'debug',
  },
  autoDeployCommands: process.env.DISCORD_GUILD_ID, // Deploys to test guild on startup
});

// 3. Define typed slash commands
const pingCommand = defineCommand({
  name: 'ping',
  description: 'Check bot latency and database connection status',
  cooldown: 3,
  run: async (ctx) => {
    const start = Date.now();
    // Quick test on database
    await ctx.db.getKeyValueStore('health').set('ping', Date.now());
    const dbLatency = Date.now() - start;

    await ctx.reply({
      content: `🏓 **Pong!**\n• Gateway Latency: \`${ctx.client.ws.ping}ms\`\n• Database Latency (${ctx.db.driver}): \`${dbLatency}ms\``,
    });
  },
});

const balanceCommand = defineCommand({
  name: 'balance',
  description: 'View your or another user\'s coin balance',
  options: [
    {
      name: 'user',
      description: 'The user whose balance to view',
      type: ApplicationCommandOptionType.User,
      required: false,
    },
  ],
  run: async (ctx) => {
    const target = ctx.getUser('user') ?? ctx.user;
    const users = ctx.getRepository<UserEconomy>('user_economy');

    const profile = await users.findById(target.id);
    const balance = profile?.balance ?? 0;
    const bank = profile?.bank ?? 0;

    const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder()
        .setCustomId(`economy:daily:${target.id}`)
        .setLabel('Claim Daily')
        .setStyle(ButtonStyle.Success)
        .setDisabled(target.id !== ctx.user.id),
    );

    const embed = CustomEmbed.info(
      `${target.username}'s Wallet`,
      `💰 **Wallet:** ${balance.toLocaleString()} coins\n🏦 **Bank:** ${bank.toLocaleString()} coins\n💎 **Total:** ${(balance + bank).toLocaleString()} coins`,
    );

    await ctx.reply({ embeds: [embed], components: [row] });
  },
});

const dailyCommand = defineCommand({
  name: 'daily',
  description: 'Claim your free daily coin reward',
  run: async (ctx) => {
    const users = ctx.getRepository<UserEconomy>('user_economy');
    const existing = await users.findById(ctx.user.id);

    const now = Date.now();
    const oneDay = 24 * 60 * 60 * 1000;

    if (existing?.lastDaily && now - existing.lastDaily < oneDay) {
      const remainingMs = oneDay - (now - existing.lastDaily);
      const hours = Math.floor(remainingMs / (60 * 60 * 1000));
      const minutes = Math.floor((remainingMs % (60 * 60 * 1000)) / (60 * 1000));
      await ctx.replyWarning(
        'Daily Already Claimed',
        `You can claim your next daily reward in **${hours}h ${minutes}m**.`,
      );
      return;
    }

    const reward = 250;
    await users.upsert(ctx.user.id, {
      id: ctx.user.id,
      username: ctx.user.username,
      balance: (existing?.balance ?? 0) + reward,
      dailyStreak: (existing?.dailyStreak ?? 0) + 1,
      lastDaily: now,
    });

    await ctx.replySuccess(
      'Daily Reward Claimed!',
      `You received **+${reward} coins**! Streak: **${(existing?.dailyStreak ?? 0) + 1} days**.`,
    );
  },
});

const leaderboardCommand = defineCommand({
  name: 'leaderboard',
  description: 'View the richest users in the server',
  run: async (ctx) => {
    const users = ctx.getRepository<UserEconomy>('user_economy');
    const topUsers = await users.find(undefined, {
      sort: { balance: 'desc' },
      limit: 25,
    });

    if (topUsers.length === 0) {
      await ctx.replyInfo('Leaderboard', 'No user profiles found yet!');
      return;
    }

    // Split users into pages of 5
    const pageSize = 5;
    const pages: CustomEmbed[] = [];
    for (let i = 0; i < topUsers.length; i += pageSize) {
      const chunk = topUsers.slice(i, i + pageSize);
      const description = chunk
        .map((u, idx) => `**#${i + idx + 1}** ${u.username} — 💰 ${u.balance.toLocaleString()} coins`)
        .join('\n');

      const pageEmbed = CustomEmbed.info('🏆 Wealth Leaderboard', description);
      pages.push(pageEmbed as any);
    }

    // Use built-in interactive paginator!
    await ctx.paginate(pages as any);
  },
});

// 4. Define interactive Button component handlers
const dailyButton = defineButton('economy:daily:{userId}', async (ctx) => {
  if (ctx.params.userId !== ctx.user.id) {
    await ctx.replyError('Unauthorized', 'This button is not for you!', true);
    return;
  }

  const users = ctx.client.database.getRepository<UserEconomy>('user_economy');
  const existing = await users.findById(ctx.user.id);
  const reward = 250;

  await users.upsert(ctx.user.id, {
    id: ctx.user.id,
    username: ctx.user.username,
    balance: (existing?.balance ?? 0) + reward,
  });

  await ctx.replySuccess('Claimed!', `Claimed ${reward} coins via button!`);
});

// 5. Define typed Events
const readyEvent = defineEvent('ready', (c) => {
  c.logger.info(`🤖 Bot is ready! Logged in as ${c.user?.tag}`);
  c.logger.info(`Connected to database driver: ${c.database.driver}`);
}, { once: true });

// 6. Register everything
client.commands.registerMany([
  pingCommand,
  balanceCommand,
  dailyCommand,
  leaderboardCommand,
]);
client.components.registerButton(dailyButton);
client.events.register(readyEvent);

// 7. Start the bot!
// client.start(process.env.DISCORD_TOKEN);
console.log('Bot configuration ready. Call client.start() with your Discord bot token.');
