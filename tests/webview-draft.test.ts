import assert from 'node:assert/strict';
import test from 'node:test';
import { draftOf, emptyDraft, type RawDictionary } from 'tag-ontology';
import { setLocale } from 'tag-ontology/view';
import { deleteLines, formStatus, savedOutcome, toChange, typed } from '../src/webview/draft.ts';

setLocale('en');

const base: RawDictionary = {
  a: { description: 'A', broader: [] }, b: { description: 'B', broader: ['a'] }, c: { description: 'C', broader: ['b'], related: ['a'] },
};

test('typed keeps an alias still being typed', () => {
  assert.deepEqual(typed({ kind: 'edit', tag: 'a', base, draft: draftOf(base, 'a'), alias: ' x ' }).aliases, ['x']);
});

test('formStatus: a new tag without a name is not ready but not an error', () => {
  const s = formStatus({ kind: 'new', base, draft: emptyDraft() }, 0, false, false);
  assert.deepEqual([s.isError, s.canSave, s.message], [false, false, 'Pick one, or type a new name.']);
});

test('formStatus reports a duplicate name and the kebab rule', () => {
  const dup = formStatus({ kind: 'new', base, draft: { ...emptyDraft(), name: 'A' } }, 0, false, false);
  assert.deepEqual([dup.isError, dup.canSave, dup.message], [true, false, '#a is already in the dictionary.']);
  const kebab = formStatus({ kind: 'new', base, draft: { ...emptyDraft(), name: 'NewTag' } }, 0, true, false);
  assert.equal(kebab.message, 'Use lowercase letters and digits joined by hyphens (kebab-case tag names are on in settings).');
});

test('formStatus: a rename warns about the notes and an unchanged form cannot save', () => {
  const s = formStatus({ kind: 'edit', tag: 'b', base, draft: { ...draftOf(base, 'b'), name: 'b2' } }, 3, false, false);
  assert.deepEqual([s.changes, s.canSave, s.message], [1, true, '3 notes use #b. They keep it and it will show as not in the dictionary.']);
  assert.equal(formStatus({ kind: 'edit', tag: 'b', base, draft: draftOf(base, 'b') }, 3, false, false).canSave, false);
  assert.equal(formStatus({ kind: 'edit', tag: 'b', base, draft: { ...draftOf(base, 'b'), name: 'b2' } }, 3, false, true).canSave, false);
});

test('deleteLines previews children, related tags and notes', () => {
  assert.deepEqual(deleteLines(base, 'b', 2), ['1 child moves under #a', '2 notes keep #b; it will show as not in the dictionary.']);
  assert.deepEqual(deleteLines(base, 'a', 0), ['1 child becomes a root tag', 'Removed from related of #c']);
});

test('toChange sends the typed draft', () => {
  assert.deepEqual(toChange({ kind: 'new', base, draft: { ...emptyDraft(), name: 'd' }, alias: 'z' }),
    { kind: 'add', draft: { ...emptyDraft(), name: 'd', aliases: ['z'] } });
});

test('savedOutcome keeps the form open on a conflict', () => {
  assert.deepEqual(savedOutcome({ ok: true, hash: 'sha256:1' }, '/p/d.json'), { close: true });
  assert.deepEqual(savedOutcome({ ok: false, reason: 'conflict', tags: ['b'] }, '/p/d.json'),
    { close: false, notice: 'The dictionary changed outside the editor. Cancel and edit again to see the latest version.' });
  assert.deepEqual(savedOutcome({ ok: false, reason: 'missing' }, '/p/d.json'), { close: false, notice: 'Tag dictionary not found: /p/d.json' });
});
