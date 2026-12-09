import assert from 'node:assert/strict';
import test from 'node:test';
import { Ontology } from 'tag-ontology';
import { ancestorsToExpand, coerceLayout, pruneExpanded, toggleExpandedList } from '../src/host/graph-sync.ts';

const model = new Ontology(
  {
    ai: { description: '', broader: [] },
    nlp: { description: '', broader: ['ai'] },
    ir: { description: '', broader: ['ai'] },
    rag: { description: '', broader: ['nlp', 'ir'] },
    retrieval: { description: '', broader: ['rag'] },
    orphan: { description: '', broader: [] },
  },
  [],
);

test('ancestorsToExpand adds the tag and every ancestor without duplicates', () => {
  assert.deepEqual(
    ancestorsToExpand(model, ['orphan'], 'retrieval').sort(),
    ['ai', 'ir', 'nlp', 'orphan', 'rag', 'retrieval'],
  );
  assert.deepEqual(ancestorsToExpand(model, ['ai', 'ir', 'nlp', 'rag'], 'rag').sort(), ['ai', 'ir', 'nlp', 'rag']);
  assert.deepEqual(ancestorsToExpand(model, ['ai'], 'missing'), ['ai']);
});

test('toggleExpandedList toggles a single tag while preserving other expanded tags', () => {
  assert.deepEqual(toggleExpandedList(['ai'], 'rag'), ['ai', 'rag']);
  assert.deepEqual(toggleExpandedList(['ai', 'rag'], 'rag'), ['ai']);
});

test('pruneExpanded drops tags no longer in the ontology', () => {
  assert.deepEqual(pruneExpanded(model, ['ai', 'deleted', 'rag']), ['ai', 'rag']);
});

test('coerceLayout falls back to force when the chosen tree layout is disabled', () => {
  assert.equal(coerceLayout('tree', { enableTree: false, enableTreeHorizontal: true }), 'force');
  assert.equal(coerceLayout('tree-horizontal', { enableTree: true, enableTreeHorizontal: false }), 'force');
  assert.equal(coerceLayout('tree', { enableTree: true, enableTreeHorizontal: false }), 'tree');
  assert.equal(coerceLayout('force', { enableTree: false, enableTreeHorizontal: false }), 'force');
});
