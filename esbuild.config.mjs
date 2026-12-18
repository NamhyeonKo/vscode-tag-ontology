import assert from 'node:assert/strict';
import { readdirSync, readFileSync, rmSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { isBuiltin } from 'node:module';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { licenseNotice } from './scripts/notices.mjs';

const notice = licenseNotice(fileURLToPath(new URL('.', import.meta.url)));

const common = {
  bundle: true,
  metafile: true,
  charset: 'utf8',
  sourcemap: false,
};

const CYTOSCAPE_STYLE_BLOCK = `    if (!stylesheetAlreadyExists) {
      var stylesheet = document.createElement('style');
      stylesheet.id = stylesheetId;
      stylesheet.textContent = '.' + className + ' { position: relative; }';
      head.insertBefore(stylesheet, head.children[0]); // first so lowest priority
    }`;

const cspSafeGraphDeps = {
  name: 'csp-safe-graph-deps',
  setup(pluginBuild) {
    pluginBuild.onResolve({ filter: /^float-tooltip$/ }, () => ({
      path: resolve('src/webview/noop-tooltip.ts'),
    }));
    pluginBuild.onResolve({ filter: /^three\/webgpu$/ }, () => ({
      path: resolve('src/webview/webgpu-stub.ts'),
    }));
    pluginBuild.onResolve({ filter: /^ngraph\.forcelayout$/ }, () => ({
      path: resolve('src/webview/ngraph-stub.ts'),
    }));
    pluginBuild.onLoad({ filter: /force-graph[\\/]dist[\\/]force-graph\.mjs$/ }, async args => {
      const src = await readFile(args.path, 'utf8');
      assert.ok(src.includes('styleInject(css_248z);'), 'expected force-graph styleInject call');
      return { contents: src.replace('styleInject(css_248z);', ''), loader: 'js' };
    });
    pluginBuild.onLoad({ filter: /3d-force-graph[\\/]dist[\\/]3d-force-graph\.mjs$/ }, async args => {
      const src = await readFile(args.path, 'utf8');
      assert.ok(src.includes('styleInject(css_248z);'), 'expected 3d-force-graph styleInject call');
      return { contents: src.replace('styleInject(css_248z);', ''), loader: 'js' };
    });
    pluginBuild.onLoad({ filter: /three-render-objects[\\/]dist[\\/]three-render-objects\.mjs$/ }, async args => {
      const src = await readFile(args.path, 'utf8');
      assert.ok(src.includes('styleInject(css_248z);'), 'expected three-render-objects styleInject call');
      return { contents: src.replace('styleInject(css_248z);', ''), loader: 'js' };
    });
    pluginBuild.onLoad({ filter: /cytoscape[\\/]dist[\\/]cytoscape\.esm\.mjs$/ }, async args => {
      const src = await readFile(args.path, 'utf8');
      assert.ok(src.includes(CYTOSCAPE_STYLE_BLOCK), 'expected cytoscape stylesheet injection block');
      return { contents: src.replace(CYTOSCAPE_STYLE_BLOCK, ''), loader: 'js' };
    });
  },
};

const host = await build({
  ...common,
  entryPoints: ['src/extension.ts'],
  platform: 'node',
  format: 'cjs',
  target: 'node20',
  external: ['vscode'],
  minify: true,
  banner: { js: notice },
  outfile: 'dist/extension.cjs',
});

const webview = await build({
  ...common,
  entryPoints: ['src/webview/main.ts'],
  platform: 'browser',
  format: 'iife',
  target: 'es2022',
  minify: true,
  banner: { js: notice },
  outfile: 'dist/webview.js',
});

rmSync('dist/graph', { recursive: true, force: true });
rmSync('dist/graph.js', { force: true });

const graph = await build({
  ...common,
  entryPoints: { graph: 'src/webview/graph-main.ts' },
  platform: 'browser',
  format: 'esm',
  splitting: true,
  target: 'es2022',
  minify: true,
  banner: { js: notice },
  plugins: [cspSafeGraphDeps],
  outdir: 'dist/graph',
  chunkNames: 'chunks/[name]-[hash]',
});

await build({
  ...common,
  entryPoints: ['src/webview/sidebar.css'],
  minify: true,
  outfile: 'dist/webview.css',
});

await build({
  ...common,
  entryPoints: ['src/webview/graph.css'],
  minify: true,
  outfile: 'dist/graph.css',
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
assert.deepEqual(externals(graph), []);
const graphJsFiles = [
  'dist/graph/graph.js',
  ...readdirSync('dist/graph/chunks').filter(name => name.endsWith('.js')).map(name => `dist/graph/chunks/${name}`),
];
for (const file of graphJsFiles) {
  const text = readFileSync(file, 'utf8');
  assert.doesNotMatch(text, /createElement\(["']style["']\)/, `${file} must not inject <style>`);
  assert.doesNotMatch(text, /\bnew Function\b/, `${file} must not use new Function`);
}
