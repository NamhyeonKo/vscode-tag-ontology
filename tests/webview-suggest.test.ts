import assert from 'node:assert/strict';
import test from 'node:test';
import { isSubmitKey, nextIndex } from '../src/webview/suggest.ts';

test('Enter while an IME is composing is not a submit', () => {
  assert.equal(isSubmitKey({ key: 'Enter', isComposing: true }), false);
  assert.equal(isSubmitKey({ key: 'Enter', isComposing: false }), true);
  assert.equal(isSubmitKey({ key: 'a', isComposing: false }), false);
});

test('nextIndex wraps through the rows', () => {
  assert.equal(nextIndex(-1, 3, 'ArrowDown'), 0);
  assert.equal(nextIndex(2, 3, 'ArrowDown'), 0);
  assert.equal(nextIndex(0, 3, 'ArrowUp'), 2);
  assert.equal(nextIndex(-1, 3, 'ArrowUp'), 2);
  assert.equal(nextIndex(1, 0, 'ArrowDown'), -1);
  assert.equal(nextIndex(1, 3, 'Tab'), 1);
});
