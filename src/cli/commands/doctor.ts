import * as fs from 'node:fs';
import * as path from 'node:path';
import * as p from '@clack/prompts';

export type CheckStatus = 'ok' | 'warn' | 'error';

export interface DoctorCheck {
  label: string;
  status: CheckStatus;
  detail: string;
}

export interface DoctorReport {
  checks: DoctorCheck[];
  hasErrors: boolean;
  hasWarnings: boolean;
}

function parseEnvFile(envPath: string): Record<string, string> {
  const result: Record<string, string> = {};
  if (!fs.existsSync(envPath)) return result;

  const content = fs.readFileSync(envPath, 'utf8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    result[key] = val;
  }
  return result;
}

function hasDependency(pkg: any, name: string): boolean {
  return Boolean(
    pkg?.dependencies?.[name] ||
      pkg?.devDependencies?.[name] ||
      pkg?.peerDependencies?.[name],
  );
}

/**
 * Run diagnostic checks on a CordCraft bot project directory.
 */
export function runDoctorChecks(cwd: string): DoctorReport {
  const checks: DoctorCheck[] = [];
  const isBun = Boolean((process as any).isBun);

  // 1. Runtime check
  if (isBun) {
    checks.push({
      label: 'Runtime',
      status: 'ok',
      detail: `Bun ${(process.versions as any).bun ?? '1.x'}`,
    });
  } else {
    const major = Number(process.versions.node.split('.')[0] ?? 0);
    checks.push({
      label: 'Runtime',
      status: major >= 18 ? 'ok' : 'error',
      detail:
        major >= 18
          ? `Node.js v${process.versions.node}`
          : `Node.js v${process.versions.node} (CordCraft requires Node.js >= 18 or Bun >= 1)`,
    });
  }

  // 2. package.json check
  const pkgPath = path.join(cwd, 'package.json');
  let pkg: any = null;
  if (fs.existsSync(pkgPath)) {
    try {
      pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
      checks.push({ label: 'package.json', status: 'ok', detail: `Found (${pkg.name ?? 'unnamed'})` });
    } catch {
      checks.push({ label: 'package.json', status: 'error', detail: 'Invalid JSON in package.json' });
    }
  } else {
    checks.push({ label: 'package.json', status: 'error', detail: 'No package.json found in current directory' });
  }

  if (pkg) {
    const hasDiscord = hasDependency(pkg, 'discord.js');
    checks.push({
      label: 'discord.js',
      status: hasDiscord ? 'ok' : 'error',
      detail: hasDiscord ? 'Installed in package.json' : 'Missing `discord.js` dependency',
    });
  }

  // 3. tsconfig.json check
  const tsconfigPath = path.join(cwd, 'tsconfig.json');
  checks.push({
    label: 'tsconfig.json',
    status: fs.existsSync(tsconfigPath) ? 'ok' : 'warn',
    detail: fs.existsSync(tsconfigPath)
      ? 'Present'
      : 'No tsconfig.json found (recommended for TypeScript)',
  });

  // 4. .env check
  const envPath = path.join(cwd, '.env');
  const envVars = parseEnvFile(envPath);
  if (!fs.existsSync(envPath)) {
    checks.push({
      label: '.env file',
      status: 'warn',
      detail: 'No .env file found (copy .env.example to .env if using local env vars)',
    });
  } else {
    const token = envVars.DISCORD_TOKEN ?? process.env.DISCORD_TOKEN;
    checks.push({
      label: 'DISCORD_TOKEN',
      status: token && token !== 'your_bot_token_here' ? 'ok' : 'error',
      detail:
        token && token !== 'your_bot_token_here'
          ? 'Configured'
          : 'Missing or still set to placeholder value in .env',
    });
  }

  // 5. Database driver peer dependency check
  const requiredDrivers = new Set<string>();
  const dbDriver = (envVars.DB_DRIVER ?? process.env.DB_DRIVER ?? 'sqlite').toLowerCase();
  if (envVars.DB_CONNECTIONS_JSON) {
    try {
      const conns = JSON.parse(envVars.DB_CONNECTIONS_JSON);
      for (const conn of Object.values(conns) as any[]) {
        if (conn?.driver) requiredDrivers.add(String(conn.driver).toLowerCase());
      }
    } catch {
      checks.push({
        label: 'DB_CONNECTIONS_JSON',
        status: 'error',
        detail: 'Invalid JSON in DB_CONNECTIONS_JSON',
      });
    }
  } else {
    requiredDrivers.add(dbDriver);
  }

  const driverPackageMap: Record<string, string> = {
    postgres: 'pg',
    postgresql: 'pg',
    mysql: 'mysql2',
    mongodb: 'mongodb',
    mongo: 'mongodb',
    sqlite: 'better-sqlite3',
  };

  if (pkg) {
    for (const drv of requiredDrivers) {
      const pkgName = driverPackageMap[drv];
      if (!pkgName) continue;
      if (drv === 'sqlite' && isBun) {
        checks.push({
          label: `Database driver (${drv})`,
          status: 'ok',
          detail: 'Using native bun:sqlite',
        });
        continue;
      }
      if ((drv === 'postgres' || drv === 'postgresql' || drv === 'mysql') && isBun && typeof (globalThis as any).Bun?.SQL === 'function') {
        checks.push({
          label: `Database driver (${drv})`,
          status: 'ok',
          detail: 'Using native Bun.SQL',
        });
        continue;
      }
      const installed = hasDependency(pkg, pkgName);
      checks.push({
        label: `Database driver (${drv})`,
        status: installed ? 'ok' : 'warn',
        detail: installed
          ? `${pkgName} found in package.json`
          : `Expected optional driver "${pkgName}" in package.json`,
      });
    }

    if (envVars.REDIS_HOST || envVars.REDIS_URL) {
      const hasIoredis = hasDependency(pkg, 'ioredis');
      checks.push({
        label: 'Redis driver',
        status: hasIoredis ? 'ok' : 'warn',
        detail: hasIoredis
          ? 'ioredis found in package.json'
          : 'REDIS_HOST/REDIS_URL set but "ioredis" is not in package.json (will fall back to memory cache)',
      });
    }
  }

  // 6. Commands directory check
  const commandsDir = path.join(cwd, 'src', 'commands');
  checks.push({
    label: 'src/commands',
    status: fs.existsSync(commandsDir) ? 'ok' : 'warn',
    detail: fs.existsSync(commandsDir)
      ? 'Directory found'
      : 'Not found (create with `cordcraft g command ping`)',
  });

  return {
    checks,
    hasErrors: checks.some((c) => c.status === 'error'),
    hasWarnings: checks.some((c) => c.status === 'warn'),
  };
}

export async function runDoctorCommand(): Promise<void> {
  p.intro('🩺 CordCraft Doctor');

  const report = runDoctorChecks(process.cwd());
  for (const check of report.checks) {
    if (check.status === 'ok') {
      p.log.success(`${check.label}: ${check.detail}`);
    } else if (check.status === 'warn') {
      p.log.warn(`${check.label}: ${check.detail}`);
    } else {
      p.log.error(`${check.label}: ${check.detail}`);
    }
  }

  if (report.hasErrors) {
    p.outro('❌ Some required checks failed — fix the errors above before starting your bot.');
    process.exitCode = 1;
  } else if (report.hasWarnings) {
    p.outro('⚠️  Checks passed with warnings.');
  } else {
    p.outro('✅ Everything looks healthy!');
  }
}
