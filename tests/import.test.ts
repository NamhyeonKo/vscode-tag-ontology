import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { serialize, type RawDictionary, type RawEntry } from 'tag-ontology';
import { readDictionary } from 'tag-ontology/vault';
import { missingBroader, importChanges, saveChanges } from '../src/host/dictionary.ts';

const vault: RawDictionary = {
  ai: { description: 'AI', broader: [] },
  ml: { description: 'ML', broader: ['ai'], aliases: ['machine-learning'], facet: 'field' },
  rag: { description: 'RAG', broader: ['ml'], related: ['search'] },
  search: { description: 'Search', broader: [] },
};

function withTempDictFile(run: (ctx: { file: string; writeDict: (dict: RawDictionary) => void }) => void): void {
  const tmp = realpathSync(mkdtempSync(join(tmpdir(), 'vscode-tow-import-')));
  const file = join(tmp, '.tow/tag-dictionary.json');
  try {
    const writeDict = (dict: RawDictionary): void => {
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, serialize(dict), 'utf8');
    };
    run({ file, writeDict });
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

test('missingBroader lists the absent ancestors, parents first', () => {
  assert.deepEqual(missingBroader({}, vault, 'rag'), ['ai', 'ml']);
});

test('missingBroader deduplicates shared ancestors in a diamond and guards cycles or malformed entries', () => {
  const diamond: RawDictionary = {
    root: { description: 'Root', broader: [] },
    left: { description: 'Left', broader: ['root'] },
    right: { description: 'Right', broader: ['root'] },
    leaf: { description: 'Leaf', broader: ['left', 'right'] },
  };
  assert.deepEqual(missingBroader({}, diamond, 'leaf'), ['root', 'left', 'right']);

  const cyclic: RawDictionary = {
    a: { description: 'A', broader: ['b'] },
    b: { description: 'B', broader: ['a'] },
    c: { description: 'C', broader: ['b'] },
  };
  assert.deepEqual(missingBroader({}, cyclic, 'c'), ['a', 'b']);
  assert.deepEqual(missingBroader({}, cyclic, 'a'), ['b']);

  const malformed = {
    badNull: null,
    badShape: { description: 'Bad', broader: 'not-an-array' },
    missingDesc: { broader: ['ai'] },
    child: { description: 'Child', broader: ['badNull', 'badShape', 'missingDesc', 'missingTag', 42] },
  } as unknown as RawDictionary;
  assert.deepEqual(missingBroader({}, malformed, 'child'), ['badShape']);
  assert.deepEqual(missingBroader({}, malformed, 'nope'), []);
  assert.deepEqual(missingBroader({}, malformed, 'toString'), []);
});

test('importChanges adds the concept with its broader chain', () => {
  const result = importChanges({}, vault, 'rag', true);
  assert.equal(result.ok, true);
  assert.deepEqual(
    result.changes.map(c => (c.kind === 'add' ? c.draft.name : null)),
    ['ai', 'ml', 'rag'],
  );
  assert.deepEqual(result.changes, [
    {
      kind: 'add',
      draft: { name: 'ai', description: 'AI', aliases: [], parents: [], children: [], related: [] },
    },
    {
      kind: 'add',
      draft: {
        name: 'ml',
        description: 'ML',
        aliases: ['machine-learning'],
        parents: ['ai'],
        children: [],
        related: [],
        facet: 'field',
      },
    },
    {
      kind: 'add',
      draft: { name: 'rag', description: 'RAG', aliases: [], parents: ['ml'], children: [], related: [] },
    },
  ]);
});

test('importChanges without the chain adds a root', () => {
  const result = importChanges({}, vault, 'rag', false);
  assert.equal(result.ok, true);
  assert.deepEqual(result.changes, [
    {
      kind: 'add',
      draft: { name: 'rag', description: 'RAG', aliases: [], parents: [], children: [], related: [] },
    },
  ]);
});

test('importChanges keeps related links to tags the project has, using project casing', () => {
  const withLower = importChanges({ search: { description: 'Search', broader: [] } }, vault, 'rag', false);
  assert.equal(withLower.ok, true);
  assert.equal(withLower.changes[0]?.kind, 'add');
  assert.deepEqual(withLower.changes[0].draft.related, ['search']);

  const withUpper = importChanges({ Search: { description: 'Search', broader: [] } }, vault, 'rag', false);
  assert.equal(withUpper.ok, true);
  assert.equal(withUpper.changes[0]?.kind, 'add');
  assert.deepEqual(withUpper.changes[0].draft.related, ['Search']);
});

test('importChanges links to a case variant already in the project', () => {
  const project: RawDictionary = { ML: { description: 'ml', broader: [] } };
  assert.deepEqual(missingBroader(project, vault, 'rag'), []);
  const result = importChanges(project, vault, 'rag', true);
  assert.equal(result.ok, true);
  assert.equal(result.changes.length, 1);
  assert.equal(result.changes[0]?.kind, 'add');
  assert.equal(result.changes[0].draft.name, 'rag');
  assert.deepEqual(result.changes[0].draft.parents, ['ML']);

  const grandparentProject: RawDictionary = { AI: { description: 'ai', broader: [] } };
  assert.deepEqual(missingBroader(grandparentProject, vault, 'rag'), ['ml']);
  const partialChain = importChanges(grandparentProject, vault, 'rag', true);
  assert.equal(partialChain.ok, true);
  assert.deepEqual(
    partialChain.changes.map(c => (c.kind === 'add' ? [c.draft.name, c.draft.parents] : null)),
    [
      ['ml', ['AI']],
      ['rag', ['ml']],
    ],
  );
});

test('importChanges orders multi-add related links so apply writes both sides without failing', () => {
  const mutualVault: RawDictionary = {
    root: { description: 'Root', broader: [] },
    p1: { description: 'P1', broader: ['root'], related: ['p2'] },
    p2: { description: 'P2', broader: ['root'], related: ['p1'] },
    leaf: { description: 'Leaf', broader: ['p1', 'p2'] },
  };
  const result = importChanges({}, mutualVault, 'leaf', true);
  assert.equal(result.ok, true);
  assert.deepEqual(
    result.changes.map(c => (c.kind === 'add' ? [c.draft.name, c.draft.related] : null)),
    [
      ['root', []],
      ['p1', []],
      ['p2', ['p1']],
      ['leaf', []],
    ],
  );

  withTempDictFile(({ file, writeDict }) => {
    writeDict({});
    const saved = saveChanges(file, result.changes, {});
    assert.equal(saved.ok, true);
    const dict = readDictionary(file).raw as RawDictionary;
    assert.deepEqual(dict.p1?.related, ['p2']);
    assert.deepEqual(dict.p2?.related, ['p1']);
  });

  const oneWayVault: RawDictionary = {
    root: { description: 'Root', broader: [] },
    p1: { description: 'P1', broader: ['root'], related: ['p2'] },
    p2: { description: 'P2', broader: ['root'] },
    leaf: { description: 'Leaf', broader: ['p1', 'p2'] },
  };
  const oneWayResult = importChanges({}, oneWayVault, 'leaf', true);
  assert.equal(oneWayResult.ok, true);
  withTempDictFile(({ file, writeDict }) => {
    writeDict({});
    const saved = saveChanges(file, oneWayResult.changes, {});
    assert.equal(saved.ok, true);
    const dict = readDictionary(file).raw as RawDictionary;
    assert.deepEqual(dict.p1?.related, ['p2']);
    assert.deepEqual(dict.p2?.related, ['p1']);
  });
});

test('importChanges refuses a name or alias already in the project', () => {
  const keyClash = importChanges({ RAG: { description: 'x', broader: [] } }, vault, 'rag', false);
  assert.equal(keyClash.ok, false);
  assert.match(keyClash.message, /\brag\b/i);
  assert.match(keyClash.message, /\bRAG\b/);

  const projectAliasClash = importChanges(
    { x: { description: 'x', aliases: ['rag'], broader: [] } },
    vault,
    'rag',
    false,
  );
  assert.equal(projectAliasClash.ok, false);
  assert.match(projectAliasClash.message, /\brag\b/);
  assert.match(projectAliasClash.message, /\bx\b/);

  const vaultAliasClash = importChanges(
    { 'Machine-Learning': { description: 'x', broader: [] } },
    vault,
    'ml',
    false,
  );
  assert.equal(vaultAliasClash.ok, false);
  assert.match(vaultAliasClash.message, /\bml\b/);
  assert.match(vaultAliasClash.message, /Machine-Learning/);

  const aliasToAliasClash = importChanges(
    { other: { description: 'x', aliases: ['MACHINE-LEARNING'], broader: [] } },
    vault,
    'ml',
    false,
  );
  assert.equal(aliasToAliasClash.ok, false);
  assert.match(aliasToAliasClash.message, /\bml\b/);
  assert.match(aliasToAliasClash.message, /\bother\b/);

  const ancestorAliasClash = importChanges(
    { 'Machine-Learning': { description: 'x', broader: [] } },
    vault,
    'rag',
    true,
  );
  assert.equal(ancestorAliasClash.ok, false);
  assert.match(ancestorAliasClash.message, /^#rag:/);
  assert.match(ancestorAliasClash.message, /\bml\b/);
  assert.match(ancestorAliasClash.message, /Machine-Learning/);
});

test('importChanges refuses collisions inside the imported batch and invalid tag names', () => {
  const batchAliasClash: RawDictionary = {
    ai: { description: 'AI', aliases: ['shared'], broader: [] },
    ml: { description: 'ML', aliases: ['Shared'], broader: ['ai'] },
  };
  const batchResult = importChanges({}, batchAliasClash, 'ml', true);
  assert.equal(batchResult.ok, false);
  assert.match(batchResult.message, /\bml\b/);
  assert.match(batchResult.message, /\bai\b/);

  const batchKeyClash: RawDictionary = {
    ai: { description: 'AI', broader: [] },
    AI: { description: 'AI2', broader: ['ai'] },
  };
  const keyBatchResult = importChanges({}, batchKeyClash, 'AI', true);
  assert.equal(keyBatchResult.ok, false);
  assert.match(keyBatchResult.message, /\bAI\b/);

  const spaceNameVault: RawDictionary = {
    'bad tag': { description: 'Bad', broader: [] },
    good: { description: 'Good', aliases: ['Space Alias OK'], broader: [] },
  };
  const badName = importChanges({}, spaceNameVault, 'bad tag', false);
  assert.equal(badName.ok, false);
  assert.match(badName.message, /bad tag/);

  const spaceAliasOk = importChanges({}, spaceNameVault, 'good', false);
  assert.equal(spaceAliasOk.ok, true);
});

test('importChanges refuses a tag the vault does not have', () => {
  const missing = importChanges({}, vault, 'nope', false);
  assert.equal(missing.ok, false);
  assert.match(missing.message, /\bnope\b/);

  const malformed = { broken: { broader: [] } as unknown as RawEntry } as RawDictionary;
  const badEntry = importChanges({}, malformed, 'broken', false);
  assert.equal(badEntry.ok, false);
  assert.match(badEntry.message, /\bbroken\b/);
});

test('imported changes save through the normal pipeline', () => {
  withTempDictFile(({ file, writeDict }) => {
    writeDict({});
    const result = importChanges({}, vault, 'rag', true);
    assert.equal(result.ok, true);
    const saved = saveChanges(file, result.changes, {});
    assert.equal(saved.ok, true);
    const dict = readDictionary(file).raw as RawDictionary;
    assert.deepEqual(Object.keys(dict).sort(), ['ai', 'ml', 'rag']);
    assert.deepEqual(dict.ml, {
      aliases: ['machine-learning'],
      description: 'ML',
      broader: ['ai'],
      facet: 'field',
    });
    assert.deepEqual(dict.rag, {
      description: 'RAG',
      broader: ['ml'],
    });
  });
});
