import * as fs from 'node:fs';
import * as path from 'node:path';

let cachedVersion: string | undefined;

/**
 * Reads the running CordCraft package version dynamically from package.json.
 */
export function getCliVersion(): string {
  if (cachedVersion) return cachedVersion;
  try {
    // Works from both dist/cli/version.js and src/cli/version.ts
    const pkgPath = path.resolve(__dirname, '..', '..', 'package.json');
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
    if (typeof pkg?.version === 'string' && pkg.version.length > 0) {
      const version: string = pkg.version;
      cachedVersion = version;
      return version;
    }
  } catch {
    // Fallback below
  }
  cachedVersion = '1.0.0';
  return cachedVersion;
}
