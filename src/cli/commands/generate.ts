import * as fs from 'node:fs';
import * as path from 'node:path';
import * as p from '@clack/prompts';
import { getBoolFlag, getStringFlag, type ParsedArgs } from '../args.js';
import { generateModuleFile, type GeneratorType } from '../templates.js';

const VALID_TYPES: GeneratorType[] = ['command', 'event', 'guard', 'component', 'task'];

function unwrapCancel<T>(value: T): Exclude<T, symbol> {
  if (p.isCancel(value)) {
    p.cancel('Cancelled.');
    process.exit(0);
  }
  return value as Exclude<T, symbol>;
}

export async function runGenerateCommand(parsed: ParsedArgs): Promise<void> {
  const nonInteractive = getBoolFlag(parsed.flags, 'yes');
  const srcDir = getStringFlag(parsed.flags, 'dir') ?? 'src';
  const rawType = parsed.positionals[0]?.toLowerCase();
  const argName = parsed.positionals[1];

  p.intro('⚡ CordCraft Generator');

  let type: GeneratorType;
  if (rawType && VALID_TYPES.includes(rawType as GeneratorType)) {
    type = rawType as GeneratorType;
  } else if (nonInteractive) {
    p.log.error(`Invalid or missing generator type. Valid types: ${VALID_TYPES.join(', ')}`);
    process.exit(1);
  } else {
    type = unwrapCancel(
      await p.select<GeneratorType>({
        message: 'What do you want to generate?',
        options: [
          { value: 'command', label: 'Command', hint: 'Slash command, subcommands, or context menu' },
          { value: 'event', label: 'Event', hint: 'Discord.js event or EventDiffEngine listener' },
          { value: 'guard', label: 'Guard', hint: 'Custom defineGuard precondition' },
          { value: 'component', label: 'Component', hint: 'Button, Select Menu, or Modal handler' },
          { value: 'task', label: 'Background Task', hint: 'Cron job or interval loop' },
        ],
      }),
    );
  }

  let name = argName;
  if (!name) {
    if (nonInteractive) {
      p.log.error('Please provide a name (e.g. `cordcraft g command ban --yes`).');
      process.exit(1);
    }
    name = unwrapCancel(
      await p.text({
        message: `Name for the new ${type}:`,
        placeholder: type === 'command' ? 'ban' : type === 'guard' ? 'is-mod' : 'example',
        validate: (v) => (!v || !v.trim() ? 'Name is required.' : undefined),
      }),
    );
  }

  let variant = getStringFlag(parsed.flags, 'variant');
  if (!variant && !nonInteractive) {
    if (type === 'command') {
      variant = unwrapCancel(
        await p.select({
          message: 'Command style:',
          options: [
            { value: 'slash', label: 'Slash Command', hint: 'Standard /command with options' },
            { value: 'prefix', label: 'Prefix Command', hint: 'Message/text command (!command) with aliases' },
            { value: 'subcommands', label: 'Subcommands', hint: 'Command with declarative subcommands' },
            { value: 'user', label: 'User Context Menu', hint: 'Right-click user -> Apps' },
            { value: 'message', label: 'Message Context Menu', hint: 'Right-click message -> Apps' },
          ],
        }),
      );
    } else if (type === 'component') {
      variant = unwrapCancel(
        await p.select({
          message: 'Component type:',
          options: [
            { value: 'button', label: 'Button (defineButton)' },
            { value: 'select', label: 'Select Menu (defineSelectMenu)' },
            { value: 'modal', label: 'Modal (defineModal)' },
          ],
        }),
      );
    } else if (type === 'event') {
      variant = unwrapCancel(
        await p.select({
          message: 'Event type:',
          options: [
            { value: 'discord', label: 'Discord.js Event (defineEvent)' },
            { value: 'highlevel', label: 'High-Level Diff Event (client.diffEngine)' },
          ],
        }),
      );
    } else if (type === 'task') {
      variant = unwrapCancel(
        await p.select({
          message: 'Schedule type:',
          options: [
            { value: 'cron', label: 'Cron Job (client.tasks.schedule)' },
            { value: 'interval', label: 'Recurring Interval (client.tasks.interval)' },
          ],
        }),
      );
    }
  }

  const { relativePath, content } = generateModuleFile({ type, name: name!, variant, srcDir });
  const absPath = path.resolve(process.cwd(), relativePath);

  if (fs.existsSync(absPath) && !getBoolFlag(parsed.flags, 'force') && !nonInteractive) {
    const overwrite = unwrapCancel(
      await p.confirm({
        message: `${relativePath} already exists. Overwrite it?`,
        initialValue: false,
      }),
    );
    if (!overwrite) {
      p.cancel('Skipped.');
      return;
    }
  }

  fs.mkdirSync(path.dirname(absPath), { recursive: true });
  fs.writeFileSync(absPath, content, 'utf8');

  p.outro(`✅ Created ${relativePath}`);
}
