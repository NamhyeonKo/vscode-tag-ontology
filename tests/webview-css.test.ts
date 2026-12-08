import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const css = readFileSync('src/webview/sidebar.css', 'utf8');

test('the sidebar stylesheet avoids :has() and outside resources', () => {
  assert.doesNotMatch(css, /:has\(/);
  assert.doesNotMatch(css, /@import|url\(/);
});

test('every plugin variable the stylesheet uses is bridged', () => {
  const defined = new Set([...css.matchAll(/(--[\w-]+)\s*:/g)].map(m => m[1]));
  const used = [...css.matchAll(/var\((--[\w-]+)/g)].map(m => m[1]!).filter(name => !name.startsWith('--vscode-'));
  assert.deepEqual([...new Set(used.filter(name => !defined.has(name)))], []);
});
