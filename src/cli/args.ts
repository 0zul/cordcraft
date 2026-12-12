export interface ParsedArgs {
  positionals: string[];
  flags: Record<string, string | boolean>;
}

const SHORT_FLAG_ALIASES: Record<string, string> = {
  h: 'help',
  v: 'version',
  y: 'yes',
  f: 'force',
  g: 'guild',
  d: 'dir',
};

/**
 * Lightweight zero-dependency CLI argument parser.
 * Supports `--flag`, `--key value`, `--key=value`, `-y`, `-h`, `-v`, and positional args.
 */
export function parseArgs(argv: string[]): ParsedArgs {
  const positionals: string[] = [];
  const flags: Record<string, string | boolean> = {};

  for (let i = 0; i < argv.length; i++) {
    const token = argv[i]!;

    if (token === '--') {
      positionals.push(...argv.slice(i + 1));
      break;
    }

    if (token.startsWith('--')) {
      const body = token.slice(2);
      const eqIdx = body.indexOf('=');
      if (eqIdx !== -1) {
        flags[body.slice(0, eqIdx)] = body.slice(eqIdx + 1);
      } else {
        const next = argv[i + 1];
        if (next !== undefined && !next.startsWith('-')) {
          flags[body] = next;
          i++;
        } else {
          flags[body] = true;
        }
      }
      continue;
    }

    if (token.startsWith('-') && token.length > 1) {
      const shortKey = token.slice(1);
      const mapped = SHORT_FLAG_ALIASES[shortKey] ?? shortKey;
      const next = argv[i + 1];
      if ((mapped === 'guild' || mapped === 'dir') && next !== undefined && !next.startsWith('-')) {
        flags[mapped] = next;
        i++;
      } else {
        flags[mapped] = true;
      }
      continue;
    }

    positionals.push(token);
  }

  return { positionals, flags };
}

export function getStringFlag(flags: Record<string, string | boolean>, key: string): string | undefined {
  const val = flags[key];
  return typeof val === 'string' ? val : undefined;
}

export function getBoolFlag(flags: Record<string, string | boolean>, key: string): boolean {
  return flags[key] === true || flags[key] === 'true';
}
