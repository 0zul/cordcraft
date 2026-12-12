#!/usr/bin/env node
import * as p from '@clack/prompts';
import { getBoolFlag, parseArgs } from './args.js';
import { runInitCommand } from './commands/init.js';
import { runGenerateCommand } from './commands/generate.js';
import { runDoctorCommand } from './commands/doctor.js';
import { runDeployCommand } from './commands/deploy.js';
import { getCliVersion } from './version.js';

const CLI_VERSION = getCliVersion();

function printHelp(): void {
  console.log(`
🛠️  CordCraft CLI v${CLI_VERSION}

Usage:
  cordcraft                       Interactive menu
  cordcraft init [name]           Scaffold a new CordCraft Discord bot project
  cordcraft generate [type] [name] (alias: g)
                                  Generate a command, event, guard, component, or task
  cordcraft doctor                Diagnose .env, runtime, and database drivers
  cordcraft deploy [options]      Sync or clear Discord slash commands

Common Options:
  -y, --yes                       Skip prompts and use defaults / flags
  -h, --help                      Show this help message
  -v, --version                   Show CLI version

Init Flags (with --yes):
  --pm <bun|npm|pnpm>             Package manager / runtime
  --db <sqlite|postgres|mysql|mongodb|multi>
  --template <minimal|standard|full>
  --redis --i18n --health --webhooks --music --testing
  --git --install

Deploy Flags:
  -g, --guild <guildId>           Deploy or clear commands for a specific guild
  -d, --dir <path>                Commands directory (defaults to src/commands or dist/commands)
  -f, --force                     Force REST push even if unchanged
  --clear                         Clear deployed commands instead of syncing
`);
}

export async function runCli(argv: string[] = process.argv.slice(2)): Promise<void> {
  const parsed = parseArgs(argv);

  if (getBoolFlag(parsed.flags, 'version')) {
    console.log(CLI_VERSION);
    return;
  }

  if (getBoolFlag(parsed.flags, 'help')) {
    printHelp();
    return;
  }

  let command = parsed.positionals[0]?.toLowerCase();
  const restParsed = {
    positionals: parsed.positionals.slice(1),
    flags: parsed.flags,
  };

  // Interactive root menu when invoked with no command
  if (!command) {
    p.intro(`🛠️  CordCraft CLI v${CLI_VERSION}`);
    const choice = await p.select({
      message: 'What would you like to do?',
      options: [
        { value: 'init', label: 'Create a new bot project (init)', hint: 'Interactive project scaffolder' },
        { value: 'generate', label: 'Generate a module (generate)', hint: 'Command, event, guard, component, or task' },
        { value: 'doctor', label: 'Run project diagnostics (doctor)', hint: 'Check .env, drivers & runtime' },
        { value: 'deploy', label: 'Deploy slash commands (deploy)', hint: 'Sync commands to Discord REST' },
      ],
    });

    if (p.isCancel(choice)) {
      p.cancel('Bye!');
      return;
    }
    command = String(choice);
  }

  switch (command) {
    case 'init':
    case 'create':
    case 'new':
      await runInitCommand(restParsed);
      break;

    case 'generate':
    case 'g':
      await runGenerateCommand(restParsed);
      break;

    case 'doctor':
      await runDoctorCommand();
      break;

    case 'deploy':
      await runDeployCommand(restParsed);
      break;

    default:
      console.error(`Unknown command: "${command}"`);
      printHelp();
      process.exitCode = 1;
  }
}

// Execute when run directly as a CLI binary
const isDirectRun =
  typeof process !== 'undefined' &&
  process.argv[1] &&
  (process.argv[1].endsWith('index.js') ||
    process.argv[1].endsWith('index.ts') ||
    process.argv[1].endsWith('cordcraft'));

if (isDirectRun) {
  runCli().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
