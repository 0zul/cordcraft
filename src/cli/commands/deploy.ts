import * as fs from 'node:fs';
import * as path from 'node:path';
import * as p from '@clack/prompts';
import { getBoolFlag, getStringFlag, type ParsedArgs } from '../args.js';

export async function runDeployCommand(parsed: ParsedArgs): Promise<void> {
  p.intro('🚀 CordCraft Command Deployer');

  const guildId = getStringFlag(parsed.flags, 'guild') ?? process.env.DISCORD_GUILD_ID;
  const force = getBoolFlag(parsed.flags, 'force');
  const clear = getBoolFlag(parsed.flags, 'clear');
  const token = process.env.DISCORD_TOKEN;

  if (!token) {
    p.log.error('DISCORD_TOKEN is not set in environment or .env file.');
    process.exit(1);
  }

  const { BotClient } = await import('../../core/BotClient.js');
  const client = new BotClient({
    logger: { provider: 'console', level: 'error' },
  });
  (client as any).token = token;

  if (clear) {
    const spin = p.spinner();
    spin.start(`Clearing commands for ${guildId ? `guild ${guildId}` : 'global scope'}...`);
    try {
      await client.commands.clear(guildId);
      spin.stop(`Cleared all commands (${guildId ? `guild ${guildId}` : 'global'}).`);
      p.outro('✅ Done.');
    } catch (err: any) {
      spin.stop('Failed to clear commands.');
      p.log.error(err?.message ?? String(err));
      process.exit(1);
    }
    return;
  }

  const explicitDir = getStringFlag(parsed.flags, 'dir');
  const candidates = explicitDir
    ? [path.resolve(process.cwd(), explicitDir)]
    : [
        path.resolve(process.cwd(), 'src', 'commands'),
        path.resolve(process.cwd(), 'dist', 'commands'),
      ];

  const commandsDir = candidates.find((dir) => fs.existsSync(dir));
  if (!commandsDir) {
    p.log.error(
      `Could not find commands directory. Checked: ${candidates.join(', ')}. Pass --dir <path>.`,
    );
    process.exit(1);
  }

  const spin = p.spinner();
  spin.start(`Loading commands from ${path.relative(process.cwd(), commandsDir) || '.'}...`);

  try {
    const loaded = await client.loadModules({ commandsDir });
    spin.message(
      `Loaded ${loaded.commands} command(s). Syncing to Discord (${guildId ? `guild ${guildId}` : 'global'})...`,
    );

    const result = await client.commands.deploy(guildId, { force });
    if (result.deployed) {
      spin.stop(
        `Synced ${result.totalCommands} command(s) [+${result.newCount} new, ~${result.updatedCount} updated, -${result.deletedCount} removed].`,
      );
    } else {
      spin.stop(`All ${result.totalCommands} command(s) are already in sync — skipped REST push!`);
    }
    p.outro('✅ Deployment complete.');
  } catch (err: any) {
    spin.stop('Deployment failed.');
    p.log.error(err?.message ?? String(err));
    process.exit(1);
  }
}
