import assert from 'node:assert/strict';
import test from 'node:test';
import { Ontology } from 'tag-ontology';
import { DEFAULT_VIEW_SETTINGS, PALETTE } from 'tag-ontology/view';
import { DEFAULT_GRAPH_STATE } from '../src/host/state.ts';
import type { Snapshot } from '../src/messages.ts';
import {
  buildGraph2D,
  computeCenterTransform,
  computeFitTransform,
  computeHighlight,
  labelOpacity2D,
  linkStyle2D,
  mixHex,
  nodeColor2D,
} from '../src/webview/graph-model.ts';

const raw = {
  ai: { description: '', broader: [] },
  rag: { description: '', broader: ['ai'], related: ['search'] },
  search: { description: '', broader: [] },
};
const docs = [
  { path: 'README.md', tags: ['rag'], links: ['notes/a.md'] },
  { path: 'notes/a.md', tags: ['search'], links: [] },
  { path: 'notes/orphan.md', tags: [], links: [] },
];
const snapshot: Snapshot = {
  source: 'project',
  root: '/p',
  vault: null,
  configured: true,
  dictionary: { file: '/p/.tow/tag-dictionary.json', exists: true },
  raw,
  hash: 'sha256:0',
  documents: docs,
  issues: [],
  errors: [],
};
const model = new Ontology(raw, docs);
const theme = {
  background: '#1e1e1e',
  note: '#b8b8b8',
  tag: '#55c26a',
  line: '#5a5a5a',
  text: '#dadada',
  accent: '#8b6cef',
};

test('buildGraph2D collapses hidden children to nearest visible parent and filters orphans', () => {
  const res = buildGraph2D({
    model,
    snapshot,
    settings: DEFAULT_VIEW_SETTINGS,
    state: { ...DEFAULT_GRAPH_STATE, filters: { search: '', orphans: false } },
  });
  assert.ok(res.nodes.some(n => n.id === '#ai'));
  assert.ok(!res.nodes.some(n => n.id === '#rag'));
  assert.ok(!res.nodes.some(n => n.id === 'notes/orphan.md'));
  assert.ok(res.links.some(l => l.source === 'README.md' && l.target === '#ai'));
});

test('buildGraph2D applies search filter query before layering', () => {
  const res = buildGraph2D({
    model,
    snapshot,
    settings: DEFAULT_VIEW_SETTINGS,
    state: { ...DEFAULT_GRAPH_STATE, expanded: ['ai'], filters: { search: 'path:notes/', orphans: true } },
  });
  assert.ok(res.nodes.some(n => n.id === 'notes/a.md'));
  assert.ok(!res.nodes.some(n => n.id === 'README.md'));
});

test('buildGraph2D hides notes, pins treeHome in tree layouts, and clears pins back in force', () => {
  const tree = buildGraph2D({
    model,
    snapshot,
    settings: DEFAULT_VIEW_SETTINGS,
    state: { ...DEFAULT_GRAPH_STATE, layout: 'tree-horizontal', expanded: ['ai'], showNotes: true },
  });
  assert.ok(tree.nodes.every(n => n.type === 'tag'));
  assert.ok(tree.treeHome.has('#ai') && tree.treeHome.has('#rag'));
  const ai = tree.treeHome.get('#ai')!;
  const rag = tree.treeHome.get('#rag')!;
  assert.ok(rag.x > ai.x);
  assert.equal(tree.nodes.find(n => n.id === '#ai')!.fx, ai.x);

  const prev = new Map(tree.nodes.map(n => [n.id, n]));
  const force = buildGraph2D({
    model,
    snapshot,
    settings: DEFAULT_VIEW_SETTINGS,
    state: { ...DEFAULT_GRAPH_STATE, layout: 'force', expanded: ['ai'], showNotes: true },
    previous: prev,
  });
  assert.ok(force.nodes.some(n => n.type === ''));
  assert.equal(force.nodes.find(n => n.id === '#ai')!.fx, undefined);
  assert.equal(force.nodes.find(n => n.id === '#ai')!.fy, undefined);
});

test('computeHighlight prioritizes hover over focus and honors focus flags', () => {
  const focusSettings = { ...DEFAULT_VIEW_SETTINGS, focus: true, focusDescendants: false, focusNotes: true };
  const built = buildGraph2D({
    model,
    snapshot,
    settings: focusSettings,
    state: { ...DEFAULT_GRAPH_STATE, expanded: ['ai'] },
  });
  const focused = computeHighlight({
    selectedTag: 'rag',
    links: built.links,
    data: built.data,
    resolved: built.resolved,
    model,
    settings: focusSettings,
  });
  assert.equal(focused.center, '#rag');
  assert.equal(focused.hovered, false);
  assert.ok(focused.lit?.has('#ai'));
  assert.ok(focused.lit?.has('#search'));
  assert.ok(focused.lit?.has('README.md'));

  const hovered = computeHighlight({
    hoverId: '#ai',
    selectedTag: 'rag',
    links: built.links,
    data: built.data,
    resolved: built.resolved,
    model,
    settings: focusSettings,
  });
  assert.equal(hovered.center, '#ai');
  assert.equal(hovered.hovered, true);
  assert.ok(!hovered.lit?.has('#search'));
});

test('nodeColor2D, linkStyle2D, labelOpacity2D and mixHex apply depth colors, edge styles, and fades', () => {
  const depthSettings = { ...DEFAULT_VIEW_SETTINGS, customColors: true, hierarchyColors: true };
  const built = buildGraph2D({
    model,
    snapshot,
    settings: depthSettings,
    state: { ...DEFAULT_GRAPH_STATE, expanded: ['ai'] },
  });
  const hovered = computeHighlight({
    hoverId: '#ai',
    selectedTag: null,
    links: built.links,
    data: built.data,
    resolved: built.resolved,
    model,
    settings: depthSettings,
  });

  const aiColor = nodeColor2D(built.nodes.find(n => n.id === '#ai')!, hovered, model, depthSettings, theme);
  assert.equal(aiColor.fill, theme.accent);
  assert.equal(aiColor.alpha, 1);

  const ragColor = nodeColor2D(built.nodes.find(n => n.id === '#rag')!, hovered, model, depthSettings, theme);
  assert.equal(ragColor.fill, PALETTE[1]);
  assert.equal(ragColor.alpha, 1);

  const searchColor = nodeColor2D(built.nodes.find(n => n.id === '#search')!, hovered, model, depthSettings, theme);
  assert.equal(searchColor.alpha, 0.2);

  const broader = linkStyle2D({ source: '#ai', target: '#rag', kind: 'broader' }, hovered, false, 1, theme);
  assert.equal(broader.arrow, true);
  assert.equal(broader.dashed, false);
  assert.equal(broader.color, theme.accent);

  const related = linkStyle2D({ source: '#rag', target: '#search', kind: 'related' }, hovered, true, 1, theme);
  assert.equal(related.arrow, false);
  assert.equal(related.dashed, true);

  const noteWithArrows = linkStyle2D({ source: 'README.md', target: '#rag', kind: 'note' }, { hovered: false }, true, 1, theme);
  assert.equal(noteWithArrows.arrow, true);
  const noteWithoutArrows = linkStyle2D({ source: 'README.md', target: '#rag', kind: 'note' }, { hovered: false }, false, 1, theme);
  assert.equal(noteWithoutArrows.arrow, false);

  assert.equal(labelOpacity2D(0.05, 0, true, false), 1);
  assert.equal(labelOpacity2D(2, 0, false, true), 0.15);
  assert.equal(labelOpacity2D(0.65, 0, false, false), 1);
  assert.ok(labelOpacity2D(0.45, 0, false, false) > 0 && labelOpacity2D(0.45, 0, false, false) < 1);
  assert.ok(labelOpacity2D(0.1, 0, false, false) < labelOpacity2D(2, 0, false, false));
  assert.equal(mixHex('#000000', '#ffffff', 0.5), '#808080');

  const faded = linkStyle2D({ source: '#rag', target: '#search', kind: 'broader' }, hovered, true, 1, theme);
  assert.ok(faded.alpha >= 0.8);
  assert.notEqual(faded.color, theme.line);
});

test('computeFitTransform frames single/small/large graphs inside asymmetric safe area', () => {
  const insets = { top: 52, right: 88, bottom: 112, left: 92 };
  const viewport = { width: 1280, height: 800 };

  assert.equal(computeFitTransform([], viewport, insets), undefined);
  assert.equal(computeFitTransform([{ radius: 5 }], viewport, insets), undefined);
  assert.equal(computeFitTransform([{ x: 0, y: 0, radius: 5 }], { width: 0, height: 800 }, insets), undefined);

  const single = computeFitTransform([{ x: 100, y: 200, radius: 5 }], viewport, insets)!;
  assert.equal(single.zoom, 1.4);
  const safeCenterX = 92 + (1280 - 92 - 88) / 2;
  const safeCenterY = 52 + (800 - 52 - 112) / 2;
  const screenX = 1280 / 2 + (100 - single.x) * single.zoom;
  const screenY = 800 / 2 + (200 - single.y) * single.zoom;
  assert.ok(Math.abs(screenX - safeCenterX) < 1e-6);
  assert.ok(Math.abs(screenY - safeCenterY) < 1e-6);

  const tiny = computeFitTransform([{ x: 0, y: 0, radius: 5 }], { width: 120, height: 100 }, insets)!;
  assert.ok(Number.isFinite(tiny.zoom) && tiny.zoom > 0);

  const largeNodes = [
    { x: -900, y: -600, radius: 8 },
    { x: 900, y: 600, radius: 8 },
  ];
  const large = computeFitTransform(largeNodes, viewport, insets)!;
  assert.ok(large.zoom < 1.4 && large.zoom >= 0.08);
  for (const node of largeNodes) {
    const sx = viewport.width / 2 + (node.x - large.x) * large.zoom;
    const sy = viewport.height / 2 + (node.y - large.y) * large.zoom;
    assert.ok(sx >= insets.left && sx <= viewport.width - insets.right);
    assert.ok(sy >= insets.top && sy <= viewport.height - insets.bottom);
  }
});

test('computeCenterTransform zooms in safely and never zooms out', () => {
  const insets = { top: 52, right: 88, bottom: 112, left: 92 };
  const viewport = { width: 1280, height: 800 };

  assert.equal(computeCenterTransform({ radius: 5 }, 1, viewport, insets), undefined);

  const leaf = computeCenterTransform({ x: 40, y: -20, radius: 4.5 }, 0.8, viewport, insets)!;
  const hub = computeCenterTransform({ x: 40, y: -20, radius: 9 }, 0.8, viewport, insets)!;
  assert.ok(leaf.zoom <= 1.5 && leaf.zoom >= 1.15);
  assert.ok(hub.zoom <= 1.5 && hub.zoom >= 1.15);
  assert.ok(leaf.zoom > hub.zoom);

  const keepZoom = computeCenterTransform({ x: 40, y: -20, radius: 4.5 }, 2.2, viewport, insets)!;
  assert.equal(keepZoom.zoom, 2.2);

  const safeCenterY = 52 + (800 - 52 - 112) / 2;
  const screenY = viewport.height / 2 + (-20 - leaf.y) * leaf.zoom;
  assert.ok(Math.abs(screenY - safeCenterY) < 1e-6);
});
