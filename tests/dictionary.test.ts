import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { draftOf, emptyDraft, serialize, type Change, type Draft, type RawDictionary } from 'tag-ontology';
import { readDictionary } from 'tag-ontology/vault';
import { createDictionary, dictionaryLocation, saveChanges } from '../src/host/dictionary.ts';
import type { VaultConfig } from '../src/host/vault.ts';

const TOW_CONFIG: VaultConfig = {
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
  scope: 'para',
};

interface TempDictEnv {
  tmp: string;
  root: string;
  file: string;
  touch: (relativePath: string) => void;
  readText: (relativePath: string) => string;
  writeText: (path: string, text: string) => void;
  writeBytes: (path: string, bytes: Uint8Array) => void;
  writeDict: (dict: RawDictionary, target?: string) => void;
  mkdir: (relativePath: string) => void;
}

function withTempDictEnv(run: (ctx: TempDictEnv) => void): void {
  const tmp = realpathSync(mkdtempSync(join(tmpdir(), 'vscode-tow-dict-')));
  const root = join(tmp, 'workspace');
  mkdirSync(root, { recursive: true });
  const file = join(root, '.tow/tag-dictionary.json');
  try {
    const writeBytes = (path: string, bytes: Uint8Array): void => {
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, bytes);
    };
    const writeText = (path: string, text: string): void => {
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, text, 'utf8');
    };
    const touch = (relativePath: string): void => {
      writeText(join(root, relativePath), '{\n}\n');
    };
    const readText = (relativePath: string): string => readFileSync(join(root, relativePath), 'utf8');
    const writeDict = (dict: RawDictionary, target = file): void => {
      writeText(target, serialize(dict));
    };
    const mkdir = (relativePath: string): void => {
      mkdirSync(join(root, relativePath), { recursive: true });
    };
    run({ tmp, root, file, touch, readText, writeText, writeBytes, writeDict, mkdir });
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

interface DraftPatch {
  name?: string;
  description?: string;
  aliases?: string[];
  parents?: string[];
  children?: string[];
  related?: string[];
  facet?: string | null;
}

function add(name: string, parents: string[], patch: DraftPatch = {}): Change {
  const draft: Draft = {
    ...emptyDraft(parents),
    name,
    ...(patch.description !== undefined ? { description: patch.description } : {}),
    ...(patch.aliases !== undefined ? { aliases: patch.aliases } : {}),
    ...(patch.children !== undefined ? { children: patch.children } : {}),
    ...(patch.related !== undefined ? { related: patch.related } : {}),
    ...(patch.facet !== undefined ? { facet: patch.facet } : {}),
  };
  return { kind: 'add', draft };
}

function edit(tag: string, patch: DraftPatch, base: RawDictionary): Change {
  const current = draftOf(base, tag);
  const draft: Draft = {
    ...current,
    ...(patch.name !== undefined ? { name: patch.name } : {}),
    ...(patch.description !== undefined ? { description: patch.description } : {}),
    ...(patch.aliases !== undefined ? { aliases: patch.aliases } : {}),
    ...(patch.parents !== undefined ? { parents: patch.parents } : {}),
    ...(patch.children !== undefined ? { children: patch.children } : {}),
    ...(patch.related !== undefined ? { related: patch.related } : {}),
    ...(patch.facet !== undefined ? { facet: patch.facet } : {}),
  };
  return { kind: 'edit', tag, draft };
}

function remove(tag: string): Change {
  return { kind: 'delete', tag };
}

test('dictionaryLocation offers .tow/tag-dictionary.json in a plain folder without one', () => {
  withTempDictEnv(({ root }) => {
    assert.deepEqual(dictionaryLocation(root, null), {
      file: join(root, '.tow/tag-dictionary.json'),
      exists: false,
    });
  });
});

test('dictionaryLocation finds an existing dictionary in core order', () => {
  withTempDictEnv(({ root, touch }) => {
    touch('Tag-Dictionary.json');
    assert.deepEqual(dictionaryLocation(root, null), {
      file: join(root, 'Tag-Dictionary.json'),
      exists: true,
    });

    touch('.tow/tag-dictionary.json');
    assert.deepEqual(dictionaryLocation(root, null), {
      file: join(root, '.tow/tag-dictionary.json'),
      exists: true,
    });

    touch('tow/tag-dictionary.json');
    assert.deepEqual(dictionaryLocation(root, null), {
      file: join(root, 'tow/tag-dictionary.json'),
      exists: true,
    });
  });
});

test('dictionaryLocation ignores directories and non-directory path components', () => {
  withTempDictEnv(({ root, mkdir, writeText }) => {
    mkdir('.tow/tag-dictionary.json');
    assert.deepEqual(dictionaryLocation(root, null), {
      file: join(root, '.tow/tag-dictionary.json'),
      exists: false,
    });

    const blocked = join(root, 'blocked');
    mkdirSync(blocked, { recursive: true });
    writeText(join(blocked, '.tow'), 'not a directory');
    assert.deepEqual(dictionaryLocation(blocked, null), {
      file: join(blocked, '.tow/tag-dictionary.json'),
      exists: false,
    });
  });
});

test('dictionaryLocation uses the vault tagDictionary in a vault', () => {
  withTempDictEnv(({ root, touch, mkdir }) => {
    touch('.tow/tag-dictionary.json');
    assert.deepEqual(dictionaryLocation(root, { ...TOW_CONFIG, tagDictionary: 'meta/d.json' }), {
      file: join(root, 'meta/d.json'),
      exists: false,
    });

    mkdir('meta/d.json');
    assert.deepEqual(dictionaryLocation(root, { ...TOW_CONFIG, tagDictionary: 'meta/d.json' }), {
      file: join(root, 'meta/d.json'),
      exists: false,
    });

    const nestedVault = join(root, 'with-file');
    mkdirSync(nestedVault, { recursive: true });
    writeFileSync(join(nestedVault, 'd.json'), '{\n}\n', 'utf8');
    assert.deepEqual(dictionaryLocation(nestedVault, { ...TOW_CONFIG, tagDictionary: 'd.json' }), {
      file: join(nestedVault, 'd.json'),
      exists: true,
    });
  });
});

test('createDictionary writes an empty dictionary and never overwrites', () => {
  withTempDictEnv(({ tmp, root, readText }) => {
    const target = join(root, '.tow/tag-dictionary.json');
    createDictionary(target);
    assert.equal(readText('.tow/tag-dictionary.json'), '{\n}\n');
    assert.throws(() => {
      createDictionary(target);
    }, { code: 'EEXIST' });

    const brokenLink = join(root, 'broken.json');
    symlinkSync(join(tmp, 'does-not-exist.json'), brokenLink);
    assert.throws(() => {
      createDictionary(brokenLink);
    }, { code: 'EEXIST' });
  });
});

test('saveChanges writes the change and returns the new hash', () => {
  withTempDictEnv(({ file, writeDict }) => {
    const base: RawDictionary = { a: { description: 'A', broader: [] } };
    writeDict(base);
    const result = saveChanges(file, [add('b', ['a'])], base);
    assert.equal(result.ok, true);
    assert.equal(result.hash, readDictionary(file).hash);
    assert.deepEqual((readDictionary(file).raw as RawDictionary).b?.broader, ['a']);
  });
});

test('saveChanges applies several changes in order', () => {
  withTempDictEnv(({ file, writeDict }) => {
    writeDict({});
    const result = saveChanges(file, [add('p', []), add('c', ['p'])], {});
    assert.equal(result.ok, true);
    const saved = readDictionary(file).raw as RawDictionary;
    assert.deepEqual(saved.p?.broader, []);
    assert.deepEqual(saved.c?.broader, ['p']);
  });
});

test('saveChanges merges non-conflicting external edits', () => {
  withTempDictEnv(({ file, writeDict }) => {
    const base: RawDictionary = { a: { description: 'A', broader: [] } };
    writeDict({
      a: { description: 'A', broader: [] },
      other: { description: 'Added elsewhere', broader: [] },
    });
    const result = saveChanges(file, [add('b', ['a'])], base);
    assert.equal(result.ok, true);
    const saved = readDictionary(file).raw as RawDictionary;
    assert.equal(saved.other?.description, 'Added elsewhere');
    assert.deepEqual(saved.b?.broader, ['a']);
  });
});

test('saveChanges refuses a conflicting change and leaves the file unchanged', () => {
  withTempDictEnv(({ file, writeDict }) => {
    const base: RawDictionary = { a: { description: 'A', broader: [] } };
    writeDict({ a: { description: 'changed elsewhere', broader: [] } });
    const before = readFileSync(file);
    assert.deepEqual(saveChanges(file, [edit('a', { description: 'mine' }, base)], base), {
      ok: false,
      reason: 'conflict',
      tags: ['a'],
    });
    assert.deepEqual(readFileSync(file), before);

    writeDict({
      a: { description: 'A', broader: [] },
      child: { description: 'Child', broader: ['a'] },
    });
    const beforeDelete = readFileSync(file);
    assert.deepEqual(saveChanges(file, [remove('a')], base), {
      ok: false,
      reason: 'conflict',
      tags: ['child'],
    });
    assert.deepEqual(readFileSync(file), beforeDelete);
  });
});

test('saveChanges rolls back earlier in-memory changes when a later change conflicts', () => {
  withTempDictEnv(({ file, writeDict }) => {
    const base: RawDictionary = { a: { description: 'A', broader: [] } };
    writeDict({ a: { description: 'changed elsewhere', broader: [] } });
    const before = readFileSync(file);
    const result = saveChanges(file, [add('fresh', []), edit('a', { description: 'mine' }, base)], base);
    assert.deepEqual(result, { ok: false, reason: 'conflict', tags: ['a'] });
    assert.deepEqual(readFileSync(file), before);
  });
});

test('saveChanges refuses a result that is not a valid dictionary', () => {
  withTempDictEnv(({ file, writeDict }) => {
    const base: RawDictionary = {
      a: { description: 'A', broader: [] },
      b: { description: 'B', broader: ['a'] },
    };
    writeDict(base);
    const before = readFileSync(file);
    const result = saveChanges(file, [edit('a', { parents: ['b'] }, base)], base);
    assert.equal(result.ok, false);
    assert.equal(result.reason, 'invalid');
    assert.ok(result.message.length > 0);
    assert.deepEqual(readFileSync(file), before);

    const selfRef = saveChanges(file, [edit('a', { parents: ['a'] }, base)], base);
    assert.equal(selfRef.ok, false);
    assert.equal(selfRef.reason, 'invalid');
    assert.deepEqual(readFileSync(file), before);
  });
});

test('saveChanges repairs a well-formed file whose existing error is fixed by the changes', () => {
  withTempDictEnv(({ file, writeDict }) => {
    const broken: RawDictionary = {
      a: { description: 'A', broader: ['missing'] },
    };
    writeDict(broken);
    const result = saveChanges(file, [edit('a', { parents: [] }, broken)], broken);
    assert.equal(result.ok, true);
    assert.deepEqual((readDictionary(file).raw as RawDictionary).a?.broader, []);
  });
});

test('saveChanges refuses a file that is not JSON, not well-formed, unreadable, or invalid UTF-8', () => {
  withTempDictEnv(({ file, writeText, writeBytes, mkdir }) => {
    writeText(file, '{');
    const badJson = saveChanges(file, [add('x', [])], {});
    assert.equal(badJson.ok, false);
    assert.equal(badJson.reason, 'invalid');
    assert.equal(readFileSync(file, 'utf8'), '{');

    writeText(file, '[]');
    const notObject = saveChanges(file, [add('x', [])], {});
    assert.equal(notObject.ok, false);
    assert.equal(notObject.reason, 'invalid');
    assert.equal(readFileSync(file, 'utf8'), '[]');

    writeText(file, '{"a": {"description": "A", "broader": "not-an-array"}}\n');
    const badShape = saveChanges(file, [add('x', [])], {});
    assert.equal(badShape.ok, false);
    assert.equal(badShape.reason, 'invalid');

    const badUtf8 = Buffer.from([0x7b, 0x22, 0x61, 0x22, 0x3a, 0xff, 0x7d]);
    writeBytes(file, badUtf8);
    const utf8Result = saveChanges(file, [add('x', [])], {});
    assert.equal(utf8Result.ok, false);
    assert.equal(utf8Result.reason, 'invalid');
    assert.deepEqual(readFileSync(file), badUtf8);

    mkdir('.tow/dir-not-file.json');
    const dirResult = saveChanges(join(dirname(file), 'dir-not-file.json'), [add('x', [])], {});
    assert.equal(dirResult.ok, false);
    assert.equal(dirResult.reason, 'invalid');
  });
});

test('saveChanges answers a failed write instead of throwing', () => {
  withTempDictEnv(({ root, writeDict }) => {
    const base: RawDictionary = { a: { description: 'A', broader: [] } };
    // The temporary file beside the dictionary gets a longer name than the file system allows, so only the write fails.
    const file = join(root, `${'a'.repeat(230)}.json`);
    writeDict(base, file);
    const before = readFileSync(file, 'utf8');
    const result = saveChanges(file, [add('b', ['a'])], base);
    assert.equal(result.ok, false);
    assert.equal(result.reason, 'invalid');
    assert.match(result.message, /ENAMETOOLONG/);
    assert.equal(readFileSync(file, 'utf8'), before);
  });
});

test('saveChanges keeps CRLF line endings', () => {
  withTempDictEnv(({ file, writeText }) => {
    const base: RawDictionary = { a: { description: 'A', broader: [] } };
    writeText(file, serialize(base).replace(/\n/g, '\r\n'));
    const result = saveChanges(file, [add('b', ['a'])], base);
    assert.equal(result.ok, true);
    const text = readFileSync(file, 'utf8');
    assert.match(text, /\r\n/);
    assert.doesNotMatch(text.replace(/\r\n/g, ''), /\n/);
    assert.equal(result.hash, readDictionary(file).hash);
  });
});

test('saveChanges preserves LF line endings', () => {
  withTempDictEnv(({ file, writeDict }) => {
    const base: RawDictionary = { a: { description: 'A', broader: [] } };
    writeDict(base);
    const result = saveChanges(file, [add('b', ['a'])], base);
    assert.equal(result.ok, true);
    const text = readFileSync(file, 'utf8');
    assert.doesNotMatch(text, /\r\n/);
    assert.match(text, /\n/);
  });
});

test('saveChanges reports a missing file', () => {
  withTempDictEnv(({ root }) => {
    assert.deepEqual(saveChanges(join(root, 'none.json'), [add('x', [])], {}), {
      ok: false,
      reason: 'missing',
    });
  });
});
