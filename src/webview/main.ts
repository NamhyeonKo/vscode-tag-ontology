import type { HostMessage, WebviewMessage } from '../messages.ts';

interface VsCodeApi {
  postMessage(message: WebviewMessage): void;
}

declare function acquireVsCodeApi(): VsCodeApi;

type SnapshotMessage = Extract<HostMessage, { type: 'snapshot' }>['snapshot'];
type SaveResult = Extract<HostMessage, { type: 'saved' }>['result'];

const vscode = acquireVsCodeApi();
const root = document.getElementById('root');
const snapshotContainer = document.createElement('div');
const savedContainer = document.createElement('div');

if (root) {
  root.append(snapshotContainer, savedContainer);
}

function conceptCount(raw: unknown): number {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return 0;
  }
  return Object.keys(raw).length;
}

function formatSaveResult(result: SaveResult): string {
  if (result.ok) {
    return `saved: ${result.hash}`;
  }
  if (result.reason === 'missing') {
    return 'save failed: missing dictionary';
  }
  if (result.reason === 'conflict') {
    return `save conflict: ${result.tags.join(', ')}`;
  }
  return `save invalid: ${result.message}`;
}

function renderSnapshot(snapshot: SnapshotMessage): void {
  const nodes: HTMLElement[] = [];

  const summary = document.createElement('p');
  summary.textContent = `${snapshot.source}: ${conceptCount(snapshot.raw)} concepts, ${snapshot.documents.length} documents, ${snapshot.issues.length} issues, ${snapshot.errors.length} errors`;
  nodes.push(summary);

  for (const error of snapshot.errors) {
    const line = document.createElement('p');
    line.textContent = error;
    nodes.push(line);
  }

  if (!snapshot.configured) {
    const setupButton = document.createElement('button');
    setupButton.type = 'button';
    setupButton.textContent = 'Set up project';
    setupButton.addEventListener('click', () => {
      vscode.postMessage({ type: 'set-up-project' });
    });
    nodes.push(setupButton);
  }

  if (!snapshot.dictionary.exists) {
    const createButton = document.createElement('button');
    createButton.type = 'button';
    createButton.textContent = 'Create dictionary';
    createButton.addEventListener('click', () => {
      vscode.postMessage({ type: 'create-dictionary' });
    });
    nodes.push(createButton);
  }

  snapshotContainer.replaceChildren(...nodes);
}

window.addEventListener('message', (event: MessageEvent<unknown>) => {
  const data = event.data;
  if (typeof data !== 'object' || data === null || !('type' in data)) {
    return;
  }
  if (data.type === 'snapshot' && 'snapshot' in data && typeof data.snapshot === 'object' && data.snapshot !== null) {
    renderSnapshot(data.snapshot as SnapshotMessage);
  } else if (data.type === 'saved' && 'result' in data && typeof data.result === 'object' && data.result !== null) {
    const line = document.createElement('p');
    line.textContent = formatSaveResult(data.result as SaveResult);
    savedContainer.replaceChildren(line);
  }
});

vscode.postMessage({ type: 'ready' });
