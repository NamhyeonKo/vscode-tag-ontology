import assert from 'node:assert/strict';
import test from 'node:test';
import { Ontology } from 'tag-ontology';
import {
  DEFAULT_VIEW_SETTINGS,
  buildGraph3D,
  computeFlyDestination,
  computeHighlight3D,
  computeLabelOpacity3D,
  computeLabelScale3D,
  linkColor3D,
  nodeColor3D,
  radiusOf3D,
  sameShape3D,
  vaultData,
  type GraphNode3D,
  type GraphThemeColors,
} from 'tag-ontology/view';
import { DEFAULT_GRAPH_STATE, type GraphState } from '../src/host/state.ts';
import type { Snapshot } from '../src/messages.ts';

const model = new Ontology(
  {
    ai: { description: '', broader: [] },
    rag: { description: '', broader: ['ai'], related: ['prompting'] },
    retrieval: { description: '', broader: ['rag'] },
    prompting: { description: '', broader: ['ai'], related: ['rag'] },
    orphan: { description: '', broader: [] },
  },
  [],
);

const snapshot: Snapshot = {
  source: 'project',
  root: '/project',
  dictionary: { file: '/project/.tow/tag-dictionary.json', exists: true },
  raw: {},
  hash: 'h1',
  documents: [
    { path: 'notes/rag.md', tags: ['rag'], links: [] },
    { path: 'notes/retrieval.md', tags: ['retrieval'], links: [] },
    { path: 'notes/prompting.md', tags: ['prompting'], links: [] },
    { path: 'notes/orphan-note.md', tags: [], links: [] },
  ],
  issues: [],
  errors: [],
  configured: true,
  vault: null,
};

const theme: GraphThemeColors = {
  background: '#1e1e1e',
  note: '#b8b8b8',
  tag: '#55c26a',
  line: '#5a5a5a',
  text: '#dadada',
  accent: '#007fd4',
};

const stateWith = (patch: Partial<GraphState>): GraphState => ({
  ...DEFAULT_GRAPH_STATE,
  layout: '3d',
  ...patch,
});

test('radiusOf3D scales with sqrt(degree) and nodeSize', () => {
  assert.equal(radiusOf3D(0, 1), 1.4);
  assert.equal(radiusOf3D(4, 2), (1.4 + 2 * 0.3) * 2);
});

test('buildGraph3D preserves existing positions, anchors newly expanded nodes near neighbors, and filters orphans', () => {
  const aiPrev: GraphNode3D = { id: '#ai', type: 'tag', tag: 'ai', name: '#ai', degree: 1, radius: 1, x: 10, y: 20, z: 30 };
  const ragPrev: GraphNode3D = { id: '#rag', type: 'tag', tag: 'rag', name: '#rag', degree: 2, radius: 1, x: 40, y: 50, z: 60 };
  const previous = new Map<string, GraphNode3D>([
    ['#ai', aiPrev],
    ['#rag', ragPrev],
  ]);

  const built = buildGraph3D({
    model,
    base: vaultData(snapshot.documents),
    settings: DEFAULT_VIEW_SETTINGS,
    state: stateWith({ expanded: ['ai', 'rag'], filters: { search: '', orphans: false } }),
    previous,
    random: () => 0.75,
  });

  const ids = built.nodes.map(n => n.id);
  assert.ok(ids.includes('#retrieval'));
  assert.ok(!ids.includes('notes/orphan-note.md'));

  const keptRag = built.nodes.find(n => n.id === '#rag');
  assert.equal(keptRag, ragPrev);

  const retrieval = built.nodes.find(n => n.id === '#retrieval')!;
  // Anchor is #rag at (40, 50, 60) with random=0.75 -> +1.5 offset on each axis.
  assert.equal(retrieval.x, 41.5);
  assert.equal(retrieval.y, 51.5);
  assert.equal(retrieval.z, 61.5);
  assert.ok(built.visibleNoteCount >= 1);
  assert.ok(built.statusText.length > 0);
  assert.equal(built.resized, true);

  const nextMap = new Map(built.nodes.map(n => [n.id, n]));
  assert.equal(sameShape3D(nextMap, built.links, nextMap, built.links), true);
  assert.equal(sameShape3D(previous, built.links, nextMap, built.links), false);
});

test('computeHighlight3D prioritizes hover over Focus and nodeColor3D/linkColor3D reflect depth & fade tones', () => {
  const built = buildGraph3D({
    model,
    base: vaultData(snapshot.documents),
    settings: DEFAULT_VIEW_SETTINGS,
    state: stateWith({ expanded: ['ai', 'rag'], showRelated: true }),
  });

  const focusSettings = { ...DEFAULT_VIEW_SETTINGS, focusMode: 'branch+notes' as const, customColors: true, hierarchyColors: true };
  const byHover = computeHighlight3D({
    hoverId: '#rag',
    selectedTag: 'prompting',
    links: built.links,
    base: built.base,
    data: built.data,
    resolved: built.resolved,
    model,
    settings: focusSettings,
  });
  assert.equal(byHover.hovered, true);
  assert.equal(byHover.center, '#rag');
  assert.ok(byHover.lit?.has('#retrieval'));

  const byFocus = computeHighlight3D({
    selectedTag: 'rag',
    links: built.links,
    base: built.base,
    data: built.data,
    resolved: built.resolved,
    model,
    settings: focusSettings,
  });
  assert.equal(byFocus.hovered, false);
  assert.equal(byFocus.center, '#rag');

  const collapsedBuilt = buildGraph3D({
    model,
    base: vaultData(snapshot.documents),
    settings: DEFAULT_VIEW_SETTINGS,
    state: stateWith({ expanded: [] }),
  });
  const hiddenFocus = computeHighlight3D({
    selectedTag: 'retrieval',
    links: built.links,
    base: collapsedBuilt.base,
    data: collapsedBuilt.data,
    resolved: collapsedBuilt.resolved,
    model,
    settings: focusSettings,
  });
  assert.equal(hiddenFocus.lit, undefined);

  const ragNode = built.nodes.find(n => n.id === '#rag')!;
  const aiNode = built.nodes.find(n => n.id === '#ai')!;
  const noteNode = built.nodes.find(n => n.id === 'notes/rag.md')!;
  assert.equal(nodeColor3D(ragNode, byFocus, model, focusSettings, theme), theme.accent);
  assert.equal(nodeColor3D(aiNode, byFocus, model, focusSettings, theme), focusSettings.hierarchyPalette[0]);
  assert.equal(nodeColor3D(noteNode, byFocus, model, focusSettings, theme), theme.note);

  const relatedLink = built.links.find(l => l.kind === 'related')!;
  assert.equal(linkColor3D(relatedLink, byFocus, theme, false), theme.accent);
  assert.notEqual(linkColor3D(relatedLink, byFocus, theme, true), theme.accent);
  assert.equal(linkColor3D({ source: '#other', target: '#orphan', kind: 'broader' }, byFocus, theme, false), '#303030');
});

test('computeLabelOpacity3D and computeFlyDestination compute camera-based opacity and orbital target', () => {
  assert.equal(computeLabelOpacity3D({ distance: 200, fadeThreshold: 0, lit: true, hasHighlight: false }), 1);
  assert.equal(computeLabelOpacity3D({ distance: 700, fadeThreshold: 0, lit: true, hasHighlight: false }), 0);
  assert.equal(computeLabelOpacity3D({ distance: 700, fadeThreshold: 0, lit: true, hasHighlight: true }), 1);
  assert.equal(computeLabelOpacity3D({ distance: 200, fadeThreshold: 0, lit: false, hasHighlight: true }), 0.15);

  const dest = computeFlyDestination({ x: 10, y: 20, z: 120 }, { x: 10, y: 20, z: 20 }, 90);
  assert.deepEqual(dest, { x: 10, y: 20, z: 110 });

  // Zero-distance camera falls back safely along +x.
  const same = computeFlyDestination({ x: 5, y: 5, z: 5 }, { x: 5, y: 5, z: 5 }, 90);
  assert.deepEqual(same, { x: 5, y: 5, z: 5 });
});

test('buildGraph3D supports sizing modes, noteLinkSize, focus modes, and behind-camera label skip', () => {
  const collapsed = buildGraph3D({
    model,
    base: vaultData(snapshot.documents),
    settings: { ...DEFAULT_VIEW_SETTINGS, tagSizeMode: 'cumulative', tagSizeBasis: 'tag', noteLinkSize: false },
    state: stateWith({ expanded: [] }),
  });
  // ai has descendants rag, retrieval, prompting -> weight 3
  assert.equal(collapsed.nodes.find(n => n.id === '#ai')!.weight, 3);
  const noteNode = collapsed.nodes.find(n => n.id === 'notes/rag.md')!;
  assert.equal(noteNode.weight, 0);
  assert.equal(noteNode.radius, radiusOf3D(0, DEFAULT_GRAPH_STATE.display.nodeSize));

  const prev = new Map(collapsed.nodes.map(n => [n.id, n]));
  const resized = buildGraph3D({
    model,
    base: vaultData(snapshot.documents),
    settings: { ...DEFAULT_VIEW_SETTINGS, tagSizeMode: 'visible', tagSizeBasis: 'tag+link', noteLinkSize: true },
    state: stateWith({ expanded: [] }),
    previous: prev,
  });
  assert.equal(resized.resized, true);

  // Collapsed #ai with direct+notes must not leak notes from #rag/#retrieval/#prompting
  const collapsedDirect = computeHighlight3D({
    selectedTag: 'ai',
    links: collapsed.links,
    base: collapsed.base,
    data: collapsed.data,
    resolved: collapsed.resolved,
    model,
    settings: { ...DEFAULT_VIEW_SETTINGS, focusMode: 'direct+notes' },
  });
  assert.deepEqual([...collapsedDirect.lit!].sort(), ['#ai']);

  // Unfocused note link touching center #ai must fade in 3D
  assert.equal(linkColor3D({ source: 'notes/rag.md', target: '#ai', kind: 'note' }, collapsedDirect, theme, false), '#303030');

  // Behind-camera nodes return undefined scale so SpriteText creation is skipped
  const behind = computeLabelScale3D({
    camera: { x: 0, y: 0, z: 100 },
    forward: { x: 0, y: 0, z: -1 },
    point: { x: 0, y: 0, z: 120 },
    distance: 20,
    pixels: 400,
    bounds: { min: 12, max: 24 },
  });
  assert.equal(behind, undefined);

  const onPlane = computeLabelScale3D({
    camera: { x: 0, y: 0, z: 100 },
    forward: { x: 0, y: 0, z: -1 },
    point: { x: 10, y: 0, z: 100 },
    distance: 10,
    pixels: 400,
    bounds: { min: 12, max: 24 },
  });
  assert.equal(onPlane, undefined);

  const inFront = computeLabelScale3D({
    camera: { x: 0, y: 0, z: 100 },
    forward: { x: 0, y: 0, z: -1 },
    point: { x: 0, y: 0, z: 50 },
    distance: 50,
    pixels: 400,
    bounds: { min: 12, max: 24 },
  });
  assert.ok(inFront !== undefined && inFront > 0);
});
