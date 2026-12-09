import assert from 'node:assert/strict';
import test from 'node:test';
import { draftOf } from 'tag-ontology';
import { DEFAULT_VIEW_SETTINGS, PALETTE, type ViewSettings } from 'tag-ontology/view';
import type { Snapshot } from '../src/messages.ts';
import { START, go } from '../src/webview/history.ts';
import { checkSections, letterGroups, loadModel, nameSuggestions, navState, pickerSuggestions, searchSuggestions, tagColor } from '../src/webview/model.ts';

const snap = (over: Partial<Snapshot> = {}): Snapshot => ({
  source: 'project', root: '/p', dictionary: { file: '/p/.tow/tag-dictionary.json', exists: true },
  raw: { rag: { description: 'R', broader: [], aliases: ['retrieval-augmented'] } }, hash: 'sha256:0',
  documents: [{ path: 'README.md', tags: ['rag'], links: [] }, { path: 'docs/a.md', tags: ['rag'], links: [] }],
  issues: [], errors: [], configured: true, vault: null, ...over,
});
const broken = { raw: undefined, issues: [{ code: 'invalid-dictionary', severity: 'error', message: 'Invalid JSON: x' }] } as Partial<Snapshot>;
const settings = (over: Partial<ViewSettings>): ViewSettings => ({ ...DEFAULT_VIEW_SETTINGS, ...over });

test('loadModel builds the ontology from the snapshot documents', () => {
  const l = loadModel(snap(), undefined);
  assert.deepEqual(l.model!.notesFor('rag', false), ['README.md', 'docs/a.md']); assert.equal(l.error, undefined);
});
test('loadModel keeps the last model of the same folder and reports the error', () => {
  const ok = loadModel(snap(), undefined), bad = loadModel(snap(broken), ok);
  assert.equal(bad.model, ok.model); assert.equal(bad.error, 'Invalid JSON: x');
});
test('loadModel drops the last model after switching to the vault', () => {
  const ok = loadModel(snap(), undefined);
  assert.equal(loadModel(snap({ ...broken, source: 'vault', root: '/v' }), ok).model, undefined);
});
test('loadModel starts a missing project dictionary empty, with the documents\' tags unregistered', () => {
  const l = loadModel(snap({ dictionary: { file: '/p/.tow/tag-dictionary.json', exists: false }, raw: undefined }), undefined);
  assert.equal(l.missing, false); assert.equal(l.model!.entries.size, 0); assert.deepEqual([...l.model!.unregistered.keys()], ['rag']);
});
test('loadModel reports a missing vault dictionary', () => {
  const l = loadModel(snap({ source: 'vault', root: '/v', dictionary: { file: '/v/tow/tag-dictionary.json', exists: false }, raw: undefined }), undefined);
  assert.equal(l.missing, true); assert.equal(l.model, undefined);
});

test('loadModel drops the last model when the vault dictionary goes missing', () => {
  const ok = loadModel(snap({ source: 'vault', root: '/v' }), undefined);
  const l = loadModel(snap({ source: 'vault', root: '/v', dictionary: { file: '/v/tow/tag-dictionary.json', exists: false }, raw: undefined }), ok);
  assert.equal(l.model, undefined); assert.equal(l.missing, true);
});

test('tagColor follows depth, then the picked color, then the theme accent', () => {
  const { model } = loadModel(snap({ raw: { a: { description: '', broader: [] }, b: { description: '', broader: ['a'] } } }), undefined);
  assert.equal(tagColor(settings({ customColors: true, hierarchyColors: true }), model, 'b'), PALETTE[1]);
  assert.equal(tagColor(settings({ customColors: true, tagColor: '#123456' }), model, 'b'), '#123456');
  assert.equal(tagColor(settings({ customColors: true }), model, 'b'), 'var(--color-accent)');
});

test('searchSuggestions shows note counts unless an alias matched', () => {
  const { model } = loadModel(snap(), undefined);
  assert.deepEqual(searchSuggestions(model!, 'ra'), [{ tag: 'rag', notes: 2 }]);
  assert.deepEqual(searchSuggestions(model!, 'augmented'), [{ tag: 'rag', alias: 'retrieval-augmented' }]);
});

test('nameSuggestions lists unregistered tags, most used first', () => {
  const { model } = loadModel(snap({ documents: [{ path: 'a.md', tags: ['llm', 'eval'], links: [] }, { path: 'b.md', tags: ['llm'], links: [] }] }), undefined);
  assert.deepEqual(nameSuggestions(model!, ''), [{ tag: 'llm', notes: 2 }, { tag: 'eval', notes: 1 }]);
  assert.deepEqual(nameSuggestions(model!, 'EV'), [{ tag: 'eval', notes: 1 }]);
});

test('pickerSuggestions leaves out the edited tag, its descendants and tags added after the form opened', () => {
  const raw = { a: { description: '', broader: [] }, 'a-child': { description: '', broader: ['a'] }, ab: { description: '', broader: [] } };
  const { model } = loadModel(snap({ raw }), undefined);
  const base = { a: raw.a, 'a-child': raw['a-child'] };   // ab came in after the form opened
  assert.deepEqual(pickerSuggestions(model!, base, 'a', draftOf(base, 'a'), 'parents', 'a').map(s => s.tag), []);
  assert.deepEqual(pickerSuggestions(model!, base, 'a-child', draftOf(base, 'a-child'), 'related', 'a').map(s => s.tag), ['a']);
});

test('letterGroups puts digits together and other scripts under their first letter', () => {
  assert.deepEqual(letterGroups(['beta', 'Alpha', '2fa', '가나']), [['0–9', ['2fa']], ['A', ['Alpha']], ['B', ['beta']], ['가', ['가나']]]);
});

test('checkSections groups alias spellings, broader-with-narrower and unused tags', () => {
  const raw = { rag: { description: 'R', broader: [], aliases: ['retrieval-augmented'] }, llm: { description: 'L', broader: [] }, 'llm-agent': { description: 'A', broader: ['llm'] } };
  const s = snap({ raw, documents: [
    { path: 'a.md', tags: ['retrieval-augmented'], links: [] }, { path: 'b.md', tags: ['llm', 'llm-agent'], links: [] }, { path: 'c.md', tags: ['ragg'], links: [] }] });
  const c = checkSections(loadModel(s, undefined).model!, s);
  assert.deepEqual(c.aliases, [{ tag: 'retrieval-augmented', canonical: 'rag', notes: ['a.md'] }]);
  assert.deepEqual(c.broader, [{ tag: 'llm', notes: ['b.md'] }]);
  assert.ok(c.unregistered.find(u => u.tag === 'ragg')!.similar.includes('rag'));
  assert.deepEqual(c.unused, ['rag']);
});

test('navState hides add and edit while the vault is shown', () => {
  const nav = navState({ history: go(START, { kind: 'tag', tag: 'rag' }), source: 'vault', loaded: loadModel(snap({ source: 'vault' }), undefined) });
  assert.equal(nav.add.shown, false); assert.equal(nav.edit.shown, false); assert.equal(nav.check.enabled, true);
});
test('navState turns off add and edit while the dictionary is broken', () => {
  const ok = loadModel(snap(), undefined);
  const nav = navState({ history: go(START, { kind: 'tag', tag: 'rag' }), source: 'project', loaded: loadModel(snap(broken), ok) });
  assert.equal(nav.add.enabled, false); assert.equal(nav.edit.enabled, false);
});
test('navState enables edit only on a tag that is in the dictionary', () => {
  const loaded = loadModel(snap(), undefined);
  assert.equal(navState({ history: go(START, { kind: 'tag', tag: 'rag' }), source: 'project', loaded }).edit.enabled, true);
  assert.equal(navState({ history: go(START, { kind: 'tag', tag: 'gone' }), source: 'project', loaded }).edit.enabled, false);
  assert.equal(navState({ history: START, source: 'project', loaded, form: 'new' }).search, false);
});

test('navState computes graph open, expand, collapse, and leaf states', () => {
  const loaded = loadModel(
    snap({
      raw: {
        rag: { description: 'R', broader: [] },
        retrieval: { description: 'Ret', broader: ['rag'] },
      },
    }),
    undefined,
  );
  assert.deepEqual(navState({ history: START, source: 'project', loaded, graphOpen: false }).graph, {
    shown: true,
    enabled: true,
    active: false,
    mode: 'open',
  });
  assert.deepEqual(
    navState({
      history: go(START, { kind: 'tag', tag: 'rag' }),
      source: 'project',
      loaded,
      graphOpen: true,
      expanded: new Set(),
    }).graph,
    { shown: true, enabled: true, active: false, mode: 'expand' },
  );
  assert.deepEqual(
    navState({
      history: go(START, { kind: 'tag', tag: 'rag' }),
      source: 'project',
      loaded,
      graphOpen: true,
      expanded: new Set(['rag']),
    }).graph,
    { shown: true, enabled: true, active: true, mode: 'collapse' },
  );
  assert.deepEqual(
    navState({
      history: go(START, { kind: 'tag', tag: 'retrieval' }),
      source: 'project',
      loaded,
      graphOpen: true,
      expanded: new Set(['rag']),
    }).graph,
    { shown: true, enabled: false, active: false, mode: 'leaf' },
  );
  assert.deepEqual(
    navState({
      history: go(START, { kind: 'tag', tag: 'rag' }),
      source: 'project',
      loaded,
      graphOpen: true,
      graphMode: 'explorer',
      expanded: new Set(),
    }).graph,
    { shown: true, enabled: false, active: false, mode: 'leaf' },
  );
  assert.equal(
    navState({
      history: go(START, { kind: 'note', path: 'README.md' }),
      source: 'project',
      loaded,
      graphOpen: true,
      graphMode: 'explorer',
    }).edit.enabled,
    false,
  );
});
