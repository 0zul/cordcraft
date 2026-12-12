import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { isAbsolute, relative, resolve } from 'node:path';

interface CommitInfo {
  hash: string;
  shortHash: string;
  subject: string;
  authorName: string;
  date: string;
  type: string;
  scope?: string;
  description: string;
}

const SAFE_GIT_REF_REGEX = /^[A-Za-z0-9][A-Za-z0-9._/~^-]*$/;

function assertSafeGitRef(ref: string): string {
  const trimmed = ref.trim();
  if (!SAFE_GIT_REF_REGEX.test(trimmed) || trimmed.includes('..')) {
    throw new Error(`Invalid git ref: "${ref}"`);
  }
  return trimmed;
}

/**
 * Resolves an output file path and ensures it stays strictly within `baseDir`
 * to prevent path traversal attacks.
 */
export function resolveSafeOutputPath(outputFile: string, baseDir: string = process.cwd()): string {
  const resolvedBase = resolve(baseDir);
  const resolvedTarget = resolve(resolvedBase, outputFile);
  const rel = relative(resolvedBase, resolvedTarget);
  if (!rel || rel.startsWith('..') || isAbsolute(rel)) {
    throw new Error(
      `Invalid output path "${outputFile}": output file must be within the current working directory.`,
    );
  }
  return resolvedTarget;
}

function runGit(args: string[]): string {
  try {
    return execFileSync('git', args, {
      encoding: 'utf-8',
      stdio: ['pipe', 'pipe', 'ignore'],
    }).trim();
  } catch {
    return '';
  }
}

function getRepoInfo(): { owner: string; repo: string; url: string } {
  const remoteUrl = runGit(['config', '--get', 'remote.origin.url']);
  let owner = '0zul';
  let repo = 'cordcraft';

  if (remoteUrl) {
    // Matches https://github.com/owner/repo.git or git@github.com:owner/repo.git
    const match = remoteUrl.match(/github\.com[:/]([^/]+)\/([^/.]+)(?:\.git)?$/i);
    if (match && match[1] && match[2]) {
      owner = match[1];
      repo = match[2];
    }
  }

  return {
    owner,
    repo,
    url: `https://github.com/${owner}/${repo}`,
  };
}

function getPreviousTag(currentVersion?: string): string | null {
  const rawTags = runGit(['tag', '--merged', 'HEAD', '--sort=-creatordate']);
  if (!rawTags) return null;

  const cleanVersion = currentVersion ? currentVersion.replace(/^v/, '') : null;
  const headHash = runGit(['rev-parse', 'HEAD']);
  const tags = rawTags.split('\n').map((t) => t.trim()).filter(Boolean);

  for (const tag of tags) {
    const cleanTag = tag.replace(/^v/, '');
    if (cleanTag === cleanVersion) continue;
    if (!SAFE_GIT_REF_REGEX.test(tag)) continue;
    const tagHash = runGit(['rev-list', '-n', '1', tag]);
    if (headHash && tagHash === headHash) continue;
    return tag;
  }

  return null;
}

function getInitialCommit(): string {
  const rootCommits = runGit(['rev-list', '--max-parents=0', 'HEAD']);
  return rootCommits.split('\n')[0] || '';
}

function parseCommitMessage(line: string): CommitInfo | null {
  // Format: hash|shortHash|author|date|subject
  const parts = line.split('|');
  if (parts.length < 5) return null;

  const [hash, shortHash, authorName, date, subject] = parts;
  if (!hash || !shortHash || !subject) return null;

  // Conventional commit parser: type(scope)?: description
  const match = subject.match(/^([a-zA-Z0-9]+)(?:\(([^)]+)\))?!?:?\s*(.*)$/);
  const type = match ? match[1]!.toLowerCase() : 'other';
  const scope = match && match[2] ? match[2] : undefined;
  const description = match && match[3] ? match[3] : subject;

  return {
    hash,
    shortHash,
    subject,
    authorName: authorName ?? '',
    date: date ?? '',
    type,
    scope,
    description,
  };
}

function getCommits(fromRef: string | null, toRef = 'HEAD'): CommitInfo[] {
  const safeTo = assertSafeGitRef(toRef);
  const range = fromRef ? `${assertSafeGitRef(fromRef)}..${safeTo}` : safeTo;
  const rawLog = runGit(['log', range, '--format=%H|%h|%an|%as|%s']);

  if (!rawLog) return [];

  return rawLog
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map(parseCommitMessage)
    .filter((c): c is CommitInfo => c !== null);
}

export interface ChangelogOptions {
  version?: string;
  from?: string;
  to?: string;
  outputFile?: string;
  prerelease?: boolean;
}

export function isPrerelease(version: string): boolean {
  if (!version) return false;
  // Matches standard SemVer pre-release versions (e.g. v1.0.0-alpha, 1.0.0-beta.1, 1.0.0-rc.0, 1.0.0-next.1)
  return (
    /^[vV]?[0-9]+\.[0-9]+\.[0-9]+-[0-9A-Za-z.-]+$/.test(version) ||
    /-(alpha|beta|rc|preview|canary|dev|next|pre)/i.test(version)
  );
}

export function generateChangelog(options: ChangelogOptions = {}): string {
  const repo = getRepoInfo();
  const currentVersion = options.version ?? process.env.RELEASE_VERSION ?? 'v1.0.0';
  const isPre = options.prerelease !== undefined ? options.prerelease : isPrerelease(currentVersion);
  const previousTag = options.from ?? getPreviousTag(currentVersion);
  const toRef = options.to ?? 'HEAD';

  const commits = getCommits(previousTag, toRef);
  const rootCommit = getInitialCommit();

  const added: CommitInfo[] = [];
  const changed: CommitInfo[] = [];
  const fixed: CommitInfo[] = [];
  const removed: CommitInfo[] = [];
  const other: CommitInfo[] = [];

  for (const c of commits) {
    const raw = c.subject.toLowerCase();

    if (raw.startsWith('revert') || raw.includes('remove') || raw.includes('deprecat')) {
      removed.push(c);
    } else if (c.type === 'feat') {
      added.push(c);
    } else if (c.type === 'fix') {
      fixed.push(c);
    } else if (
      c.type === 'chore' ||
      c.type === 'docs' ||
      c.type === 'refactor' ||
      c.type === 'perf' ||
      c.type === 'style' ||
      c.type === 'build' ||
      c.type === 'ci' ||
      c.type === 'test'
    ) {
      changed.push(c);
    } else {
      other.push(c);
    }
  }

  const formatItem = (c: CommitInfo): string => {
    const link = `[\`${c.shortHash}\`](${repo.url}/commit/${c.hash})`;
    const scopeStr = c.scope ? `**${c.scope}:** ` : '';
    const authorStr = c.authorName ? ` *(by @${c.authorName})*` : '';
    return `- ${link} - ${scopeStr}${c.description}${authorStr}`;
  };

  const sections: string[] = [];

  const titlePrefix = isPre ? 'Pre-release' : 'Release';
  sections.push(`# ${titlePrefix} ${currentVersion}`);
  sections.push(`*Generated on ${new Date().toISOString().split('T')[0]}*\n`);

  if (isPre) {
    sections.push(
      `> [!WARNING]\n> **Pre-release Build**: This is an early preview/testing release (\`${currentVersion}\`). It may contain experimental features, breaking API changes, or unstable behavior. Not recommended for critical production workloads.\n`,
    );
  }

  if (added.length > 0) {
    sections.push(`## 🚀 Added`);
    sections.push(added.map(formatItem).join('\n'));
    sections.push('');
  }

  if (changed.length > 0) {
    sections.push(`## 🔄 Changed`);
    sections.push(changed.map(formatItem).join('\n'));
    sections.push('');
  }

  if (fixed.length > 0) {
    sections.push(`## 🐛 Fixed`);
    sections.push(fixed.map(formatItem).join('\n'));
    sections.push('');
  }

  if (removed.length > 0) {
    sections.push(`## 🗑️ Removed`);
    sections.push(removed.map(formatItem).join('\n'));
    sections.push('');
  }

  if (other.length > 0) {
    sections.push(`## 📝 Other Changes`);
    sections.push(other.map(formatItem).join('\n'));
    sections.push('');
  }

  // Comparison URL
  if (previousTag) {
    sections.push(
      `**Full Diff Comparison**: [${previousTag}...${currentVersion}](${repo.url}/compare/${previousTag}...${currentVersion})`,
    );
  } else if (rootCommit) {
    sections.push(
      `**Full Tree View**: [View complete source tree at \`${currentVersion}\`](${repo.url}/tree/${toRef})`,
    );
  }

  const result = sections.join('\n');

  if (options.outputFile) {
    const safeOutputPath = resolveSafeOutputPath(options.outputFile);
    writeFileSync(safeOutputPath, result, 'utf-8');
    console.log(`Release changelog written to: ${safeOutputPath}`);
  }

  return result;
}

// CLI execution check
const isCli = process.argv[1] && process.argv[1].includes('release-changelog');
if (isCli) {
  const args = process.argv.slice(2);
  let outputFile: string | undefined;
  let version = 'v1.0.0';
  let from: string | undefined;
  let prerelease: boolean | undefined;

  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--output' && args[i + 1]) outputFile = args[++i];
    if (args[i] === '--version' && args[i + 1]) version = args[++i] ?? 'v1.0.0';
    if (args[i] === '--from' && args[i + 1]) from = args[++i];
    if (args[i] === '--prerelease') prerelease = true;
    if (args[i] === '--no-prerelease') prerelease = false;
  }

  const changelog = generateChangelog({ version, outputFile, from, prerelease });
  if (!outputFile) {
    console.log(changelog);
  }
}
