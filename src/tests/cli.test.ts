import { describe, test } from 'node:test';
import * as assert from 'node:assert';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { parseArgs, getBoolFlag, getStringFlag } from '../cli/args.js';
import {
  generateProjectFiles,
  generateModuleFile,
  sanitizePackageName,
  toPascalCase,
  toKebabCase,
} from '../cli/templates.js';
import { runDoctorChecks } from '../cli/commands/doctor.js';

describe('CordCraft CLI', () => {
  test('parseArgs: parses positionals, long flags, short aliases, and key=value pairs', () => {
    const parsed = parseArgs([
      'init',
      'luma-bot',
      '--db',
      'multi',
      '--template=full',
      '--redis',
      '-y',
      '-g',
      '12345',
    ]);

    assert.deepStrictEqual(parsed.positionals, ['init', 'luma-bot']);
    assert.strictEqual(getStringFlag(parsed.flags, 'db'), 'multi');
    assert.strictEqual(getStringFlag(parsed.flags, 'template'), 'full');
    assert.strictEqual(getBoolFlag(parsed.flags, 'redis'), true);
    assert.strictEqual(getBoolFlag(parsed.flags, 'yes'), true);
    assert.strictEqual(getStringFlag(parsed.flags, 'guild'), '12345');
  });

  test('case and package name helpers normalize names cleanly', () => {
    assert.strictEqual(toPascalCase('ban-user'), 'BanUser');
    assert.strictEqual(toKebabCase('ClaimRoleButton'), 'claim-role-button');
    assert.strictEqual(sanitizePackageName('Luma Bot!'), 'luma-bot');
  });

  test('generateProjectFiles: scaffolds multi-DB full-featured project with all selected modules', () => {
    const files = generateProjectFiles({
      projectName: 'Luma Bot',
      packageManager: 'bun',
      database: 'multi',
      features: ['redis', 'i18n', 'health', 'webhooks', 'testing'],
      template: 'full',
    });

    assert.ok(files['package.json']);
    assert.ok(files['tsconfig.json']);
    assert.ok(files['.env.example']);
    assert.ok(files['src/index.ts']);
    assert.ok(files['src/commands/ping.ts']);
    assert.ok(files['src/commands/stats.ts']);
    assert.ok(files['src/commands/prompts.ts']);
    assert.ok(files['src/components/claimRole.ts']);
    assert.ok(files['locales/en-US.json']);
    assert.ok(files['src/tests/ping.test.ts']);

    const pkg = JSON.parse(files['package.json']!);
    assert.strictEqual(pkg.name, 'luma-bot');
    // Bun uses native Bun.SQL for postgres, so pg is omitted while mongodb & ioredis are included
    assert.strictEqual(pkg.dependencies.pg, undefined);
    assert.ok(pkg.dependencies.mongodb);
    assert.ok(pkg.dependencies.ioredis);

    // On npm/Node, pg is included for multi-DB
    const nodeFiles = generateProjectFiles({
      projectName: 'Luma Node',
      packageManager: 'npm',
      database: 'multi',
      features: [],
      template: 'minimal',
    });
    const nodePkg = JSON.parse(nodeFiles['package.json']!);
    assert.ok(nodePkg.dependencies.pg);
    assert.ok(nodePkg.dependencies.mongodb);

    // Custom multi-DB combination (e.g. MongoDB primary + SQLite secondary named 'localCache')
    const customMulti = generateProjectFiles({
      projectName: 'Luma Custom',
      packageManager: 'npm',
      database: 'multi',
      multiDb: { primary: 'mongodb', secondary: 'sqlite', secondaryName: 'localCache' },
      features: [],
      template: 'minimal',
    });
    const customPkg = JSON.parse(customMulti['package.json']!);
    assert.ok(customPkg.dependencies.mongodb);
    assert.ok(customPkg.dependencies['better-sqlite3']);
    assert.strictEqual(customPkg.dependencies.pg, undefined);
    assert.ok(customMulti['src/index.ts']!.includes('localCache:'));
    assert.ok(customMulti['src/index.ts']!.includes("driver: 'mongodb'"));
    assert.ok(customMulti['src/index.ts']!.includes("driver: 'sqlite'"));
    assert.ok(customMulti['.env.example']!.includes('MONGO_URI='));
    assert.ok(customMulti['.env.example']!.includes('SQLITE_FILE='));

    // Ensure generated code uses real CordCraft APIs
    assert.ok(files['src/index.ts']!.includes("localesDir:"));
    assert.ok(files['src/index.ts']!.includes("defaultTTL: 300"));
    assert.ok(files['src/index.ts']!.includes("client.health.listen(port)"));
    assert.ok(files['src/index.ts']!.includes("client.webhooks.registerTopGG"));
    assert.ok(files['src/index.ts']!.includes("connections:"));
    assert.ok(files['src/commands/ping.ts']!.includes("ctx.t('commands.ping.response'"));
  });

  test('generateModuleFile: scaffolds commands, events, guards, components, and tasks', () => {
    const cmd = generateModuleFile({ type: 'command', name: 'ban', variant: 'slash' });
    assert.strictEqual(cmd.relativePath, 'src/commands/ban.ts');
    assert.ok(cmd.content.includes("defineCommand({"));

    const sub = generateModuleFile({ type: 'command', name: 'config', variant: 'subcommands' });
    assert.ok(sub.content.includes('subcommands: {'));

    const evt = generateModuleFile({ type: 'event', name: 'role-log', variant: 'highlevel' });
    assert.strictEqual(evt.relativePath, 'src/events/role-log.ts');
    assert.ok(evt.content.includes('client.diffEngine.on'));

    const guard = generateModuleFile({ type: 'guard', name: 'is-vip' });
    assert.strictEqual(guard.relativePath, 'src/guards/is-vip.ts');
    assert.ok(guard.content.includes('defineGuard'));

    const modal = generateModuleFile({ type: 'component', name: 'ticket-form', variant: 'modal' });
    assert.strictEqual(modal.relativePath, 'src/components/ticket-form.ts');
    assert.ok(modal.content.includes('defineModal'));
    assert.ok(modal.content.includes("ctx.getText('input')"));

    const task = generateModuleFile({ type: 'task', name: 'cleanup', variant: 'cron' });
    assert.strictEqual(task.relativePath, 'src/tasks/cleanup.ts');
    assert.ok(task.content.includes('client.tasks.schedule'));
  });

  test('runDoctorChecks: detects healthy setup and flags missing token / drivers', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cordcraft-doctor-'));
    try {
      // Empty dir -> errors
      const emptyReport = runDoctorChecks(tmpDir);
      assert.strictEqual(emptyReport.hasErrors, true);

      // Healthy project
      fs.writeFileSync(
        path.join(tmpDir, 'package.json'),
        JSON.stringify({
          name: 'luma',
          dependencies: { cordcraft: '^1.0.0', 'discord.js': '^14.18.0', pg: '^8.13.3' },
        }),
      );
      fs.writeFileSync(path.join(tmpDir, 'tsconfig.json'), '{}');
      fs.writeFileSync(
        path.join(tmpDir, '.env'),
        'DISCORD_TOKEN=real_token_value\nDB_DRIVER=postgres\n',
      );
      fs.mkdirSync(path.join(tmpDir, 'src', 'commands'), { recursive: true });

      const healthyReport = runDoctorChecks(tmpDir);
      assert.strictEqual(healthyReport.hasErrors, false);
      assert.strictEqual(healthyReport.hasWarnings, false);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
