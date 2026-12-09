import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const theme = readFileSync('src/webview/theme.css', 'utf8');
const sidebar = readFileSync('src/webview/sidebar.css', 'utf8');
const graph = readFileSync('src/webview/graph.css', 'utf8');

test('all webview stylesheets avoid :has() and outside resources', () => {
  assert.doesNotMatch(theme, /:has\(/);
  assert.doesNotMatch(theme, /@import|url\(/);
  for (const [name, css] of [['sidebar', sidebar], ['graph', graph]] as const) {
    assert.doesNotMatch(css, /:has\(/, name);
    assert.doesNotMatch(css, /url\(/, name);
    const imports = [...css.matchAll(/@import\s+[^;]+;/g)].map(m => m[0]);
    assert.deepEqual(imports, ["@import './theme.css';"], name);
  }
});

test('every plugin variable used across the stylesheets is bridged', () => {
  const combined = `${theme}\n${sidebar}\n${graph}`;
  const defined = new Set([...combined.matchAll(/(--[\w-]+)\s*:/g)].map(m => m[1]));
  const used = [...combined.matchAll(/var\((--[\w-]+)/g)]
    .map(m => m[1]!)
    .filter(name => !name.startsWith('--vscode-'));
  assert.deepEqual([...new Set(used.filter(name => !defined.has(name)))], []);
});
