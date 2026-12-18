import assert from 'node:assert/strict';
import test from 'node:test';
import { Ontology } from 'tag-ontology';
import {
  DEFAULT_VIEW_SETTINGS,
  PALETTE,
  buildMindMapData,
  computeMindMapBright,
  mindmapAncestorsToExpand,
  t,
  vaultData,
  type ViewSettings,
} from 'tag-ontology/view';
import type { Snapshot } from '../src/messages.ts';

const raw = {
  ai: { description: 'AI', broader: [] },
  rag: { description: 'RAG', broader: ['ai'], related: ['eval'] },
  retrieval: { description: 'Ret', broader: ['rag'] },
  eval: { description: 'Eval', broader: ['ai'] },
  orphan: { description: 'Orphan', broader: [] },
};

const model = new Ontology(raw, [
  { path: 'README.md', tags: ['rag'] },
  { path: 'notes/a.md', tags: ['retrieval'] },
  { path: 'notes/b.md', tags: ['eval'] },
]);

const snapshot: Snapshot = {
  source: 'project',
  root: '/p',
  dictionary: { file: '/p/.tow/tag-dictionary.json', exists: true },
  raw,
  hash: 'sha256:0',
  documents: [
    { path: 'README.md', tags: ['rag'], links: [] },
    { path: 'notes/a.md', tags: ['retrieval'], links: [] },
    { path: 'notes/b.md', tags: ['eval'], links: [] },
  ],
  issues: [],
  errors: [],
  configured: true,
  vault: null,
};

const makeSettings = (over: Partial<ViewSettings> = {}): ViewSettings => ({
  ...DEFAULT_VIEW_SETTINGS,
  ...over,
});

test('buildMindMapData without a root returns start-screen roots, startFrom, and pick status', () => {
  const result = buildMindMapData({
    model,
    base: vaultData(snapshot.documents),
    settings: makeSettings(),
    expanded: [],
    showRelated: true,
    selectedTag: 'retrieval',
  });
  assert.equal(result.root, undefined);
  assert.deepEqual(result.roots, ['ai', 'orphan']);
  assert.equal(result.startFrom, 'retrieval');
  assert.deepEqual(result.nodes, []);
  assert.deepEqual(result.edges, []);
  assert.equal(result.statusText, t('graph.statusMindmapPick'));
});

test('buildMindMapData positions root and expanded descendants with mindmapPositions and toggles related edges', () => {
  const collapsed = buildMindMapData({
    model,
    base: vaultData(snapshot.documents),
    settings: makeSettings(),
    root: 'ai',
    expanded: [],
    showRelated: true,
  });
  assert.equal(collapsed.nodes.length, 1);
  assert.equal(collapsed.nodes[0]!.tag, 'ai');
  assert.equal(collapsed.nodes[0]!.expandable, true);
  assert.equal(collapsed.nodes[0]!.expanded, false);
  assert.equal(collapsed.nodes[0]!.color, undefined);

  const expanded = buildMindMapData({
    model,
    base: vaultData(snapshot.documents),
    settings: makeSettings({ customColors: true, hierarchyColors: true }),
    root: 'ai',
    expanded: ['ai', 'rag'],
    showRelated: true,
    selectedTag: 'rag',
  });
  const byTag = new Map(expanded.nodes.map(n => [n.tag!, n]));
  assert.deepEqual([...byTag.keys()].sort(), ['ai', 'eval', 'rag', 'retrieval']);
  assert.equal(byTag.get('ai')!.x, 0);
  assert.equal(byTag.get('rag')!.x, 260);
  assert.equal(byTag.get('retrieval')!.x, 520);
  assert.equal(byTag.get('ai')!.color, PALETTE[0]);
  assert.equal(byTag.get('rag')!.color, PALETTE[1]);
  assert.equal(byTag.get('retrieval')!.color, PALETTE[2]);
  assert.equal(byTag.get('retrieval')!.expandable, false);
  assert.ok(expanded.edges.some(edge => edge.related));
  assert.equal(expanded.selectedId, expanded.resolved?.idOf.get('rag'));

  const withoutRelated = buildMindMapData({
    model,
    base: vaultData(snapshot.documents),
    settings: makeSettings(),
    root: 'ai',
    expanded: ['ai', 'rag'],
    showRelated: false,
  });
  assert.ok(withoutRelated.edges.every(edge => !edge.related));
});

test('computeMindMapBright dims outside nodes when focus is enabled', () => {
  const built = buildMindMapData({
    model,
    base: vaultData(snapshot.documents),
    settings: makeSettings(),
    root: 'ai',
    expanded: ['ai', 'rag'],
    showRelated: true,
    selectedTag: 'retrieval',
  });
  const off = computeMindMapBright({
    model,
    data: built.data,
    resolved: built.resolved,
    settings: makeSettings({ focusMode: 'off' }),
    selectedTag: 'retrieval',
  });
  assert.equal(off, undefined);

  const on = computeMindMapBright({
    model,
    data: built.data,
    resolved: built.resolved,
    settings: makeSettings({ focusMode: 'branch+notes' }),
    selectedTag: 'retrieval',
  });
  assert.ok(on);
  assert.ok(on.has(built.resolved!.idOf.get('retrieval')!));
  assert.ok(on.has(built.resolved!.idOf.get('rag')!));
  assert.equal(on.has(built.resolved!.idOf.get('eval')!), false);
});

test('mindmapAncestorsToExpand opens ancestors from root to target only', () => {
  assert.deepEqual(
    mindmapAncestorsToExpand(model, [], 'ai', 'retrieval').sort(),
    ['ai', 'rag'],
  );
  assert.deepEqual(
    mindmapAncestorsToExpand(model, ['ai'], 'ai', 'orphan'),
    ['ai'],
  );
});
