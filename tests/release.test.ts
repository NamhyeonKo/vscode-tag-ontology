import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

const SCRIPT = join(process.cwd(), 'scripts/check-release.mjs');

function withReleaseFixture(
  {
    version = '0.1.0',
    core = '0.4.0',
    changelog = '# Changelog\n\n## Unreleased\n\n## 0.1.0\n\n- Initial release.\n',
  }: { version?: string; core?: string | null; changelog?: string },
  fn: (dir: string) => void,
): void {
  const dir = mkdtempSync(join(tmpdir(), 'release-check-'));
  try {
    mkdirSync(dir, { recursive: true });
    writeFileSync(
      join(dir, 'package.json'),
      JSON.stringify({ name: 'tag-ontology', version, dependencies: core === null ? {} : { 'tag-ontology': core } }),
    );
    writeFileSync(join(dir, 'CHANGELOG.md'), changelog);
    fn(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const runCheck = (dir: string, tag: string): string =>
  execFileSync(process.execPath, [SCRIPT, '--dir', dir, '--tag', tag], { encoding: 'utf8', stdio: 'pipe' });

test('check-release accepts a valid X.Y.Z release tag, exact core version, and changelog heading', () => {
  withReleaseFixture({}, dir => {
    const out = runCheck(dir, '0.1.0');
    assert.match(out, /Release check passed for 0\.1\.0/);
  });
});

test('check-release rejects prefixed, zero, or prerelease tags', () => {
  for (const badTag of ['v0.1.0', '0.0.0', '0.1.0-next.1', '']) {
    withReleaseFixture({ version: badTag || '0.0.0' }, dir => {
      assert.throws(() => runCheck(dir, badTag));
    });
  }
});

test('check-release rejects mismatched package.json version', () => {
  withReleaseFixture({ version: '0.1.1' }, dir => {
    assert.throws(() => runCheck(dir, '0.1.0'));
  });
});

test('check-release rejects non-stable or range tag-ontology dependency versions', () => {
  for (const badCore of ['0.4.0-next.1', '^0.4.0', '~0.4.0', 'file:../tag-ontology', null]) {
    withReleaseFixture({ core: badCore }, dir => {
      assert.throws(() => runCheck(dir, '0.1.0'));
    });
  }
});

test('check-release rejects missing or prerelease-only CHANGELOG.md version headings', () => {
  withReleaseFixture({ changelog: '# Changelog\n\n## Unreleased\n' }, dir => {
    assert.throws(() => runCheck(dir, '0.1.0'));
  });
  withReleaseFixture({ changelog: '# Changelog\n\n## 0.1.0-next.1\n' }, dir => {
    assert.throws(() => runCheck(dir, '0.1.0'));
  });
});

test('release workflow defines tag trigger, checks, VSIX attestation, draft release, and registry publish jobs', () => {
  const workflow = readFileSync('.github/workflows/release.yml', 'utf8');
  for (const expected of [
    "tags: ['[0-9]*.[0-9]*.[0-9]*']",
    'check-release.mjs',
    'vsce package --no-dependencies',
    'attest-build-provenance',
    'gh release create',
    'publish-marketplace:',
    'publish-openvsx:',
    'vsce publish --oidc --packagePath',
    'ovsx publish',
    'id-token: write',
  ]) {
    assert.ok(workflow.includes(expected), `missing workflow snippet: ${expected}`);
  }
});
