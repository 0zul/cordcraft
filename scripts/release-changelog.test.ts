import { test, describe } from 'node:test';
import assert from 'node:assert';
import { isPrerelease, generateChangelog, resolveSafeOutputPath } from './release-changelog.ts';

describe('GitHub Release & Pre-release Changelog Generator', () => {
  describe('isPrerelease', () => {
    test('identifies regular stable release tags correctly as false', () => {
      assert.strictEqual(isPrerelease('v1.0.0'), false);
      assert.strictEqual(isPrerelease('v0.1.0'), false);
      assert.strictEqual(isPrerelease('1.0.0'), false);
      assert.strictEqual(isPrerelease('v2.14.3'), false);
      assert.strictEqual(isPrerelease(''), false);
    });

    test('identifies pre-release tags correctly as true', () => {
      assert.strictEqual(isPrerelease('v1.0.0-alpha'), true);
      assert.strictEqual(isPrerelease('v1.0.0-alpha.1'), true);
      assert.strictEqual(isPrerelease('v1.0.0-beta'), true);
      assert.strictEqual(isPrerelease('v1.0.0-beta.2'), true);
      assert.strictEqual(isPrerelease('v1.0.0-rc.0'), true);
      assert.strictEqual(isPrerelease('v1.0.0-rc.1'), true);
      assert.strictEqual(isPrerelease('v1.0.0-next.1'), true);
      assert.strictEqual(isPrerelease('v1.0.0-canary.5'), true);
      assert.strictEqual(isPrerelease('v1.0.0-preview'), true);
      assert.strictEqual(isPrerelease('v1.0.0-dev.1'), true);
      assert.strictEqual(isPrerelease('1.2.0-beta.0'), true);
    });
  });

  describe('generateChangelog formatting', () => {
    test('formats regular stable release with Release title and no pre-release warning', () => {
      const output = generateChangelog({ version: 'v1.0.0', prerelease: false });
      assert.ok(output.includes('# Release v1.0.0'));
      assert.ok(!output.includes('Pre-release Build'));
      assert.ok(!output.includes('> [!WARNING]'));
      assert.ok(!output.includes('All changes since'));
    });

    test('formats pre-release with Pre-release title and warning banner when auto-detected', () => {
      const output = generateChangelog({ version: 'v1.1.0-beta.1' });
      assert.ok(output.includes('# Pre-release v1.1.0-beta.1'));
      assert.ok(output.includes('> [!WARNING]'));
      assert.ok(output.includes('**Pre-release Build**: This is an early preview/testing release (`v1.1.0-beta.1`)'));
      assert.ok(!output.includes('All changes since'));
    });

    test('includes authors in categorized commit entries', () => {
      const output = generateChangelog({ version: 'v1.1.0-beta.1' });
      assert.ok(output.includes('*(by @'));
    });

    test('honors explicit prerelease: true override for standard version', () => {
      const output = generateChangelog({ version: 'v1.0.0', prerelease: true });
      assert.ok(output.includes('# Pre-release v1.0.0'));
      assert.ok(output.includes('> [!WARNING]'));
    });

    test('honors explicit prerelease: false override for pre-release tag', () => {
      const output = generateChangelog({ version: 'v1.1.0-rc.1', prerelease: false });
      assert.ok(output.includes('# Release v1.1.0-rc.1'));
      assert.ok(!output.includes('> [!WARNING]'));
    });

    test('rejects path traversal in outputFile and invalid git refs', () => {
      assert.throws(() => resolveSafeOutputPath('../outside.md'), /Invalid output path/);
      assert.throws(() => resolveSafeOutputPath('/etc/passwd'), /Invalid output path/);
      assert.ok(resolveSafeOutputPath('RELEASE_CHANGELOG.md').endsWith('RELEASE_CHANGELOG.md'));

      assert.throws(
        () => generateChangelog({ version: 'v1.0.0', from: '--exec=whoami' }),
        /Invalid git ref/,
      );
      assert.throws(
        () => generateChangelog({ version: 'v1.0.0', from: 'v1.0.0; rm -rf /' }),
        /Invalid git ref/,
      );
    });
  });
});
