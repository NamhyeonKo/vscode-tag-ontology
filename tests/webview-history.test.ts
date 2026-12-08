import assert from 'node:assert/strict';
import test from 'node:test';
import { START, current, dropTag, go, renameTag, step, type History, type PanelView } from '../src/webview/history.ts';

const tag = (name: string): PanelView => ({ kind: 'tag', tag: name });

test('go drops forward entries and ignores the current view', () => {
  let h = go(go(START, tag('a')), tag('b'));
  h = step(h, -1);
  assert.deepEqual(current(h), tag('a'));
  h = go(h, tag('c'));
  assert.deepEqual(h, { views: [{ kind: 'home' }, tag('a'), tag('c')], at: 2 });
  assert.equal(go(h, tag('c')), h);
});

test('step stays inside the history', () => {
  assert.equal(step(START, -1), START);
  assert.equal(step(START, 1), START);
});

test('renameTag rewrites every entry for the tag', () => {
  const h: History = { views: [tag('a'), { kind: 'check' }, tag('a')], at: 2 };
  assert.deepEqual(renameTag(h, 'a', 'b'), { views: [tag('b'), { kind: 'check' }, tag('b')], at: 2 });
});

test('dropTag removes the tag and merges repeated neighbours', () => {
  const h: History = { views: [{ kind: 'home' }, tag('x'), tag('d'), tag('x'), tag('y')], at: 3 };
  assert.deepEqual(dropTag(h, 'd'), { views: [{ kind: 'home' }, tag('x')], at: 1 });
  assert.deepEqual(dropTag({ views: [tag('d')], at: 0 }, 'd'), START);
});
