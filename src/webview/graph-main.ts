import { setLocale } from 'tag-ontology/view';
import type { GraphHostMessage, GraphWebviewMessage } from '../messages.ts';
import { GraphView } from './graph-view.ts';

declare function acquireVsCodeApi(): { postMessage(message: GraphWebviewMessage): void };

const api = acquireVsCodeApi();
const view = new GraphView(document.getElementById('root')!, message => {
  api.postMessage(message);
});

window.addEventListener('message', (event: MessageEvent<GraphHostMessage>) => {
  const message = event.data;
  if (message.type === 'settings') {
    setLocale(message.locale);
    document.documentElement.lang = message.locale;
  }
  view.handleMessage(message);
});

window.addEventListener('pagehide', () => {
  view.destroy();
});

api.postMessage({ type: 'graph-ready' });
