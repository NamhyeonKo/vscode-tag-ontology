import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import test from 'node:test';

const require = createRequire(import.meta.url);
const theme = readFileSync('src/webview/theme.css', 'utf8');
const sidebar = readFileSync('src/webview/sidebar.css', 'utf8');
const graph = readFileSync('src/webview/graph.css', 'utf8');
const sharedUi = readFileSync(require.resolve('@tag-ontology/ui/styles.css'), 'utf8');

test('all webview stylesheets avoid :has() and outside resources', () => {
  assert.doesNotMatch(theme, /:has\(/);
  assert.doesNotMatch(theme, /@import|url\(/);
  assert.doesNotMatch(sharedUi, /:has\(/);
  assert.doesNotMatch(sharedUi, /@import|url\(/);
  assert.doesNotMatch(sidebar, /:has\(/, 'sidebar');
  assert.doesNotMatch(sidebar, /url\(/, 'sidebar');
  assert.deepEqual([...sidebar.matchAll(/@import\s+[^;]+;/g)].map(m => m[0]), ["@import './theme.css';"]);
  assert.doesNotMatch(graph, /:has\(/, 'graph');
  assert.doesNotMatch(graph, /url\(/, 'graph');
  assert.deepEqual(
    [...graph.matchAll(/@import\s+[^;]+;/g)].map(m => m[0]),
    ["@import './theme.css';", "@import '@tag-ontology/ui/styles.css';"],
  );
});

test('every plugin variable used across the stylesheets is bridged', () => {
  const combined = `${theme}\n${sidebar}\n${graph}\n${sharedUi}`;
  const defined = new Set([...combined.matchAll(/(--[\w-]+)\s*:/g)].map(m => m[1]));
  defined.add('--slider-pct');
  const used = [...combined.matchAll(/var\((--[\w-]+)/g)]
    .map(m => m[1]!)
    .filter(name => !name.startsWith('--vscode-'));
  assert.deepEqual([...new Set(used.filter(name => !defined.has(name)))], []);
});
