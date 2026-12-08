import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { ConfigError } from '../src/host/project.ts';
import { findVault, readVaultConfig, vaultExcludes, vaultLayout } from '../src/host/vault.ts';

interface TempEnv {
  tmp: string;
  home: string;
  writeText: (path: string, text: string) => void;
  writeBytes: (path: string, bytes: Uint8Array) => void;
  writeJson: (path: string, value: unknown) => void;
  mkdir: (path: string) => void;
  markVault: (root: string, layout?: 'tow' | 'dot', extra?: Record<string, unknown>) => string;
}

function withTempEnv(run: (ctx: TempEnv) => void): void {
  const tmp = realpathSync(mkdtempSync(join(tmpdir(), 'vscode-tow-vault-')));
  const home = join(tmp, 'home');
  mkdirSync(home, { recursive: true });
  try {
    const writeBytes = (path: string, bytes: Uint8Array): void => {
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, bytes);
    };
    const writeText = (path: string, text: string): void => {
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, text, 'utf8');
    };
    const writeJson = (path: string, value: unknown): void => {
      writeText(path, JSON.stringify(value));
    };
    const mkdir = (path: string): void => {
      mkdirSync(path, { recursive: true });
    };
    const markVault = (root: string, layout: 'tow' | 'dot' = 'tow', extra: Record<string, unknown> = {}): string => {
      const folder = layout === 'tow' ? 'tow' : '.tow';
      writeJson(join(root, folder, 'config.json'), { kind: 'vault', ...extra });
      return root;
    };
    run({ tmp, home, writeText, writeBytes, writeJson, mkdir, markVault });
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

test('vaultLayout follows TOW: tow, dot, legacy, plain', () => {
  withTempEnv(({ tmp, writeJson, writeText, writeBytes, mkdir, markVault }) => {
    const towWins = join(tmp, 'tow-wins');
    markVault(towWins, 'tow');
    markVault(towWins, 'dot');
    writeJson(join(towWins, 'tow.json'), {});
    assert.equal(vaultLayout(towWins), 'tow');

    const dotWins = join(tmp, 'dot-wins');
    markVault(dotWins, 'dot');
    writeJson(join(dotWins, 'tow.json'), {});
    assert.equal(vaultLayout(dotWins), 'dot');

    const legacyTowJson = join(tmp, 'legacy-tow-json');
    writeJson(join(legacyTowJson, 'tow.json'), {});
    assert.equal(vaultLayout(legacyTowJson), 'legacy');

    const legacyCategoryMd = join(tmp, 'legacy-category-md');
    writeText(join(legacyCategoryMd, 'Category-Dictionary.md'), '- `ai` : AI\n');
    assert.equal(vaultLayout(legacyCategoryMd), 'legacy');

    const legacyNonEmptyTagDict = join(tmp, 'legacy-nonempty-tag-dict');
    writeJson(join(legacyNonEmptyTagDict, 'Tag-Dictionary.json'), { rag: {} });
    assert.equal(vaultLayout(legacyNonEmptyTagDict), 'legacy');

    const emptyTagDict = join(tmp, 'empty-tag-dict');
    writeText(join(emptyTagDict, 'Tag-Dictionary.json'), '{\n}\n');
    assert.equal(vaultLayout(emptyTagDict), 'plain');

    const projectDot = join(tmp, 'project-dot');
    writeJson(join(projectDot, '.tow/config.json'), { kind: 'project' });
    assert.equal(vaultLayout(projectDot), 'plain');

    const projectTow = join(tmp, 'project-tow');
    writeJson(join(projectTow, 'tow/config.json'), { kind: 'project' });
    assert.equal(vaultLayout(projectTow), 'plain');

    const obsidianOnly = join(tmp, 'obsidian-only');
    mkdir(join(obsidianOnly, '.obsidian'));
    assert.equal(vaultLayout(obsidianOnly), 'plain');

    const corruptTow = join(tmp, 'corrupt-tow');
    writeBytes(join(corruptTow, 'tow/config.json'), Buffer.from([0xff, 0xfe]));
    assert.equal(vaultLayout(corruptTow), 'plain');

    const invalidTagDict = join(tmp, 'invalid-tag-dict');
    writeText(join(invalidTagDict, 'Tag-Dictionary.json'), '{');
    assert.equal(vaultLayout(invalidTagDict), 'legacy');

    const missing = join(tmp, 'missing');
    assert.equal(vaultLayout(missing), 'plain');
  });
});

test('readVaultConfig merges over the layout defaults', () => {
  withTempEnv(({ tmp, writeJson, writeText, mkdir, markVault }) => {
    const towVault = markVault(join(tmp, 'tow-vault'), 'tow', { scope: 'vault' });
    const towCfg = readVaultConfig(towVault);
    assert.deepEqual(towCfg, {
      projects: '01_Projects',
      areas: '02_Areas',
      resources: '03_Resources',
      archives: '04_Archives',
      projectArchive: 'archive',
      tagDictionary: 'tow/tag-dictionary.json',
      categoryDictionary: 'tow/category-dictionary.json',
      inbox: '00_Inbox',
      attachments: '99_Etc/attachments',
      dailyNotes: '02_Areas/daily-notes',
      misc: '99_Etc',
      scope: 'vault',
    });
    assert.equal('kind' in towCfg, false);

    const dotVault = markVault(join(tmp, 'dot-vault'), 'dot');
    assert.deepEqual(readVaultConfig(dotVault), {
      projects: '01_Projects',
      areas: '02_Areas',
      resources: '03_Resources',
      archives: '04_Archives',
      projectArchive: 'archive',
      tagDictionary: '.tow/tag-dictionary.json',
      categoryDictionary: '.tow/category-dictionary.json',
      inbox: '00_Inbox',
      attachments: '99_Etc/attachments',
      dailyNotes: '02_Areas/daily-notes',
      misc: '99_Etc',
      scope: 'para',
    });

    const legacyWithConfig = join(tmp, 'legacy-with-config');
    writeJson(join(legacyWithConfig, 'tow.json'), { areas: 'Areas', tagDictionary: 'meta/tags.json' });
    assert.equal(readVaultConfig(legacyWithConfig).areas, 'Areas');
    assert.equal(readVaultConfig(legacyWithConfig).tagDictionary, 'meta/tags.json');
    assert.equal(readVaultConfig(legacyWithConfig).categoryDictionary, 'Category-Dictionary.md');
    assert.equal(readVaultConfig(legacyWithConfig).scope, 'para');

    const legacyWithoutTowJson = join(tmp, 'legacy-without-tow-json');
    writeText(join(legacyWithoutTowJson, 'Category-Dictionary.md'), '- `ai` : AI\n');
    const legacyCfg = readVaultConfig(legacyWithoutTowJson);
    assert.equal(legacyCfg.tagDictionary, 'Tag-Dictionary.json');
    assert.equal(legacyCfg.scope, 'para');

    const plainRoot = join(tmp, 'plain-root');
    mkdir(plainRoot);
    assert.equal(readVaultConfig(plainRoot).tagDictionary, 'Tag-Dictionary.json');
  });
});

test('readVaultConfig rejects what TOW rejects', () => {
  withTempEnv(({ tmp, writeJson, writeText, writeBytes, markVault }) => {
    let idx = 0;
    const vaultWith = (bad: Record<string, unknown>): string => {
      idx += 1;
      return markVault(join(tmp, `bad-${idx}`), 'tow', bad);
    };

    const badConfigs: Record<string, unknown>[] = [
      { foo: 'x' },
      { scope: 'all' },
      { tagDictionary: '../d.json' },
      { tagDictionary: 'inside/../d.json' },
      { tagDictionary: '/abs/d.json' },
      { tagDictionary: '.' },
      { tagDictionary: 'tow/' },
      { categoryDictionary: 'meta/' },
      { attachments: '/outside' },
      { attachments: '../outside' },
      { attachments: 'inside/../outside' },
      { attachments: '.' },
      { dailyNotes: '.' },
      { projects: 'a/b' },
      { projects: '.' },
      { projects: '..' },
      { projectArchive: 'a/b' },
      { inbox: '' },
      { areas: 2 },
    ];
    for (const bad of badConfigs) {
      assert.throws(
        () => readVaultConfig(vaultWith(bad)),
        error => error instanceof ConfigError && error.message.startsWith('tow/config.json: '),
      );
    }

    const legacyBadKind = join(tmp, 'legacy-bad-kind');
    writeJson(join(legacyBadKind, 'tow.json'), { kind: 'project' });
    assert.throws(
      () => readVaultConfig(legacyBadKind),
      error => error instanceof ConfigError && error.message.startsWith('tow.json: '),
    );

    const legacyBadJson = join(tmp, 'legacy-bad-json');
    writeText(join(legacyBadJson, 'tow.json'), '{');
    assert.throws(
      () => readVaultConfig(legacyBadJson),
      error => error instanceof ConfigError && error.message.startsWith('tow.json: '),
    );

    const legacyArray = join(tmp, 'legacy-array');
    writeText(join(legacyArray, 'tow.json'), '[]');
    assert.throws(
      () => readVaultConfig(legacyArray),
      error => error instanceof ConfigError && error.message.startsWith('tow.json: '),
    );

    const legacyBadUtf8 = join(tmp, 'legacy-bad-utf8');
    writeBytes(join(legacyBadUtf8, 'tow.json'), Buffer.from([0x7b, 0x22, 0x61, 0x22, 0x3a, 0x22, 0xff, 0x22, 0x7d]));
    assert.throws(
      () => readVaultConfig(legacyBadUtf8),
      error => error instanceof ConfigError && error.message.startsWith('tow.json: '),
    );
  });
});

test('vaultExcludes keeps only the PARA folders in para scope', () => {
  withTempEnv(({ tmp, writeText, mkdir, markVault }) => {
    const root = markVault(join(tmp, 'vault'), 'tow');
    for (const dir of ['00_Inbox', '01_Projects', '02_Areas', '03_Resources', '04_Archives', '.obsidian']) {
      mkdir(join(root, dir));
    }
    writeText(join(root, 'notes.md'), '# Note\n');
    writeText(join(root, 'image.png'), '');
    const config = readVaultConfig(root);

    assert.deepEqual(vaultExcludes(root, config), ['00_Inbox', 'notes.md', 'tow']);

    const linkedTarget = join(tmp, 'external-dir');
    mkdir(linkedTarget);
    symlinkSync(linkedTarget, join(root, 'ExtraLink'));
    assert.deepEqual(vaultExcludes(root, config), ['00_Inbox', 'ExtraLink', 'notes.md', 'tow']);
  });
});

test('vaultExcludes leaves out only tow and a Markdown category dictionary in vault scope', () => {
  withTempEnv(({ tmp, writeText, mkdir, markVault }) => {
    const towRoot = markVault(join(tmp, 'tow-vault'), 'tow', { scope: 'vault' });
    mkdir(join(towRoot, '00_Inbox'));
    const towCfg = readVaultConfig(towRoot);
    assert.deepEqual(vaultExcludes(towRoot, towCfg), ['tow']);

    const legacyRoot = join(tmp, 'legacy-vault');
    writeText(join(legacyRoot, 'Category-Dictionary.md'), '- `ai` : AI\n');
    mkdir(join(legacyRoot, '00_Inbox'));
    const legacyCfg = readVaultConfig(legacyRoot);
    assert.deepEqual(vaultExcludes(legacyRoot, { ...legacyCfg, scope: 'vault' }), ['Category-Dictionary.md']);

    const missingMdRoot = join(tmp, 'missing-md-vault');
    writeText(join(missingMdRoot, 'tow.json'), '{"scope":"vault"}');
    assert.deepEqual(vaultExcludes(missingMdRoot, readVaultConfig(missingMdRoot)), []);

    const dotRoot = markVault(join(tmp, 'dot-vault'), 'dot', { scope: 'vault' });
    writeText(join(dotRoot, '.tow/category-dictionary.json'), '{}\n');
    assert.deepEqual(vaultExcludes(dotRoot, readVaultConfig(dotRoot)), []);
  });
});

test('findVault prefers the nearest vault above the folder', () => {
  withTempEnv(({ tmp, home, mkdir, markVault }) => {
    const outer = markVault(join(tmp, 'outer'), 'tow');
    const inner = markVault(join(outer, 'sub', 'inner'), 'dot');
    const project = join(inner, '01_Projects', 'p');
    const other = markVault(join(tmp, 'other'), 'tow');
    mkdir(project);

    assert.deepEqual(findVault(project, { TOW_VAULT: other }, home), { root: inner, source: 'ancestor' });
    assert.deepEqual(findVault(join(outer, '01_Projects', 'p'), { TOW_VAULT: other }, home), {
      root: outer,
      source: 'ancestor',
    });
  });
});

test('findVault then reads TOW_VAULT, then ~/.tow/config.json', () => {
  withTempEnv(({ tmp, home, writeJson, mkdir, markVault }) => {
    const vault = markVault(join(tmp, 'vault'), 'tow');
    const homeVault = markVault(join(home, 'notes-vault'), 'dot');
    const project = join(tmp, 'project');
    mkdir(project);

    assert.deepEqual(findVault(project, { TOW_VAULT: vault }, home), { root: vault, source: 'TOW_VAULT' });
    assert.deepEqual(findVault(project, { TOW_VAULT: '../vault' }, home), { root: vault, source: 'TOW_VAULT' });
    assert.deepEqual(findVault(project, { TOW_VAULT: '~/notes-vault' }, home), { root: homeVault, source: 'TOW_VAULT' });

    writeJson(join(home, '.tow/config.json'), { kind: 'user', vault });
    assert.deepEqual(findVault(project, {}, home), { root: vault, source: 'user' });
    assert.deepEqual(findVault(project, { TOW_VAULT: '' }, home), { root: vault, source: 'user' });
  });
});

test('findVault returns null without a vault and never treats home itself as one', () => {
  withTempEnv(({ home, mkdir, markVault }) => {
    markVault(home, 'tow');
    const project = join(home, 'work', 'p');
    mkdir(project);

    assert.equal(findVault(project, {}, home), null);
    assert.equal(findVault(home, {}, home), null);
  });
});

test('findVault reports a broken connection', () => {
  withTempEnv(({ tmp, home, writeJson, writeText, mkdir, markVault }) => {
    const vault = markVault(join(tmp, 'vault'), 'tow');
    const project = join(tmp, 'project');
    mkdir(project);

    assert.throws(() => findVault(project, { TOW_VAULT: join(home, 'missing') }, home), ConfigError);

    const fileTarget = join(tmp, 'not-a-dir');
    writeText(fileTarget, 'x');
    assert.throws(() => findVault(project, { TOW_VAULT: fileTarget }, home), ConfigError);

    writeJson(join(home, '.tow/config.json'), { kind: 'user', vault, extra: 1 });
    assert.throws(() => findVault(project, {}, home), ConfigError);

    writeJson(join(home, '.tow/config.json'), { kind: 'user', vault: 'relative/vault' });
    assert.throws(() => findVault(project, {}, home), ConfigError);

    writeJson(join(home, '.tow/config.json'), { kind: 'project', vault });
    assert.throws(() => findVault(project, {}, home), ConfigError);

    writeText(join(home, '.tow/config.json'), '{');
    assert.throws(() => findVault(project, {}, home), ConfigError);

    writeJson(join(home, '.tow/config.json'), { kind: 'user', vault: join(tmp, 'deleted-vault') });
    assert.throws(() => findVault(project, {}, home), ConfigError);
  });
});
