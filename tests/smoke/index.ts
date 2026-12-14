import assert from 'node:assert/strict';
import { readFileSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import * as vscode from 'vscode';
import type { Api } from '../../src/extension.ts';

async function waitForWebviewReady(ready: Promise<void>, ms: number, message: string): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      ready,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          reject(new Error(message));
        }, ms);
      }),
    ]);
  } finally {
    if (timer !== undefined) {
      clearTimeout(timer);
    }
  }
}

export async function run(): Promise<void> {
  const rawPkg: unknown = JSON.parse(readFileSync(join(__dirname, '../../package.json'), 'utf8'));
  assert.ok(
    typeof rawPkg === 'object' &&
      rawPkg !== null &&
      'publisher' in rawPkg &&
      'name' in rawPkg &&
      typeof rawPkg.publisher === 'string' &&
      typeof rawPkg.name === 'string',
    'package.json must declare string publisher and name',
  );
  const extension = vscode.extensions.getExtension<Api>(`${rawPkg.publisher}.${rawPkg.name}`);
  assert.ok(extension, 'extension must be registered');
  const api = await extension.activate();
  const s = (await api.reload())!;
  assert.equal(api.snapshot(), s);
  assert.equal(s.source, 'project');
  const vaultRoot = realpathSync(join(__dirname, '../../tests/fixtures/smoke-vault'));
  const projectRoot = realpathSync(join(__dirname, '../../tests/fixtures/smoke-project'));
  assert.equal(s.vault, vaultRoot);
  assert.equal(vscode.workspace.getConfiguration('tagOntology').get('colors.mode'), 'default');
  assert.deepEqual(s.errors, []);
  assert.deepEqual(s.issues, []);
  assert.ok(typeof s.raw === 'object' && s.raw !== null && !Array.isArray(s.raw));
  assert.deepEqual(Object.keys(s.raw).sort(), ['rag', 'retrieval']);
  assert.deepEqual(
    s.documents.map(({ path, tags, links }) => ({ path, tags, links })),
    [
      { path: 'README.md', tags: ['rag'], links: ['docs/guide.md'] },
      { path: 'docs/guide.md', tags: ['retrieval'], links: ['README.md'] },
    ],
  );
  for (const doc of s.documents) {
    assert.ok(typeof doc.mtime === 'number' && doc.mtime > 0, doc.path);
  }
  const commands = await vscode.commands.getCommands(true);
  for (const id of [
    'tagOntology.reload',
    'tagOntology.setUpProject',
    'tagOntology.createDictionary',
    'tagOntology.openGraph',
    'tagOntology.open3dGraph',
    'tagOntology.openExplorer',
  ]) {
    assert.ok(commands.includes(id), id);
  }
  // The webview bundle loads under the CSP and its 'ready' message reaches the host.
  await vscode.commands.executeCommand('tagOntology.sidebar.focus');
  await waitForWebviewReady(api.webviewReady, 15_000, 'webview did not report ready');
  await api.receive({ type: 'open-document', source: 'project', path: 'docs/guide.md' });
  assert.equal(vscode.window.activeTextEditor?.document.uri.fsPath, join(projectRoot, 'docs/guide.md'));
  await api.receive({ type: 'show', source: 'vault' });
  assert.equal(api.snapshot()?.source, 'vault');
  assert.deepEqual(Object.keys(api.snapshot()!.raw as object), ['llm']);
  await api.receive({ type: 'open-document', source: 'vault', path: 'notes/llm.md' });
  const opened = vscode.window.activeTextEditor.document;
  assert.equal(opened.uri.scheme, 'tag-ontology-vault');
  assert.match(opened.getText(), /# LLM/);
  await api.receive({ type: 'open-document', source: 'vault', path: '../smoke-project/README.md' });
  assert.equal(vscode.window.activeTextEditor.document, opened);
  // The content provider itself refuses a URI outside the vault, not only the open-document path check.
  await assert.rejects(
    Promise.resolve(
      vscode.workspace.openTextDocument(vscode.Uri.file(join(projectRoot, 'README.md')).with({ scheme: 'tag-ontology-vault' })),
    ),
  );
  const before = [
    readFileSync(join(vaultRoot, 'tow/tag-dictionary.json')),
    readFileSync(join(projectRoot, '.tow/tag-dictionary.json')),
  ];
  await api.receive({
    type: 'save-change',
    change: { kind: 'add', draft: { name: 'x', description: '', aliases: [], parents: [], children: [], related: [] } },
    base: {},
  });
  assert.deepEqual(
    [readFileSync(join(vaultRoot, 'tow/tag-dictionary.json')), readFileSync(join(projectRoot, '.tow/tag-dictionary.json'))],
    before,
  );
  await api.receive({ type: 'show', source: 'project' });
  assert.equal(api.snapshot()?.source, 'project');

  // The graph panel loads dist/graph.js + dist/graph.css under strict CSP, switches layouts, and persists workspace state.
  await vscode.commands.executeCommand('tagOntology.openGraph');
  await waitForWebviewReady(api.graphReady, 15_000, 'graph webview did not report ready');
  await api.receiveGraph({ type: 'save-state', patch: { layout: 'tree', expanded: ['rag'] } });
  assert.equal(api.graphState().layout, 'tree');
  assert.deepEqual(api.graphState().expanded, ['rag']);
  await api.receiveGraph({ type: 'save-state', patch: { layout: 'mindmap' } });
  assert.equal(api.graphState().layout, 'mindmap');
  await vscode.commands.executeCommand('tagOntology.open3dGraph');
  await api.receiveGraph({ type: 'save-state', patch: { layout: '3d', display: { perspectiveLabels: false } } });
  assert.equal(api.graphState().layout, '3d');
  assert.equal(api.graphState().display.perspectiveLabels, false);
  await vscode.commands.executeCommand('tagOntology.openExplorer');
  await api.receiveGraph({ type: 'save-state', patch: { layout: 'explorer' } });
  assert.equal(api.graphState().layout, 'explorer');
  await api.receiveGraph({ type: 'show-note', path: 'README.md' });
  await api.receiveGraph({ type: 'show-group', tag: 'rag', notes: [{ path: 'README.md', mtime: s.documents[0]!.mtime! }] });
  await api.receive({ type: 'take-out-notes', tag: 'rag', paths: ['README.md'] });
  await api.receiveGraph({ type: 'open-document', source: 'project', path: 'README.md' });
  assert.equal(vscode.window.activeTextEditor.document.uri.fsPath, join(projectRoot, 'README.md'));
  await api.receive({ type: 'show', source: 'vault' });
  await api.receiveGraph({ type: 'open-document', source: 'vault', path: 'notes/llm.md' });
  assert.equal(vscode.window.activeTextEditor.document.uri.scheme, 'tag-ontology-vault');
  assert.deepEqual(
    [readFileSync(join(vaultRoot, 'tow/tag-dictionary.json')), readFileSync(join(projectRoot, '.tow/tag-dictionary.json'))],
    before,
  );
  await api.receive({ type: 'show', source: 'project' });
  await api.receiveGraph({ type: 'save-state', patch: { layout: 'force', expanded: [], display: { perspectiveLabels: true } } });
  assert.equal(api.graphState().layout, 'force');
  assert.equal(api.graphState().display.perspectiveLabels, true);
  await api.receiveGraph({
    type: 'update-settings',
    patch: { tagSizeMode: 'cumulative', tagSizeBasis: 'link', noteLinkSize: false, focusMode: 'direct+notes' },
  });
  assert.equal(vscode.workspace.getConfiguration('tagOntology').get('tagSizeMode'), 'cumulative');
  assert.equal(vscode.workspace.getConfiguration('tagOntology').get('tagSizeBasis'), 'link');
  assert.equal(vscode.workspace.getConfiguration('tagOntology').get('noteLinkSize'), false);
  assert.equal(vscode.workspace.getConfiguration('tagOntology').get('focusMode'), 'direct+notes');
  await api.receiveGraph({
    type: 'update-settings',
    patch: { tagSizeMode: 'visible', tagSizeBasis: 'tag+link', noteLinkSize: true, focusMode: 'off' },
  });
}
