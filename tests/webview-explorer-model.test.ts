import assert from 'node:assert/strict';
import test from 'node:test';
import { Ontology } from 'tag-ontology';
import { DEFAULT_VIEW_SETTINGS, PALETTE, t, type ViewSettings } from 'tag-ontology/view';
import {
  documentMtimeMap,
  explorerGroupCard,
  explorerNoteCard,
  explorerStatusLine,
  explorerTagCard,
  explorerTagMenuSpec,
  type ExplorerColors,
} from '../src/webview/explorer-model.ts';

const colors: ExplorerColors = {
  tag: '#55c26a',
  muted: '#9a9a9a',
  line: '#5a5a5a',
  card: '#262626',
  border: '#3a3a3a',
  text: '#dadada',
  accent: '#8b6cef',
};

const model = new Ontology(
  {
    ai: { description: '', broader: [], facet: 'domain' },
    rag: { description: '', broader: ['ai'], related: ['eval'] },
    retrieval: { description: '', broader: ['rag'] },
    eval: { description: '', broader: [] },
  },
  [
    { path: 'README.md', tags: ['rag'] },
    { path: 'docs/guide.md', tags: ['retrieval'] },
  ],
);

const settings = (over: Partial<ViewSettings> = {}): ViewSettings => ({ ...DEFAULT_VIEW_SETTINGS, ...over });

test('explorerTagCard chooses depth, single, facet, and default colors accurately', () => {
  const facets = new Map([['domain', '#4ea1ff']]);
  assert.equal(
    explorerTagCard({ model, tag: 'ai', settings: settings({ customColors: false }), colors, facets }).color,
    '#4ea1ff',
  );
  assert.equal(
    explorerTagCard({ model, tag: 'rag', settings: settings({ customColors: false }), colors, facets }).color,
    colors.tag,
  );
  assert.equal(
    explorerTagCard({ model, tag: 'rag', settings: settings({ customColors: true }), colors, facets }).color,
    colors.accent,
  );
  assert.equal(
    explorerTagCard({
      model,
      tag: 'rag',
      settings: settings({ customColors: true, hierarchyColors: true }),
      colors,
      facets,
    }).color,
    PALETTE[1],
  );
  const card = explorerTagCard({ model, tag: 'rag', settings: settings(), colors, facets });
  assert.equal(card.title, '#rag');
  assert.deepEqual(card.rows, [
    [t('explorer.rowDirectNotes'), '1'],
    [t('explorer.rowIncludingDescendants'), '2'],
    [t('explorer.rowChildren'), '1'],
  ]);
});

test('explorerNoteCard and explorerGroupCard format titles, folders, and stacked group metadata', () => {
  const now = 1_700_000_000_000;
  const rootNote = explorerNoteCard('README.md', now, colors, now);
  assert.equal(rootNote.title, 'README');
  assert.ok(rootNote.sub.includes('/'));

  const nestedNote = explorerNoteCard('docs/guide.md', now, colors, now);
  assert.equal(nestedNote.title, 'guide');
  assert.ok(nestedNote.sub.includes('docs'));

  const group = explorerGroupCard(
    'rag',
    [
      { path: 'a.md', mtime: now },
      { path: 'b.md', mtime: now - 10_000 },
    ],
    colors,
    now,
  );
  assert.equal(group.stacked, true);
  assert.ok(group.sub.includes('#rag'));
});

test('explorerTagMenuSpec hides empty expansions and notes, and explorerStatusLine formats counts', () => {
  const spec = explorerTagMenuSpec(model, 'rag', {
    tags: new Set(['rag', 'retrieval']),
    notes: new Set(),
    groups: new Set(),
  });
  assert.deepEqual(
    spec.expansions.map(item => item.kind),
    ['parents', 'related'],
  );
  assert.equal(spec.showNotesCount, 1);

  const line = explorerStatusLine({
    tags: new Set(['rag']),
    notes: new Set(['README.md', 'docs/guide.md']),
    groups: new Set(['ai']),
  });
  assert.equal(
    line,
    t('explorer.statusLine', {
      tags: '1 tag',
      notes: '2 notes',
      groups: '1 group',
    }),
  );

  const mtimes = documentMtimeMap([
    { path: 'README.md', tags: ['rag'], links: [], mtime: 123 },
    { path: 'docs/guide.md', tags: ['retrieval'], links: [] },
  ]);
  assert.equal(mtimes.get('README.md'), 123);
  assert.equal(mtimes.get('docs/guide.md'), 0);
});
