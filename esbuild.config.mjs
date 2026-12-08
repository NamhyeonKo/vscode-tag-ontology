import assert from 'node:assert/strict';
import { isBuiltin } from 'node:module';
import { build } from 'esbuild';

const common = {
  bundle: true,
  metafile: true,
  charset: 'utf8',
  sourcemap: false,
};

const host = await build({
  ...common,
  entryPoints: ['src/extension.ts'],
  platform: 'node',
  format: 'cjs',
  target: 'node20',
  external: ['vscode'],
  minify: true,
  outfile: 'dist/extension.cjs',
});

const webview = await build({
  ...common,
  entryPoints: ['src/webview/main.ts'],
  platform: 'browser',
  format: 'iife',
  target: 'es2022',
  minify: true,
  outfile: 'dist/webview.js',
});

await build({
  ...common,
  entryPoints: ['src/webview/sidebar.css'],
  minify: true,
  outfile: 'dist/webview.css',
});

await build({
  ...common,
  entryPoints: ['tests/smoke/index.ts'],
  platform: 'node',
  format: 'cjs',
  target: 'node20',
  external: ['vscode'],
  minify: false,
  outfile: 'dist/test/smoke.cjs',
});

const externals = result =>
  [...new Set(Object.values(result.metafile.outputs).flatMap(output => output.imports.filter(item => item.external).map(item => item.path)))].sort();

// The host may require only vscode and Node built-ins at runtime; everything else, the core included, is bundled.
assert.deepEqual(externals(host).filter(path => !isBuiltin(path)), ['vscode']);
assert.deepEqual(externals(webview), []);
