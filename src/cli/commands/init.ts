import * as fs from 'node:fs';
import * as path from 'node:path';
import { execSync } from 'node:child_process';
import * as p from '@clack/prompts';
import { getBoolFlag, getStringFlag, type ParsedArgs } from '../args.js';
import {
  generateProjectFiles,
  sanitizePackageName,
  type DatabaseChoice,
  type InitOptions,
  type OptionalFeature,
  type PackageManager,
  type TemplatePreset,
} from '../templates.js';

function unwrapCancel<T>(value: T): Exclude<T, symbol> {
  if (p.isCancel(value)) {
    p.cancel('Operation cancelled.');
    process.exit(0);
  }
  return value as Exclude<T, symbol>;
}

export async function runInitCommand(parsed: ParsedArgs): Promise<void> {
  const nonInteractive = getBoolFlag(parsed.flags, 'yes');
  const argName = parsed.positionals[0];

  p.intro('🛠️  CordCraft — Create a New Discord Bot');

  let projectName: string;
  let packageManager: PackageManager;
  let database: DatabaseChoice;
  let features: OptionalFeature[];
  let template: TemplatePreset;
  let shouldInstall = false;
  let shouldGitInit = false;

  if (nonInteractive) {
    projectName = argName ?? 'my-cordcraft-bot';
    packageManager = (getStringFlag(parsed.flags, 'pm') as PackageManager) ?? 'bun';
    database = (getStringFlag(parsed.flags, 'db') as DatabaseChoice) ?? 'sqlite';
    template = (getStringFlag(parsed.flags, 'template') as TemplatePreset) ?? 'standard';
    features = [];
    if (getBoolFlag(parsed.flags, 'redis')) features.push('redis');
    if (getBoolFlag(parsed.flags, 'music')) features.push('music');
    if (getBoolFlag(parsed.flags, 'i18n')) features.push('i18n');
    if (getBoolFlag(parsed.flags, 'health')) features.push('health');
    if (getBoolFlag(parsed.flags, 'webhooks')) features.push('webhooks');
    if (getBoolFlag(parsed.flags, 'testing')) features.push('testing');
    shouldInstall = getBoolFlag(parsed.flags, 'install');
    shouldGitInit = getBoolFlag(parsed.flags, 'git');
  } else {
    projectName = unwrapCancel(
      await p.text({
        message: 'What is your bot project name?',
        placeholder: 'luma-bot',
        initialValue: argName,
        validate: (val) => {
          if (!val || !val.trim()) return 'Please enter a project name.';
          return undefined;
        },
      }),
    );

    packageManager = unwrapCancel(
      await p.select<PackageManager>({
        message: 'Which runtime / package manager will you use?',
        options: [
          { value: 'bun', label: 'Bun', hint: 'Fastest startup + native bun:sqlite' },
          { value: 'pnpm', label: 'Node.js (pnpm)', hint: 'Fast & disk-efficient' },
          { value: 'npm', label: 'Node.js (npm)', hint: 'Standard Node.js' },
        ],
      }),
    );

    database = unwrapCancel(
      await p.select<DatabaseChoice>({
        message: 'Choose your database setup:',
        options: [
          { value: 'sqlite', label: 'SQLite', hint: 'Zero-config local file DB' },
          { value: 'postgres', label: 'PostgreSQL', hint: 'Scalable relational DB' },
          { value: 'mongodb', label: 'MongoDB', hint: 'Document store' },
          { value: 'mysql', label: 'MySQL', hint: 'Relational DB' },
          {
            value: 'multi',
            label: 'Multi-Database (PostgreSQL + MongoDB)',
            hint: 'Postgres primary + MongoDB analytics/logs routing',
          },
        ],
      }),
    );

    features = unwrapCancel(
      await p.multiselect<OptionalFeature>({
        message: 'Select optional modules to include (space to toggle, enter to continue):',
        required: false,
        options: [
          { value: 'redis', label: '⚡ Redis Caching', hint: 'Optional ioredis + memory fallback' },
          { value: 'i18n', label: '🌐 Internationalization (i18n)', hint: 'locales/en-US.json + ctx.t()' },
          { value: 'health', label: '🩺 Health & Prometheus Metrics', hint: '/health, /live, /ready, /metrics' },
          { value: 'webhooks', label: '🔗 External Webhooks', hint: 'Top.gg / Stripe / GitHub' },
          { value: 'music', label: '🎵 Music Engine', hint: 'Lavalink / NodeLink voice nodes' },
          { value: 'testing', label: '🧪 Unit Testing Setup', hint: 'cordcraft/testing starter test' },
        ],
      }),
    );

    template = unwrapCancel(
      await p.select<TemplatePreset>({
        message: 'Choose a starter template:',
        options: [
          { value: 'standard', label: 'Standard', hint: 'Modular commands, events, components + hot-reload' },
          { value: 'minimal', label: 'Minimal', hint: 'Just ping command + ready event' },
          { value: 'full', label: 'Full-Featured', hint: 'Includes stats, ctx.confirm() & ctx.askModal() demos' },
        ],
      }),
    );

    shouldGitInit = unwrapCancel(
      await p.confirm({
        message: 'Initialize a new git repository?',
        initialValue: true,
      }),
    );

    shouldInstall = unwrapCancel(
      await p.confirm({
        message: `Install dependencies now with ${packageManager}?`,
        initialValue: false,
      }),
    );
  }

  const folderName = sanitizePackageName(projectName);
  const targetDir = path.resolve(process.cwd(), folderName);

  if (fs.existsSync(targetDir) && fs.readdirSync(targetDir).length > 0 && !nonInteractive) {
    const overwrite = unwrapCancel(
      await p.confirm({
        message: `Directory "${folderName}" is not empty. Continue and write files into it?`,
        initialValue: false,
      }),
    );
    if (!overwrite) {
      p.cancel('Aborted to avoid overwriting existing files.');
      return;
    }
  }

  const initOpts: InitOptions = {
    projectName,
    packageManager,
    database,
    features,
    template,
  };

  const spinner = p.spinner();
  spinner.start(`Scaffolding ${folderName}...`);

  const files = generateProjectFiles(initOpts);
  for (const [relPath, content] of Object.entries(files)) {
    const absPath = path.join(targetDir, relPath);
    fs.mkdirSync(path.dirname(absPath), { recursive: true });
    fs.writeFileSync(absPath, content, 'utf8');
  }

  spinner.stop(`Created ${Object.keys(files).length} files in ${folderName}/`);

  if (shouldGitInit) {
    try {
      execSync('git init', { cwd: targetDir, stdio: 'ignore' });
      p.log.success('Initialized git repository.');
    } catch {
      p.log.warn('Could not initialize git repository (is git installed?).');
    }
  }

  if (shouldInstall) {
    const installSpin = p.spinner();
    const cmd =
      packageManager === 'bun'
        ? 'bun install'
        : packageManager === 'pnpm'
          ? 'pnpm install'
          : 'npm install';
    installSpin.start(`Running "${cmd}"...`);
    try {
      execSync(cmd, { cwd: targetDir, stdio: 'ignore' });
      installSpin.stop('Dependencies installed!');
    } catch {
      installSpin.stop('Dependency install failed — you can run it manually.');
    }
  }

  const runCmd =
    packageManager === 'bun'
      ? 'bun run dev'
      : packageManager === 'pnpm'
        ? 'pnpm dev'
        : 'npm run dev';

  const installHint = shouldInstall
    ? []
    : [`  ${packageManager === 'bun' ? 'bun install' : packageManager === 'pnpm' ? 'pnpm install' : 'npm install'}`];

  p.note(
    [
      `  cd ${folderName}`,
      ...installHint,
      `  cp .env.example .env   # add your DISCORD_TOKEN`,
      `  ${runCmd}`,
    ].join('\n'),
    'Next steps',
  );

  p.outro('✨ Your CordCraft bot is ready!');
}
