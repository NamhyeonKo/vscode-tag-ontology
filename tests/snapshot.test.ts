import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import test from 'node:test';
import { DEFAULT_VIEW_SETTINGS } from 'tag-ontology/view';
import type { HostMessage, WebviewMessage } from '../src/messages.ts';
import { documentFile, isWatched, noteInRoot, readSnapshot, type Snapshot } from '../src/host/snapshot.ts';

interface TempWorkspace {
  tmp: string;
  home: string;
  root: string;
  writeText: (relativePath: string, text: string, base?: string) => void;
  writeJson: (relativePath: string, value: unknown, base?: string) => void;
  mkdir: (relativePath: string, base?: string) => void;
}

function withTempWorkspace(run: (ws: TempWorkspace) => void): void {
  const tmp = realpathSync(mkdtempSync(join(tmpdir(), 'vscode-tow-snapshot-')));
  const home = join(tmp, 'home');
  const root = join(tmp, 'workspace');
  mkdirSync(home, { recursive: true });
  mkdirSync(root, { recursive: true });
  try {
    const writeText = (relativePath: string, text: string, base = root): void => {
      const target = join(base, relativePath);
      mkdirSync(dirname(target), { recursive: true });
      writeFileSync(target, text, 'utf8');
    };
    const writeJson = (relativePath: string, value: unknown, base = root): void => {
      writeText(relativePath, JSON.stringify(value), base);
    };
    const mkdir = (relativePath: string, base = root): void => {
      mkdirSync(join(base, relativePath), { recursive: true });
    };
    run({ tmp, home, root, writeText, writeJson, mkdir });
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

test('readSnapshot scans an unconfigured folder with the default excludes', () => {
  withTempWorkspace(({ root, home, writeText }) => {
    writeText('README.md', '# Project\n');
    writeText('dist/x.md', '# Built\n');

    const s = readSnapshot(root, 'project', {}, home);
    assert.equal(s.source, 'project');
    assert.equal(s.root, root);
    assert.equal(s.configured, false);
    assert.deepEqual(s.dictionary, { file: join(root, '.tow/tag-dictionary.json'), exists: false });
    assert.equal(s.raw, undefined);
    assert.equal(s.hash, null);
    assert.deepEqual(s.documents.map(d => d.path), ['README.md']);
    assert.deepEqual(s.issues, []);
    assert.deepEqual(s.errors, []);
    assert.equal(s.vault, null);
  });
});

test('readSnapshot reads the dictionary and reports its problems', () => {
  withTempWorkspace(({ root, home, writeJson, writeText }) => {
    writeJson('.tow/config.json', { kind: 'project' });
    writeJson('.tow/tag-dictionary.json', { a: { description: '', broader: [] } });
    writeText('README.md', '---\ntags: [a]\n---\n');

    const s = readSnapshot(root, 'project', {}, home);
    assert.equal(s.configured, true);
    assert.equal(s.dictionary.exists, true);
    assert.match(s.hash!, /^sha256:/);
    assert.deepEqual(Object.keys(s.raw as object), ['a']);
    assert.ok(s.issues.some(i => i.code === 'empty-description'));
    assert.deepEqual(s.errors, []);
  });
});

test('readSnapshot keeps going when the dictionary is not JSON', () => {
  withTempWorkspace(({ root, home, writeJson, writeText }) => {
    writeJson('.tow/config.json', { kind: 'project' });
    writeText('.tow/tag-dictionary.json', '{');
    writeText('docs/a.md', '# Note\n');

    const s = readSnapshot(root, 'project', {}, home);
    assert.equal(s.dictionary.exists, true);
    assert.equal(s.raw, undefined);
    assert.match(s.hash!, /^sha256:/);
    assert.ok(s.issues.some(i => i.code === 'invalid-dictionary'));
    assert.deepEqual(s.documents.map(d => d.path), ['docs/a.md']);
  });
});

test('readSnapshot still validates parsed non-object JSON dictionaries', () => {
  withTempWorkspace(({ root, home, writeJson, writeText }) => {
    writeJson('.tow/config.json', { kind: 'project' });
    writeText('.tow/tag-dictionary.json', '[]');
    writeText('a.md', '# Note\n');

    const s = readSnapshot(root, 'project', {}, home);
    assert.deepEqual(s.raw, []);
    assert.match(s.hash!, /^sha256:/);
    assert.deepEqual(
      s.issues.map(i => i.code),
      ['invalid-dictionary'],
    );
  });
});

test('readSnapshot treats a vault folder as its own project', () => {
  withTempWorkspace(({ root, home, writeJson, writeText }) => {
    writeJson('tow/config.json', { kind: 'vault' });
    writeJson('tow/tag-dictionary.json', { ai: { description: 'AI', broader: [] } });
    writeText('01_Projects/a.md', '# Project note\n');
    writeText('loose.md', '# Loose note\n');

    const s = readSnapshot(root, 'project', {}, home);
    assert.equal(s.vault, null);
    assert.equal(s.configured, true);
    assert.equal(s.dictionary.file, join(root, 'tow/tag-dictionary.json'));
    assert.equal(s.dictionary.exists, true);
    assert.deepEqual(s.documents.map(d => d.path), ['01_Projects/a.md']);
  });
});

test('readSnapshot names the connected vault', () => {
  withTempWorkspace(({ tmp, root, home, writeJson, writeText }) => {
    const vault = join(tmp, 'vault');
    writeJson('tow/config.json', { kind: 'vault' }, vault);
    writeText('README.md', '# Project\n', root);

    assert.equal(readSnapshot(root, 'project', { TOW_VAULT: vault }, home).vault, vault);
  });
});

test('readSnapshot reports a broken vault connection without losing the project', () => {
  withTempWorkspace(({ root, home, writeText }) => {
    writeText('README.md', '# Project\n');

    const s = readSnapshot(root, 'project', { TOW_VAULT: join(home, 'missing') }, home);
    assert.equal(s.vault, null);
    assert.equal(s.errors.length, 1);
    assert.ok(s.documents.length > 0);
  });
});

test('readSnapshot falls back to the default excludes when .tow/config.json is invalid', () => {
  withTempWorkspace(({ root, home, writeText }) => {
    writeText('.tow/config.json', '{');
    writeText('README.md', '# Project\n');
    writeText('dist/x.md', '# Built\n');

    const s = readSnapshot(root, 'project', {}, home);
    assert.equal(s.configured, true);
    assert.equal(s.errors.length, 1);
    assert.deepEqual(s.documents.map(d => d.path), ['README.md']);
  });
});

test('readSnapshot falls back to findDictionary and empty excludes when vault config is invalid', () => {
  withTempWorkspace(({ root, home, writeJson, writeText }) => {
    writeJson('tow/config.json', { kind: 'vault', scope: 'invalid-scope' });
    writeJson('.tow/tag-dictionary.json', { ai: { description: 'AI', broader: [] } });
    writeText('01_Projects/a.md', '# Project\n');
    writeText('loose.md', '# Loose\n');

    const s = readSnapshot(root, 'project', {}, home);
    assert.equal(s.configured, true);
    assert.equal(s.errors.length, 1);
    assert.equal(s.dictionary.file, join(root, '.tow/tag-dictionary.json'));
    assert.equal(s.dictionary.exists, true);
    assert.deepEqual(s.documents.map(d => d.path), ['01_Projects/a.md', 'loose.md']);
  });
});

test('readSnapshot of a vault source does not look for another vault', () => {
  withTempWorkspace(({ tmp, home, writeJson, writeText }) => {
    const vault = join(tmp, 'vault');
    const other = join(tmp, 'other-vault');
    writeJson('tow/config.json', { kind: 'vault' }, vault);
    writeJson('tow/config.json', { kind: 'vault' }, other);
    writeText('01_Projects/a.md', '# Note\n', vault);

    const s = readSnapshot(vault, 'vault', { TOW_VAULT: other }, home);
    assert.equal(s.source, 'vault');
    assert.equal(s.vault, null);
    assert.deepEqual(s.errors, []);

    const withDefaults = readSnapshot(vault, 'vault');
    assert.equal(withDefaults.source, 'vault');
    assert.equal(withDefaults.vault, null);
  });
});

test('readSnapshot resolves symlinked root and sorts combined issues with compareIssues', () => {
  withTempWorkspace(({ tmp, root, home, writeJson, writeText }) => {
    writeJson('.tow/config.json', { kind: 'project' });
    writeJson('.tow/tag-dictionary.json', {
      warnTag: { description: '', broader: [] },
      badTag: { description: 'Bad', broader: ['missing'] },
    });
    writeJson('.tow/documents.json', { 'missing.md': { tags: ['warnTag'] } });
    writeText('bad-note.md', '---\n[\n---\n');

    const linkRoot = join(tmp, 'workspace-link');
    symlinkSync(root, linkRoot);
    const s = readSnapshot(linkRoot, 'project', {}, home);

    assert.equal(s.root, root);
    assert.deepEqual(
      s.issues.map(i => ({ severity: i.severity, code: i.code, tag: i.tag, path: i.path })),
      [
        { severity: 'error', code: 'unknown-reference', tag: 'badTag', path: undefined },
        { severity: 'warning', code: 'invalid-frontmatter', tag: undefined, path: 'bad-note.md' },
        { severity: 'warning', code: 'overlay-missing-note', tag: undefined, path: 'missing.md' },
        { severity: 'warning', code: 'empty-description', tag: 'warnTag', path: undefined },
      ],
    );
  });
});

test('readSnapshot collects overlay errors alongside documents and dictionary', () => {
  withTempWorkspace(({ root, home, writeJson, writeText }) => {
    writeJson('.tow/config.json', { kind: 'project' });
    writeJson('.tow/tag-dictionary.json', {});
    writeText('.tow/documents.json', '{');
    writeText('README.md', '# Note\n');

    const s = readSnapshot(root, 'project', {}, home);
    assert.equal(s.errors.length, 1);
    assert.match(s.errors[0]!, /documents\.json/);
    assert.deepEqual(s.documents.map(d => d.path), ['README.md']);
  });
});

test('readSnapshot applies exclude and docs from .tow/config.json and rethrows unexpected fs errors', () => {
  withTempWorkspace(({ root, home, writeJson, writeText, mkdir }) => {
    writeJson('.tow/config.json', { kind: 'project', exclude: ['docs/skip'], docs: ['docs'] });
    writeText('README.md', '# Root\n');
    writeText('docs/keep.md', '# Keep\n');
    writeText('docs/skip/ignored.md', '# Ignored\n');

    const s = readSnapshot(root, 'project', {}, home);
    assert.deepEqual(s.documents.map(d => d.path), ['docs/keep.md']);

    mkdir('.tow/documents.json');
    assert.throws(() => readSnapshot(root, 'project', {}, home), error => error instanceof Error && 'code' in error && error.code === 'EISDIR');
  });
});

test('isWatched picks the files a snapshot depends on', () => {
  withTempWorkspace(({ root, home, writeJson }) => {
    const plainSnapshot = readSnapshot(root, 'project', {}, home);
    assert.equal(isWatched('.tow/tag-dictionary.json', plainSnapshot), true);

    const vaultRoot = join(root, 'vault-dir');
    writeJson('tow/config.json', { kind: 'vault', tagDictionary: 'meta/tags.json' }, vaultRoot);
    writeJson('meta/tags.json', {}, vaultRoot);

    const s: Snapshot = readSnapshot(vaultRoot, 'vault', {}, home);
    for (const path of [
      'docs/a.md',
      'docs\\a.md',
      '.tow/config.json',
      '.tow\\config.json',
      '.tow/documents.json',
      '.tow/documents.local.json',
      'tow/config.json',
      'tow.json',
      relative(vaultRoot, s.dictionary.file),
      relative(vaultRoot, s.dictionary.file).replaceAll('/', '\\'),
    ]) {
      assert.equal(isWatched(path, s), true, path);
    }

    for (const path of ['package.json', '.github/x.md', 'docs\\.hidden\\a.md', 'a.txt', '']) {
      assert.equal(isWatched(path, s), false, path);
    }

    // Type check for shared host/webview message contract without runtime dependency.
    const hostMessages: HostMessage[] = [
      { type: 'settings', settings: DEFAULT_VIEW_SETTINGS, locale: 'en' },
      { type: 'snapshot', snapshot: s, vault: null },
      { type: 'snapshot', snapshot: s, vault: null, reply: true },
      { type: 'saved', result: { ok: true, hash: 'sha256:abc' } },
      { type: 'saved', result: { ok: true, hash: 'sha256:abc' }, imported: 'a' },
    ];
    const webviewMessages: WebviewMessage[] = [
      { type: 'ready' },
      { type: 'save-change', change: { kind: 'delete', tag: 'a' }, base: {} },
      { type: 'create-dictionary' },
      { type: 'set-up-project' },
      { type: 'import-concept', tag: 'a' },
      { type: 'show', source: 'project' },
      { type: 'open-document', source: 'project', path: 'a.md' },
    ];
    assert.equal(hostMessages.length, 5);
    assert.equal(webviewMessages.length, 7);
  });
});

test('documentFile resolves only listed documents', () => {
  withTempWorkspace(({ root, home, writeText }) => {
    writeText('README.md', '# A\n'); writeText('dist/x.md', '# B\n');
    const s = readSnapshot(root, 'project', {}, home);
    assert.equal(documentFile(s, 'README.md'), join(root, 'README.md'));
    for (const bad of ['dist/x.md', '../README.md', join(root, 'README.md'), 'missing.md']) assert.equal(documentFile(s, bad), null, bad);
  });
});

test('noteInRoot refuses paths outside the root', () => {
  assert.equal(noteInRoot('/v', '/v/notes/a.md'), 'notes/a.md');
  for (const bad of ['/v/../x.md', '/other/a.md', '/v/.obsidian/a.md', '/v/notes/a.txt', '/v']) assert.equal(noteInRoot('/v', bad), null, bad);
});
