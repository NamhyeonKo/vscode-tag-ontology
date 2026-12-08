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
  'dist/webview.js',
  'package.json',
]);
