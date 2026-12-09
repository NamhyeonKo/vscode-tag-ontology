import { setLocale } from 'tag-ontology/view';
import type { HostMessage, WebviewMessage } from '../messages.ts';
import { Sidebar } from './sidebar.ts';

declare function acquireVsCodeApi(): { postMessage(message: WebviewMessage): void };

const api = acquireVsCodeApi();
const sidebar = new Sidebar(document.getElementById('root')!, message => { api.postMessage(message); });

window.addEventListener('message', (event: MessageEvent<HostMessage>) => {
  const message = event.data;
  switch (message.type) {
    case 'settings':
      setLocale(message.locale);
      document.documentElement.lang = message.locale;
      sidebar.setSettings(message.settings);
      break;
    case 'snapshot':
      sidebar.setSnapshot(message.snapshot, message.vault, message.reply);
      break;
    case 'saved':
      sidebar.saved(message.result, message.imported);
      break;
    case 'graph-status':
      sidebar.setGraphStatus(message.open, message.expanded, message.mode);
      break;
    case 'select-tag':
      sidebar.selectFromGraph(message.tag);
      break;
    case 'open-check':
      sidebar.openCheckFromGraph();
      break;
    case 'show-note':
      sidebar.showNoteFromGraph(message.path);
      break;
    case 'show-group':
      sidebar.showGroupFromGraph(message.tag, message.notes);
      break;
    case 'update-groups':
      sidebar.updateGroups(message.groups);
      break;
  }
});

api.postMessage({ type: 'ready' });
