import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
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
  assert.equal(s.vault, null);
  assert.deepEqual(s.errors, []);
  assert.deepEqual(s.issues, []);
  assert.ok(typeof s.raw === 'object' && s.raw !== null && !Array.isArray(s.raw));
  assert.deepEqual(Object.keys(s.raw).sort(), ['rag', 'retrieval']);
  assert.deepEqual(s.documents, [
    { path: 'README.md', tags: ['rag'], links: ['docs/guide.md'] },
    { path: 'docs/guide.md', tags: ['retrieval'], links: ['README.md'] },
  ]);
  const commands = await vscode.commands.getCommands(true);
  for (const id of ['tagOntology.reload', 'tagOntology.setUpProject', 'tagOntology.createDictionary']) {
    assert.ok(commands.includes(id), id);
  }
  // The webview bundle loads under the CSP and its 'ready' message reaches the host.
  await vscode.commands.executeCommand('tagOntology.sidebar.focus');
  await waitForWebviewReady(api.webviewReady, 15_000, 'webview did not report ready');
}
