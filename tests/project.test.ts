import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { ConfigError, DEFAULT_EXCLUDE, inDocs, readProjectScope } from '../src/host/project.ts';

interface TempProject {
  root: string;
  write: (relativePath: string, value: unknown) => void;
  writeText: (relativePath: string, text: string) => void;
  mkdir: (relativePath: string) => void;
}

function withTempProject(run: (project: TempProject) => void): void {
  const root = mkdtempSync(join(tmpdir(), 'vscode-tow-project-'));
  try {
    const writeText = (relativePath: string, text: string): void => {
      const target = join(root, relativePath);
      mkdirSync(dirname(target), { recursive: true });
      writeFileSync(target, text, 'utf8');
    };
    const write = (relativePath: string, value: unknown): void => {
      writeText(relativePath, JSON.stringify(value));
    };
    const mkdir = (relativePath: string): void => {
      mkdirSync(join(root, relativePath), { recursive: true });
    };
    run({ root, write, writeText, mkdir });
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

test('readProjectScope uses the default excludes when there is no config', () => {
  assert.deepEqual(DEFAULT_EXCLUDE, ['node_modules', 'dist', 'build', 'out', 'coverage']);

  withTempProject(({ root }) => {
    const first = readProjectScope(root);
    assert.deepEqual(first, { configured: false, exclude: [...DEFAULT_EXCLUDE], docs: [] });

    first.exclude.push('extra');
    assert.deepEqual(readProjectScope(root), { configured: false, exclude: [...DEFAULT_EXCLUDE], docs: [] });
  });
});

test('readProjectScope uses only the configured exclude and docs', () => {
  withTempProject(({ root, write }) => {
    write('.tow/config.json', { kind: 'project', exclude: ['vendor'], docs: ['docs'] });
    assert.deepEqual(readProjectScope(root), { configured: true, exclude: ['vendor'], docs: ['docs'] });
  });
});

test('readProjectScope treats missing lists as empty', () => {
  withTempProject(({ root, write }) => {
    write('.tow/config.json', { kind: 'project' });
    assert.deepEqual(readProjectScope(root), { configured: true, exclude: [], docs: [] });

    write('.tow/config.json', { kind: 'project', docs: ['docs'] });
    assert.deepEqual(readProjectScope(root), { configured: true, exclude: [], docs: ['docs'] });

    write('.tow/config.json', { kind: 'project', exclude: ['vendor'], extra: 1 });
    assert.deepEqual(readProjectScope(root), { configured: true, exclude: ['vendor'], docs: [] });
  });
});

test('readProjectScope rejects a config TOW would reject', () => {
  withTempProject(({ root, write, writeText }) => {
    write('.tow/config.json', { kind: 'project', exclude: 'vendor' });
    assert.throws(
      () => readProjectScope(root),
      error => error instanceof ConfigError && error.message === 'project config docs and exclude must be lists of strings',
    );

    write('.tow/config.json', { kind: 'project', docs: [123] });
    assert.throws(
      () => readProjectScope(root),
      error => error instanceof ConfigError && error.message === 'project config docs and exclude must be lists of strings',
    );

    write('.tow/config.json', { kind: 'project', docs: null });
    assert.throws(() => readProjectScope(root), ConfigError);

    write('.tow/config.json', { kind: 'project', exclude: null });
    assert.throws(() => readProjectScope(root), ConfigError);

    writeText('.tow/config.json', '{');
    assert.throws(() => readProjectScope(root), ConfigError);

    writeText('.tow/config.json', '');
    assert.throws(() => readProjectScope(root), ConfigError);

    writeText('.tow/config.json', '[]');
    assert.throws(() => readProjectScope(root), ConfigError);

    writeText('.tow/config.json', 'null');
    assert.throws(() => readProjectScope(root), ConfigError);

    write('.tow/config.json', { exclude: [] });
    assert.throws(
      () => readProjectScope(root),
      error => error instanceof ConfigError && /kind/.test(error.message),
    );

    write('.tow/config.json', { kind: 'vault' });
    assert.throws(
      () => readProjectScope(root),
      error => error instanceof ConfigError && /kind/.test(error.message),
    );
  });
});

test('readProjectScope surfaces non-ENOENT read errors as ConfigError', () => {
  withTempProject(({ root, mkdir }) => {
    mkdir('.tow/config.json');
    assert.throws(
      () => readProjectScope(root),
      error => error instanceof ConfigError && error.cause instanceof Error,
    );
  });

  withTempProject(({ root, writeText }) => {
    writeText('.tow', 'not a directory');
    assert.throws(
      () => readProjectScope(root),
      error => error instanceof ConfigError && error.cause instanceof Error,
    );
  });
});

test('inDocs matches path prefixes, not globs', () => {
  assert.equal(inDocs('README.md', []), true);
  assert.equal(inDocs('docs/a.md', ['docs/']), true);
  assert.equal(inDocs('docs/a.md', ['docs///']), true);
  assert.equal(inDocs('docs/a/b.md', ['docs']), true);
  assert.equal(inDocs('docs', ['docs']), true);
  assert.equal(inDocs('docs2/a.md', ['docs']), false);
  assert.equal(inDocs('README.md', ['README.md']), true);
  assert.equal(inDocs('docs/a.md', ['docs/*']), false);
  assert.equal(inDocs('README.md', ['']), false);
  assert.equal(inDocs('README.md', ['/']), false);
});
