import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import test from 'node:test';
import { ConfigError } from '../src/host/project.ts';
import { emptyDraft } from 'tag-ontology';
import { saveChanges } from '../src/host/dictionary.ts';
import { ensureDictionary, setUpProject } from '../src/host/setup.ts';

interface TempSetupEnv {
  tmp: string;
  home: string;
  root: string;
  readText: (relativePath: string, base?: string) => string;
  writeText: (relativePath: string, text: string, base?: string) => void;
  writeBytes: (path: string, bytes: Uint8Array) => void;
  mkdir: (relativePath: string, base?: string) => void;
  markVault: (dir: string, layout?: 'tow' | 'dot') => string;
}

function withTempSetupEnv(run: (ctx: TempSetupEnv) => void): void {
  const tmp = realpathSync(mkdtempSync(join(tmpdir(), 'vscode-tow-setup-')));
  const home = join(tmp, 'home');
  const root = join(tmp, 'project');
  mkdirSync(home, { recursive: true });
  mkdirSync(root, { recursive: true });
  try {
    const readText = (relativePath: string, base = root): string => readFileSync(join(base, relativePath), 'utf8');
    const writeBytes = (path: string, bytes: Uint8Array): void => {
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, bytes);
    };
    const writeText = (relativePath: string, text: string, base = root): void => {
      const target = join(base, relativePath);
      mkdirSync(dirname(target), { recursive: true });
      writeFileSync(target, text, 'utf8');
    };
    const mkdir = (relativePath: string, base = root): void => {
      mkdirSync(join(base, relativePath), { recursive: true });
    };
    const markVault = (dir: string, layout: 'tow' | 'dot' = 'tow'): string => {
      const folder = layout === 'tow' ? 'tow' : '.tow';
      writeText(join(folder, 'config.json'), '{"kind":"vault"}\n', dir);
      return dir;
    };
    run({ tmp, home, root, readText, writeText, writeBytes, mkdir, markVault });
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

function gitRun(cwd: string, ...args: string[]): string {
  return execFileSync('git', ['-C', cwd, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
}

function gitInit(cwd: string): void {
  execFileSync('git', ['init', cwd], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  gitRun(cwd, 'config', 'user.name', 'TOW Test');
  gitRun(cwd, 'config', 'user.email', 'tow-test@example.invalid');
  gitRun(cwd, 'config', 'commit.gpgsign', 'false');
}

function gitCommitAll(cwd: string): void {
  gitRun(cwd, 'add', '.');
  gitRun(cwd, 'commit', '-m', 'test');
}

test('setUpProject writes what tow project init writes in local mode', () => {
  withTempSetupEnv(({ root, home, readText }) => {
    const created = setUpProject(root, home, null);
    assert.deepEqual(
      created.map(f => relative(root, f)),
      ['.tow/.gitignore', '.tow/config.json', '.tow/documents.json', '.tow/tag-dictionary.json'],
    );
    assert.equal(
      readText('.tow/.gitignore'),
      '# Created by TOW: keeps .tow/ out of Git (local mode).\n# To commit .tow/ (shared mode), replace the line below with: documents.local.json\n*\n',
    );
    assert.equal(
      readText('.tow/config.json'),
      '{\n  "kind": "project",\n  "exclude": [\n    "node_modules",\n    "dist",\n    "build",\n    "out",\n    "coverage"\n  ]\n}\n',
    );
    assert.equal(readText('.tow/documents.json'), '{\n}\n');
    assert.equal(readText('.tow/tag-dictionary.json'), '{\n}\n');
  });
});

test('setUpProject copies the vault tag manual only when a vault has one', () => {
  withTempSetupEnv(({ tmp, root, home, readText, writeText, writeBytes, mkdir, markVault }) => {
    const towVault = markVault(join(tmp, 'tow-vault'), 'tow');
    writeText('tow/tags.md', '# Tags\n', towVault);
    const created = setUpProject(root, home, towVault);
    assert.deepEqual(
      created.map(f => relative(root, f)),
      ['.tow/.gitignore', '.tow/config.json', '.tow/documents.json', '.tow/tag-dictionary.json', '.tow/tags.md'],
    );
    assert.equal(readText('.tow/tags.md'), '# Tags\n');

    const dotVault = markVault(join(tmp, 'dot-vault'), 'dot');
    writeText('.tow/tags.md', '# Dot Tags\n', dotVault);
    const dotProject = join(tmp, 'dot-project');
    mkdir('.', dotProject);
    setUpProject(dotProject, home, dotVault);
    assert.equal(readText('.tow/tags.md', dotProject), '# Dot Tags\n');

    const other = join(tmp, 'other');
    mkdir('.', other);
    setUpProject(other, home, null);
    assert.equal(existsSync(join(other, '.tow/tags.md')), false);

    const noManualVault = markVault(join(tmp, 'no-manual-vault'), 'tow');
    const noManualProject = join(tmp, 'no-manual-project');
    mkdir('.', noManualProject);
    setUpProject(noManualProject, home, noManualVault);
    assert.equal(existsSync(join(noManualProject, '.tow/tags.md')), false);

    const badUtf8Vault = markVault(join(tmp, 'bad-utf8-vault'), 'tow');
    writeBytes(join(badUtf8Vault, 'tow/tags.md'), Buffer.from([0xff, 0xfe]));
    const badManualProject = join(tmp, 'bad-manual-project');
    mkdir('.', badManualProject);
    assert.throws(
      () => setUpProject(badManualProject, home, badUtf8Vault),
      error => error instanceof ConfigError && /can't read vault tag manual/.test(error.message),
    );
    assert.equal(existsSync(join(badManualProject, '.tow')), false);
  });
});

test('setUpProject writes nothing when any target exists', () => {
  withTempSetupEnv(({ tmp, root, home, writeText, mkdir }) => {
    writeText('.tow/tag-dictionary.json', 'mine');
    assert.throws(() => setUpProject(root, home, null), /already exists: \.tow\/tag-dictionary\.json/);
    assert.deepEqual(readdirSync(join(root, '.tow')), ['tag-dictionary.json']);

    const brokenLinkProject = join(tmp, 'broken-link-project');
    mkdir('.tow', brokenLinkProject);
    symlinkSync(join(tmp, 'missing-target'), join(brokenLinkProject, '.tow/config.json'));
    assert.throws(() => setUpProject(brokenLinkProject, home, null), /already exists: \.tow\/config\.json/);
    assert.deepEqual(readdirSync(join(brokenLinkProject, '.tow')), ['config.json']);

    const outside = join(tmp, 'outside');
    mkdir('.', outside);
    const escapingProject = join(tmp, 'escaping-project');
    mkdir('.', escapingProject);
    symlinkSync(outside, join(escapingProject, '.tow'));
    assert.throws(
      () => setUpProject(escapingProject, home, null),
      error => error instanceof ConfigError && /must stay inside the project/.test(error.message),
    );
    assert.deepEqual(readdirSync(outside), []);
  });
});

test('setUpProject refuses a vault folder and the home folder', () => {
  withTempSetupEnv(({ tmp, root, home, writeText, mkdir, markVault }) => {
    markVault(root, 'tow');
    assert.throws(() => setUpProject(root, home, null), /vault/);
    assert.equal(existsSync(join(root, '.tow')), false);

    const legacyVault = join(tmp, 'legacy-vault');
    writeText('tow.json', '{}\n', legacyVault);
    assert.throws(() => setUpProject(legacyVault, home, null), /vault/);

    assert.throws(() => setUpProject(home, home, null), ConfigError);
    assert.equal(existsSync(join(home, '.tow')), false);

    const homeAlias = join(tmp, 'home-alias');
    symlinkSync(home, homeAlias);
    mkdir('.', home);
    assert.throws(() => setUpProject(homeAlias, home, null), ConfigError);
  });
});

test('setUpProject keeps .tow out of Git', () => {
  withTempSetupEnv(({ tmp, root, home, mkdir }) => {
    gitInit(root);
    setUpProject(root, home, null);
    assert.equal(gitRun(root, 'status', '--porcelain', '--untracked-files=all'), '');
    assert.equal(gitRun(root, 'check-ignore', '-q', '.tow/config.json'), '');

    const repo = join(tmp, 'outer-repo');
    const nested = join(repo, 'work', 'nested');
    mkdir('.', nested);
    gitInit(repo);
    setUpProject(nested, home, null);
    assert.equal(gitRun(repo, 'status', '--porcelain', '--untracked-files=all'), '');
    assert.equal(gitRun(repo, 'check-ignore', '-q', 'work/nested/.tow/config.json'), '');
  });
});

test('setUpProject refuses local mode when .tow has tracked files', () => {
  withTempSetupEnv(({ root, home, writeText }) => {
    gitInit(root);
    writeText('.tow/notes.txt', 'x');
    gitCommitAll(root);
    assert.throws(() => setUpProject(root, home, null), /tracked files/);
    assert.equal(existsSync(join(root, '.tow/config.json')), false);
    assert.equal(existsSync(join(root, '.tow/.gitignore')), false);
  });
});

test('setUpProject treats unavailable git outside repos as non-Git, and fails closed for broken Git repos', () => {
  withTempSetupEnv(({ tmp, root, home, mkdir }) => {
    const brokenRepo = join(tmp, 'broken-repo');
    mkdir('.git', brokenRepo);
    assert.throws(
      () => setUpProject(brokenRepo, home, null),
      error => error instanceof ConfigError && /Git failed for project/.test(error.message),
    );
    assert.equal(existsSync(join(brokenRepo, '.tow')), false);

    const origPath = process.env.PATH;
    process.env.PATH = '';
    try {
      const created = setUpProject(root, home, null);
      assert.equal(created.length, 4);
      assert.throws(
        () => setUpProject(brokenRepo, home, null),
        error => error instanceof ConfigError && /Git failed for project/.test(error.message),
      );
    } finally {
      process.env.PATH = origPath;
    }
  });
});

test('setUpProject rolls back created files if post-write git check-ignore verification fails', () => {
  withTempSetupEnv(({ tmp, root, home, writeText, mkdir }) => {
    const fakeBin = join(tmp, 'fake-bin');
    mkdir('.', fakeBin);
    const fakeGit = join(fakeBin, 'git');
    writeFileSync(
      fakeGit,
      [
        '#!/bin/sh',
        'case "$*" in',
        '  *rev-parse*) printf "repo\\n"; exit 0 ;;',
        '  *ls-files*) exit 0 ;;',
        '  *check-ignore*) exit 1 ;;',
        '  *) exit 0 ;;',
        'esac',
      ].join('\n') + '\n',
      'utf8',
    );
    chmodSync(fakeGit, 0o755);

    const origPath = process.env.PATH;
    process.env.PATH = `${fakeBin}:${origPath ?? ''}`;
    try {
      assert.throws(
        () => setUpProject(root, home, null),
        error => error instanceof ConfigError && error.message === '.tow/.gitignore verification failed for .tow/config.json',
      );
      assert.equal(existsSync(join(root, '.tow')), false);

      const keepProject = join(tmp, 'keep-project');
      writeText('keep.txt', 'keep', join(keepProject, '.tow'));
      assert.throws(() => setUpProject(keepProject, home, null), ConfigError);
      assert.deepEqual(readdirSync(join(keepProject, '.tow')), ['keep.txt']);

      writeFileSync(
        fakeGit,
        [
          '#!/bin/sh',
          'case "$*" in',
          '  *rev-parse*) printf "repo\\n"; exit 0 ;;',
          '  *check-ignore*) printf "bad ignore rule\\n" >&2; exit 128 ;;',
          '  *) exit 0 ;;',
          'esac',
        ].join('\n') + '\n',
        'utf8',
      );
      assert.throws(
        () => setUpProject(root, home, null),
        error => error instanceof ConfigError && /Git failed while checking project metadata ignores/.test(error.message),
      );
      assert.equal(existsSync(join(root, '.tow')), false);

      writeFileSync(
        fakeGit,
        [
          '#!/bin/sh',
          'case "$*" in',
          '  *rev-parse*) printf "repo\\n"; exit 0 ;;',
          '  *check-ignore*) exit 1 ;;',
          '  *ls-files*) printf "ls-files broke\\n" >&2; exit 128 ;;',
          '  *) exit 0 ;;',
          'esac',
        ].join('\n') + '\n',
        'utf8',
      );
      assert.throws(
        () => setUpProject(root, home, null),
        error => error instanceof ConfigError && /Git failed while determining project file status/.test(error.message),
      );
      assert.equal(existsSync(join(root, '.tow')), false);
    } finally {
      process.env.PATH = origPath;
    }
  });
});

test('ensureDictionary sets up an unconfigured project on its first write', () => {
  withTempSetupEnv(({ home, root, readText }) => {
    const file = join(root, '.tow', 'tag-dictionary.json');
    assert.equal(ensureDictionary(root, home, null, file), 'project');
    assert.equal(readText('.tow/tag-dictionary.json'), '{\n}\n');
    assert.match(readText('.tow/config.json'), /"kind": "project"/);
    assert.equal(ensureDictionary(root, home, null, file), null);
    // The sidebar's form for a dictionary not created yet sends an empty base; it matches the new file.
    assert.equal(saveChanges(file, [{ kind: 'add', draft: { ...emptyDraft(), name: 'rag' } }], {}).ok, true);
    assert.deepEqual(Object.keys(JSON.parse(readText('.tow/tag-dictionary.json')) as object), ['rag']);
  });
});

test('ensureDictionary only creates the dictionary when the project is configured or setup is refused', () => {
  withTempSetupEnv(({ home, root, readText, writeText }) => {
    writeText('.tow/config.json', '{"kind":"project"}\n');
    const file = join(root, '.tow', 'tag-dictionary.json');
    assert.equal(ensureDictionary(root, home, null, file), 'dictionary');
    assert.equal(readText('.tow/config.json'), '{"kind":"project"}\n');
    assert.equal(readText('.tow/tag-dictionary.json'), '{\n}\n');
  });
  withTempSetupEnv(({ home, root, readText, writeText }) => {
    writeText('.tow/documents.json', '{}\n');
    const file = join(root, '.tow', 'tag-dictionary.json');
    assert.equal(ensureDictionary(root, home, null, file), 'dictionary');
    assert.equal(readText('.tow/documents.json'), '{}\n');
    assert.equal(readText('.tow/tag-dictionary.json'), '{\n}\n');
  });
});
