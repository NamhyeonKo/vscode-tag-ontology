import type { Change, RawDictionary } from 'tag-ontology';
import type { SaveResult } from './host/dictionary.ts';
import type { Snapshot, Source } from './host/snapshot.ts';

/** Message sent from the extension host to the webview. */
export type HostMessage =
  | { type: 'snapshot'; snapshot: Snapshot }
  | { type: 'saved'; result: SaveResult };

/** Message sent from the webview to the extension host. */
export type WebviewMessage =
  | { type: 'ready' }
  | { type: 'save-change'; change: Change; base: RawDictionary }
  | { type: 'create-dictionary' }
  | { type: 'set-up-project' }
  | { type: 'import-concept'; tag: string }
  | { type: 'show'; source: Source };
