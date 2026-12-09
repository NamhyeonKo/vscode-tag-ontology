import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_GRAPH_STATE, mergeGraphState, sanitizeGraphState } from '../src/host/state.ts';

test('sanitizeGraphState returns defaults for empty or corrupt storage', () => {
  assert.deepEqual(sanitizeGraphState(undefined), DEFAULT_GRAPH_STATE);
  assert.deepEqual(sanitizeGraphState('bad'), DEFAULT_GRAPH_STATE);
  assert.deepEqual(
    sanitizeGraphState({
      layout: 'invalid',
      expanded: ['rag', 3, 'rag'],
      showNotes: 'yes',
      filters: { search: 12 },
      display: { nodeSize: 99, perspectiveLabels: 'no' },
      forces: { distance: -5 },
    }),
    { ...DEFAULT_GRAPH_STATE, expanded: ['rag'] },
  );
  assert.equal(sanitizeGraphState({ layout: 'mindmap' }).layout, 'mindmap');
  assert.equal(sanitizeGraphState({ layout: '3d' }).layout, '3d');
  assert.equal(sanitizeGraphState({ layout: 'explorer' }).layout, 'explorer');
});

test('sanitizeGraphState keeps valid values and clamps search length to 500', () => {
  const long = 'a'.repeat(600);
  const state = sanitizeGraphState({
    layout: 'tree-horizontal',
    expanded: ['rag', 'retrieval'],
    showNotes: false,
    showRelated: false,
    filters: { search: long, orphans: false },
    display: { arrows: true, textFadeThreshold: -1.5, nodeSize: 2, linkThickness: 1.5, perspectiveLabels: false, labelSize: 1.2 },
    forces: { center: 0.4, repel: 12, link: 0.8, distance: 180, dragTension: false },
  });
  assert.equal(state.layout, 'tree-horizontal');
  assert.deepEqual(state.expanded, ['rag', 'retrieval']);
  assert.equal(state.showNotes, false);
  assert.equal(state.showRelated, false);
  assert.equal(state.filters.search.length, 500);
  assert.equal(state.filters.orphans, false);
  assert.equal(state.display.arrows, true);
  assert.equal(state.display.perspectiveLabels, false);
  assert.equal(state.display.labelSize, 1.2);
  assert.equal(state.forces.dragTension, false);
});

test('mergeGraphState merges nested patches and re-sanitizes', () => {
  const next = mergeGraphState(DEFAULT_GRAPH_STATE, {
    layout: 'tree',
    filters: { orphans: false },
    display: { arrows: true, nodeSize: 999 },
    forces: { repel: 15 },
  });
  assert.equal(next.layout, 'tree');
  assert.equal(next.filters.orphans, false);
  assert.equal(next.filters.search, '');
  assert.equal(next.display.arrows, true);
  assert.equal(next.display.nodeSize, DEFAULT_GRAPH_STATE.display.nodeSize);
  assert.equal(next.forces.repel, 15);
  assert.equal(next.forces.center, DEFAULT_GRAPH_STATE.forces.center);
});
