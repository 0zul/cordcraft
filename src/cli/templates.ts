import { getCliVersion } from './version.js';

export type PackageManager = 'bun' | 'npm' | 'pnpm';
export type SingleDatabaseDriver = 'sqlite' | 'postgres' | 'mysql' | 'mongodb';
export type DatabaseChoice = SingleDatabaseDriver | 'multi';
export type TemplatePreset = 'minimal' | 'standard' | 'full';
export type OptionalFeature = 'redis' | 'music' | 'i18n' | 'health' | 'webhooks' | 'testing';

export interface MultiDbSelection {
  primary: SingleDatabaseDriver;
  secondary: SingleDatabaseDriver;
  secondaryName?: string;
}

export interface InitOptions {
  projectName: string;
  packageManager: PackageManager;
  database: DatabaseChoice;
  /** Primary & secondary driver choices when `database === 'multi'` */
  multiDb?: MultiDbSelection;
  features: OptionalFeature[];
  template: TemplatePreset;
  /** Version or path specifier for the cordcraft dependency (defaults to running CLI version) */
  cordcraftSpecifier?: string;
}

export type GeneratorType = 'command' | 'event' | 'guard' | 'component' | 'task';

export interface GenerateOptions {
  type: GeneratorType;
  name: string;
  /** Sub-kind: e.g. 'slash' | 'subcommands' | 'user' | 'message', 'button' | 'select' | 'modal', 'discord' | 'highlevel', 'cron' | 'interval' */
  variant?: string;
  /** Target source directory (defaults to 'src') */
  srcDir?: string;
}

export function toPascalCase(input: string): string {
  return input
    .replace(/[^a-zA-Z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join('');
}

export function toKebabCase(input: string): string {
  return input
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase();
}

export function sanitizePackageName(name: string): string {
  return toKebabCase(name) || 'cordcraft-bot';
}

function addSingleDriverDeps(
  driver: SingleDatabaseDriver,
  pm: PackageManager,
  deps: Record<string, string>,
  devDeps: Record<string, string>,
): void {
  // On Bun, SQLite uses native `bun:sqlite` and PostgreSQL/MySQL use native `Bun.SQL`
  switch (driver) {
    case 'sqlite':
      if (pm !== 'bun') {
        deps['better-sqlite3'] = '^11.8.1';
        devDeps['@types/better-sqlite3'] = '^7.6.12';
      }
      break;
    case 'postgres':
      if (pm !== 'bun') {
        deps['pg'] = '^8.13.3';
        devDeps['@types/pg'] = '^8.11.11';
      }
      break;
    case 'mysql':
      if (pm !== 'bun') {
        deps['mysql2'] = '^3.12.0';
      }
      break;
    case 'mongodb':
      deps['mongodb'] = '^6.13.0';
      break;
  }
}

function getDbDependencies(opts: InitOptions): {
  deps: Record<string, string>;
  devDeps: Record<string, string>;
} {
  const deps: Record<string, string> = {};
  const devDeps: Record<string, string> = {};

  if (opts.database === 'multi') {
    const primary = opts.multiDb?.primary ?? 'postgres';
    const secondary = opts.multiDb?.secondary ?? 'mongodb';
    addSingleDriverDeps(primary, opts.packageManager, deps, devDeps);
    addSingleDriverDeps(secondary, opts.packageManager, deps, devDeps);
  } else {
    addSingleDriverDeps(opts.database, opts.packageManager, deps, devDeps);
  }

  return { deps, devDeps };
}

function generatePackageJson(opts: InitOptions): string {
  const pkgName = sanitizePackageName(opts.projectName);
  const { deps: dbDeps, devDeps: dbDevDeps } = getDbDependencies(opts);

  const dependencies: Record<string, string> = {
    cordcraft: opts.cordcraftSpecifier ?? `^${getCliVersion()}`,
    'discord.js': '^14.18.0',
    ...dbDeps,
  };

  if (opts.features.includes('redis')) {
    dependencies['ioredis'] = '^5.4.0';
  }

  const devDependencies: Record<string, string> = {
    '@types/node': '^22.13.5',
    typescript: '^5.7.3',
    ...dbDevDeps,
  };

  if (opts.packageManager !== 'bun') {
    devDependencies['tsx'] = '^4.19.3';
  }

  const scripts: Record<string, string> =
    opts.packageManager === 'bun'
      ? {
          dev: 'NODE_ENV=development bun run src/index.ts',
          start: 'bun run src/index.ts',
          build: 'tsc',
          ...(opts.features.includes('testing') ? { test: 'bun test src/tests' } : {}),
        }
      : {
          dev: 'tsx watch src/index.ts',
          start: 'node dist/index.js',
          build: 'tsc',
          ...(opts.features.includes('testing')
            ? { test: 'tsx --test src/tests/**/*.test.ts' }
            : {}),
        };

  return (
    JSON.stringify(
      {
        name: pkgName,
        version: '0.1.0',
        private: true,
        type: 'module',
        scripts,
        dependencies,
        devDependencies,
      },
      null,
      2,
    ) + '\n'
  );
}

function generateTsConfig(): string {
  return (
    JSON.stringify(
      {
        compilerOptions: {
          target: 'ES2022',
          module: 'NodeNext',
          moduleResolution: 'NodeNext',
          outDir: './dist',
          rootDir: './src',
          strict: true,
          esModuleInterop: true,
          skipLibCheck: true,
          forceConsistentCasingInFileNames: true,
        },
        include: ['src/**/*'],
        exclude: ['node_modules', 'dist'],
      },
      null,
      2,
    ) + '\n'
  );
}

function envLinesForDriver(driver: SingleDatabaseDriver, suffix = ''): string[] {
  const s = suffix ? `_${suffix.toUpperCase()}` : '';
  switch (driver) {
    case 'sqlite':
      return [`SQLITE_FILE${s}=./data/${suffix ? `${suffix}.sqlite` : 'bot.sqlite'}`];
    case 'postgres':
      return [`DATABASE_URL${s}=postgres://postgres:password@localhost:5432/${suffix ? `bot_${suffix}` : 'discord_bot'}`];
    case 'mysql':
      return [
        `MYSQL_HOST${s}=localhost`,
        `MYSQL_PORT${s}=3306`,
        `MYSQL_USER${s}=root`,
        `MYSQL_PASSWORD${s}=password`,
        `MYSQL_DATABASE${s}=${suffix ? `bot_${suffix}` : 'discord_bot'}`,
      ];
    case 'mongodb':
      return [
        `MONGO_URI${s}=mongodb://localhost:27017`,
        `MONGO_DB${s}=${suffix ? `bot_${suffix}` : 'discord_bot'}`,
      ];
  }
}

function connectionBlockForDriver(
  driver: SingleDatabaseDriver,
  indent: string,
  suffix = '',
): string[] {
  const s = suffix ? `_${suffix.toUpperCase()}` : '';
  switch (driver) {
    case 'sqlite':
      return [
        `${indent}driver: 'sqlite',`,
        `${indent}filename: process.env.SQLITE_FILE${s} ?? './data/${suffix ? `${suffix}.sqlite` : 'bot.sqlite'}',`,
      ];
    case 'postgres':
      return [
        `${indent}driver: 'postgres',`,
        `${indent}connectionString: process.env.DATABASE_URL${s},`,
      ];
    case 'mysql':
      return [
        `${indent}driver: 'mysql',`,
        `${indent}host: process.env.MYSQL_HOST${s} ?? 'localhost',`,
        `${indent}port: Number(process.env.MYSQL_PORT${s} ?? 3306),`,
        `${indent}user: process.env.MYSQL_USER${s} ?? 'root',`,
        `${indent}password: process.env.MYSQL_PASSWORD${s} ?? '',`,
        `${indent}database: process.env.MYSQL_DATABASE${s} ?? '${suffix ? `bot_${suffix}` : 'discord_bot'}',`,
      ];
    case 'mongodb':
      return [
        `${indent}driver: 'mongodb',`,
        `${indent}uri: process.env.MONGO_URI${s} ?? 'mongodb://localhost:27017',`,
        `${indent}dbName: process.env.MONGO_DB${s} ?? '${suffix ? `bot_${suffix}` : 'discord_bot'}',`,
      ];
  }
}

function generateEnvExample(opts: InitOptions): string {
  const lines: string[] = [
    '# Discord Credentials',
    'DISCORD_TOKEN=your_bot_token_here',
    'DISCORD_CLIENT_ID=your_client_id_here',
    'DISCORD_OWNER_IDS=your_user_id_here',
    '',
    '# Logging',
    'LOG_LEVEL=info',
    '',
  ];

  if (opts.database === 'multi') {
    const primary = opts.multiDb?.primary ?? 'postgres';
    const secondary = opts.multiDb?.secondary ?? 'mongodb';
    const secondaryName = opts.multiDb?.secondaryName || 'analytics';
    const sameDriver = primary === secondary;
    lines.push(
      `# Multi-Database Setup (primary: ${primary}, ${secondaryName}: ${secondary})`,
      ...envLinesForDriver(primary),
      ...envLinesForDriver(secondary, sameDriver ? secondaryName : ''),
      '',
    );
  } else {
    lines.push(
      `# Database (${opts.database})`,
      `DB_DRIVER=${opts.database}`,
      ...envLinesForDriver(opts.database),
      '',
    );
  }

  if (opts.features.includes('redis')) {
    lines.push(
      '# Redis Cache (optional)',
      'REDIS_HOST=127.0.0.1',
      'REDIS_PORT=6379',
      'REDIS_PASSWORD=',
      '',
    );
  }

  if (opts.features.includes('music')) {
    lines.push(
      '# Music Engine (Lavalink / NodeLink)',
      'LAVALINK_HOST=localhost',
      'LAVALINK_PORT=2333',
      'LAVALINK_PASSWORD=youshallnotpass',
      '',
    );
  }

  if (opts.features.includes('health') || opts.features.includes('webhooks')) {
    lines.push('# HTTP Probe & Webhooks Server', 'PORT=8080', '');
  }

  if (opts.features.includes('webhooks')) {
    lines.push('# External Webhooks', 'TOPGG_WEBHOOK_SECRET=your_topgg_secret', '');
  }

  return lines.join('\n');
}

function generateIndexTs(opts: InitOptions): string {
  const hasRedis = opts.features.includes('redis');
  const hasI18n = opts.features.includes('i18n');
  const hasHealth = opts.features.includes('health');
  const hasWebhooks = opts.features.includes('webhooks');
  const hasMusic = opts.features.includes('music');

  const lines: string[] = [
    `import path from 'node:path';`,
    `import { fileURLToPath } from 'node:url';`,
    `import { BotClient, GatewayIntentBits } from 'cordcraft';`,
    '',
    `const __dirname = path.dirname(fileURLToPath(import.meta.url));`,
    '',
    `const client = new BotClient({`,
    `  intents: [`,
    `    GatewayIntentBits.Guilds,`,
    ...(hasMusic ? [`    GatewayIntentBits.GuildVoiceStates,`] : []),
    `  ],`,
    `  autoDeployCommands: true,`,
  ];

  if (opts.database === 'multi') {
    const primary = opts.multiDb?.primary ?? 'postgres';
    const secondary = opts.multiDb?.secondary ?? 'mongodb';
    const secondaryName = opts.multiDb?.secondaryName || 'analytics';
    const sameDriver = primary === secondary;
    lines.push(
      `  database: {`,
      `    default: 'main',`,
      `    connections: {`,
      `      main: {`,
      ...connectionBlockForDriver(primary, '        '),
      `      },`,
      `      ${secondaryName}: {`,
      ...connectionBlockForDriver(secondary, '        ', sameDriver ? secondaryName : ''),
      `      },`,
      `    },`,
      `    routing: {`,
      `      repositories: {`,
      `        audit_logs: '${secondaryName}',`,
      `        'metrics_*': '${secondaryName}',`,
      `      },`,
      `    },`,
      `  },`,
    );
  }

  if (hasRedis) {
    lines.push(
      `  cache: {`,
      `    driver: 'redis',`,
      `    defaultTTL: 300,`,
      `    redis: {`,
      `      host: process.env.REDIS_HOST ?? '127.0.0.1',`,
      `      port: Number(process.env.REDIS_PORT ?? 6379),`,
      `      password: process.env.REDIS_PASSWORD || undefined,`,
      `      keyPrefix: '${sanitizePackageName(opts.projectName)}:',`,
      `    },`,
      `  },`,
    );
  }

  if (hasI18n) {
    lines.push(
      `  i18n: {`,
      `    defaultLocale: 'en-US',`,
      `    localesDir: path.join(__dirname, '..', 'locales'),`,
      `  },`,
    );
  }

  lines.push(`});`, '');

  if (hasWebhooks) {
    lines.push(
      `// External webhook listeners`,
      `if (process.env.TOPGG_WEBHOOK_SECRET) {`,
      `  client.webhooks.registerTopGG(process.env.TOPGG_WEBHOOK_SECRET, async (vote) => {`,
      `    client.logger.info(\`[Top.gg] Received upvote from user \${vote.user}\`);`,
      `  });`,
      `}`,
      '',
    );
  }

  if (hasHealth || hasWebhooks) {
    lines.push(
      `// Start embedded HTTP server (/health, /live, /ready, /metrics, and webhooks)`,
      `const port = Number(process.env.PORT ?? 8080);`,
      `client.health.listen(port);`,
      '',
    );
  }

  lines.push(
    `// Auto-load commands, events, and interactive components`,
    `await client.loadModules({`,
    `  commandsDir: path.join(__dirname, 'commands'),`,
    `  eventsDir: path.join(__dirname, 'events'),`,
    ...(opts.template !== 'minimal'
      ? [`  componentsDir: path.join(__dirname, 'components'),`]
      : []),
    `  watch: process.env.NODE_ENV === 'development',`,
    `});`,
    '',
    `await client.start();`,
    '',
  );

  return lines.join('\n');
}

function generatePingCommand(hasI18n: boolean): string {
  if (hasI18n) {
    return `import { defineCommand } from 'cordcraft';

export const PingCommand = defineCommand({
  name: 'ping',
  description: 'Check bot latency and gateway ping',
  cooldown: 3,
  run: async (ctx) => {
    const message = ctx.t('commands.ping.response', {
      latency: ctx.client.ws.ping,
    });
    await ctx.replySuccess('Pong!', message);
  },
});
`;
  }

  return `import { defineCommand } from 'cordcraft';

export const PingCommand = defineCommand({
  name: 'ping',
  description: 'Check bot latency and gateway ping',
  cooldown: 3,
  run: async (ctx) => {
    await ctx.replySuccess(
      'Pong!',
      \`Gateway Ping: \\\`\${ctx.client.ws.ping}ms\\\` | Database: \\\`\${ctx.client.database.driver}\\\`\`,
    );
  },
});
`;
}

function generateReadyEvent(): string {
  return `import { defineEvent } from 'cordcraft';

export const ReadyEvent = defineEvent(
  'ready',
  (client) => {
    client.logger.info(\`Logged in as \${client.user?.tag}! Serving \${client.guilds.cache.size} guilds.\`);
  },
  { once: true },
);
`;
}

function generateStatsCommand(): string {
  return `import { defineCommand } from 'cordcraft';

export const StatsCommand = defineCommand({
  name: 'stats',
  description: 'View bot diagnostics and health metrics',
  run: async (ctx) => {
    const health = await ctx.client.health.check();
    await ctx.replyInfo(
      'System Diagnostics',
      [
        \`**Status**: \${health.status.toUpperCase()}\`,
        \`**Gateway**: \${health.checks.discord.pingMs}ms (\${health.checks.discord.status})\`,
        \`**Database**: \${health.checks.database.driver} (\${health.checks.database.latencyMs ?? 'N/A'}ms)\`,
        \`**Memory RSS**: \${health.checks.memory.rssMB} MB\`,
        \`**Uptime**: \${Math.floor(health.uptimeSeconds / 60)}m\`,
      ].join('\\n'),
    );
  },
});
`;
}

function generateConfirmDemoCommand(): string {
  return `import { ButtonStyle, TextInputStyle } from 'discord.js';
import { defineCommand } from 'cordcraft';

export const FeedbackCommand = defineCommand({
  name: 'feedback',
  description: 'Submit feedback using an inline modal prompt',
  run: async (ctx) => {
    const modal = await ctx.askModal({
      title: 'Send Feedback',
      fields: [
        {
          customId: 'message',
          label: 'Your Feedback',
          style: TextInputStyle.Paragraph,
          required: true,
        },
      ],
    });

    if (!modal) return;
    await modal.replySuccess('Thank You!', \`Received: "\${modal.getText('message')}"\`, true);
  },
});

export const ConfirmDemoCommand = defineCommand({
  name: 'reset-demo',
  description: 'Demonstrate one-line ctx.confirm() dialog',
  run: async (ctx) => {
    const ok = await ctx.confirm({
      title: 'Confirm Action',
      description: 'Are you sure you want to proceed?',
      confirmLabel: 'Proceed',
      confirmStyle: ButtonStyle.Danger,
      confirmMessage: 'Confirmed!',
      cancelMessage: 'Cancelled.',
    });

    if (!ok) return;
    ctx.client.logger.info(\`User \${ctx.user.id} confirmed reset-demo.\`);
  },
});
`;
}

function generateExampleButton(): string {
  return `import { defineButton } from 'cordcraft';

export const ClaimRoleButton = defineButton('role:claim:{roleId}', async (ctx) => {
  const { roleId } = ctx.params;
  await ctx.replySuccess('Role Selected', \`Matched parameterized role ID: \\\`\${roleId}\\\`\`, true);
});
`;
}

function generateStarterTest(): string {
  return `import { describe, test } from 'node:test';
import * as assert from 'node:assert';
import { createTestClient, createMockCommandContext } from 'cordcraft/testing';
import { PingCommand } from '../commands/ping.js';

describe('PingCommand', () => {
  test('replies with Pong embed', async () => {
    const client = createTestClient();
    await client.database.connect();
    client.commands.register(PingCommand);

    const { interaction, recorded } = createMockCommandContext(client, {
      commandName: 'ping',
    });

    await client.commands.handleInteraction(interaction);

    assert.strictEqual(recorded.replies.length, 1);
    assert.ok(recorded.lastReply.embeds[0].toJSON().title.includes('Pong'));

    await client.database.disconnect();
  });
});
`;
}

/**
 * Generates the complete map of `{ relativePath: fileContent }` for `cordcraft init`.
 */
export function generateProjectFiles(opts: InitOptions): Record<string, string> {
  const files: Record<string, string> = {};
  const hasI18n = opts.features.includes('i18n');

  files['package.json'] = generatePackageJson(opts);
  files['tsconfig.json'] = generateTsConfig();
  files['.env.example'] = generateEnvExample(opts);
  files['.gitignore'] = ['node_modules/', 'dist/', '.env', 'data/', '*.sqlite', '*.log', ''].join(
    '\n',
  );
  files['src/index.ts'] = generateIndexTs(opts);
  files['src/commands/ping.ts'] = generatePingCommand(hasI18n);
  files['src/events/ready.ts'] = generateReadyEvent();

  if (opts.template === 'standard' || opts.template === 'full') {
    files['src/components/claimRole.ts'] = generateExampleButton();
    files['src/commands/stats.ts'] = generateStatsCommand();
  }

  if (opts.template === 'full') {
    files['src/commands/prompts.ts'] = generateConfirmDemoCommand();
  }

  if (hasI18n) {
    files['locales/en-US.json'] =
      JSON.stringify(
        {
          commands: {
            ping: {
              response: 'Gateway latency is {{latency}}ms.',
            },
          },
        },
        null,
        2,
      ) + '\n';
    files['locales/es-ES.json'] =
      JSON.stringify(
        {
          commands: {
            ping: {
              response: 'La latencia del gateway es de {{latency}}ms.',
            },
          },
        },
        null,
        2,
      ) + '\n';
  }

  if (opts.features.includes('testing')) {
    files['src/tests/ping.test.ts'] = generateStarterTest();
  }

  return files;
}

/**
 * Generates a single typed module file for `cordcraft generate <type> <name>`.
 */
export function generateModuleFile(opts: GenerateOptions): {
  relativePath: string;
  content: string;
} {
  const srcDir = opts.srcDir ?? 'src';
  const kebab = toKebabCase(opts.name);
  const pascal = toPascalCase(opts.name);
  const variant = opts.variant;

  switch (opts.type) {
    case 'command': {
      const relativePath = `${srcDir}/commands/${kebab}.ts`;
      if (variant === 'prefix') {
        return {
          relativePath,
          content: `import { definePrefixCommand } from 'cordcraft';

export const ${pascal}Command = definePrefixCommand({
  name: '${kebab}',
  aliases: [],
  description: 'Description for ${kebab}',
  cooldown: 3,
  run: async (ctx) => {
    const input = ctx.rawArgs || 'world';
    await ctx.replySuccess('${pascal}', \`Hello, \${input}!\`);
  },
});
`,
        };
      }
      if (variant === 'user') {
        return {
          relativePath,
          content: `import { defineUserCommand } from 'cordcraft';

export const ${pascal}Command = defineUserCommand({
  name: '${opts.name}',
  run: async (ctx) => {
    await ctx.replyInfo('${pascal}', \`Target user: \${ctx.targetUser.tag}\`, true);
  },
});
`,
        };
      }
      if (variant === 'message') {
        return {
          relativePath,
          content: `import { defineMessageCommand } from 'cordcraft';

export const ${pascal}Command = defineMessageCommand({
  name: '${opts.name}',
  run: async (ctx) => {
    await ctx.replyInfo('${pascal}', \`Message by \${ctx.targetMessage.author.tag}\`, true);
  },
});
`,
        };
      }
      if (variant === 'subcommands') {
        return {
          relativePath,
          content: `import { defineCommand } from 'cordcraft';

export const ${pascal}Command = defineCommand({
  name: '${kebab}',
  description: 'Manage ${kebab} settings',
  subcommands: {
    view: {
      description: 'View current ${kebab} status',
      run: async (ctx) => {
        await ctx.replyInfo('${pascal}', 'Current status...');
      },
    },
    update: {
      description: 'Update ${kebab} settings',
      run: async (ctx) => {
        await ctx.replySuccess('${pascal} Updated', 'Settings saved!');
      },
    },
  },
});
`,
        };
      }
      return {
        relativePath,
        content: `import { ApplicationCommandOptionType, defineCommand } from 'cordcraft';

export const ${pascal}Command = defineCommand({
  name: '${kebab}',
  description: 'Description for /${kebab}',
  cooldown: 3,
  options: [
    {
      name: 'input',
      description: 'Example input option',
      type: ApplicationCommandOptionType.String,
      required: false,
    },
  ],
  run: async (ctx) => {
    const input = ctx.getString('input') ?? 'world';
    await ctx.replySuccess('${pascal}', \`Hello, \${input}!\`);
  },
});
`,
      };
    }

    case 'event': {
      const relativePath = `${srcDir}/events/${kebab}.ts`;
      if (variant === 'highlevel') {
        return {
          relativePath,
          content: `import type { BotClient } from 'cordcraft';

export function register${pascal}Listener(client: BotClient): void {
  client.diffEngine.on('memberRoleAdd', (member, role) => {
    client.logger.info(\`[\${member.guild.name}] \${member.user.tag} received role "\${role.name}"\`);
  });
}
`,
        };
      }
      return {
        relativePath,
        content: `import { defineEvent } from 'cordcraft';

export const ${pascal}Event = defineEvent('guildCreate', async (client, guild) => {
  client.logger.info(\`Joined guild: \${guild.name} (\${guild.id})\`);
});
`,
      };
    }

    case 'guard': {
      return {
        relativePath: `${srcDir}/guards/${kebab}.ts`,
        content: `import { defineGuard } from 'cordcraft';

export const ${pascal}Guard = defineGuard(async (ctx) => {
  // Return true to allow execution, or reply & return false to block
  if (!ctx.guildId) {
    await ctx.replyError('Blocked', 'This command can only be used inside a server.', true);
    return false;
  }
  return true;
}, '${pascal}');
`,
      };
    }

    case 'component': {
      const relativePath = `${srcDir}/components/${kebab}.ts`;
      if (variant === 'select') {
        return {
          relativePath,
          content: `import { defineSelectMenu } from 'cordcraft';

export const ${pascal}Select = defineSelectMenu('${kebab}:{id}', async (ctx) => {
  const selected = ctx.values.join(', ');
  await ctx.replySuccess('Selection Received', \`ID: \${ctx.params.id} | Selected: \${selected}\`, true);
});
`,
        };
      }
      if (variant === 'modal') {
        return {
          relativePath,
          content: `import { defineModal } from 'cordcraft';

export const ${pascal}Modal = defineModal('${kebab}:{id}', async (ctx) => {
  const input = ctx.getText('input');
  await ctx.replySuccess('Submitted', \`ID: \${ctx.params.id} | Value: \${input}\`, true);
});
`,
        };
      }
      return {
        relativePath,
        content: `import { defineButton } from 'cordcraft';

export const ${pascal}Button = defineButton('${kebab}:{id}', async (ctx) => {
  await ctx.replySuccess('Clicked', \`Handled button for ID: \${ctx.params.id}\`, true);
});
`,
      };
    }

    case 'task': {
      const relativePath = `${srcDir}/tasks/${kebab}.ts`;
      if (variant === 'interval') {
        return {
          relativePath,
          content: `import type { BotClient } from 'cordcraft';

export function register${pascal}Task(client: BotClient): void {
  client.tasks.interval(
    '${kebab}',
    '5m',
    async () => {
      client.logger.info('[Task:${kebab}] Running scheduled interval...');
    },
    { runImmediately: false },
  );
}
`,
        };
      }
      return {
        relativePath,
        content: `import type { BotClient } from 'cordcraft';

export function register${pascal}Task(client: BotClient): void {
  client.tasks.schedule(
    '${kebab}',
    '0 0 * * *', // Daily at midnight
    async () => {
      client.logger.info('[Task:${kebab}] Running scheduled cron job...');
    },
    { runImmediately: false },
  );
}
`,
      };
    }
  }
}
