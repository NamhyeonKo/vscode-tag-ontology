import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const vsce = join(root, 'node_modules/.bin/vsce');
const output = execFileSync(vsce, ['ls', '--no-dependencies'], { cwd: root, encoding: 'utf8' });
const files = output
  .split(/\r?\n/)
  .map(line => line.trim())
  .filter(Boolean)
  .sort();

assert.deepEqual(files, [
  'CHANGELOG.md',
  'LICENSE',
  'README.md',
  'dist/extension.cjs',
  'dist/graph.css',
  'dist/graph.js',
  'dist/webview.css',
  'dist/webview.js',
  'media/icon.png',
  'media/tags.svg',
  'package.json',
  'package.nls.de.json',
  'package.nls.es.json',
  'package.nls.fr.json',
  'package.nls.it.json',
  'package.nls.ja.json',
  'package.nls.json',
  'package.nls.ko.json',
  'package.nls.pt-br.json',
  'package.nls.ru.json',
  'package.nls.zh-cn.json',
  'package.nls.zh-tw.json',
]);
