import type { Change, RawDictionary } from 'tag-ontology';
import type { SupportedLocale, ViewSettings } from 'tag-ontology/view';
import type { SaveResult } from './host/dictionary.ts';
import type { DocumentInfo } from './host/documents.ts';
import type { Snapshot, Source } from './host/snapshot.ts';

/** Message sent from the extension host to the webview. */
export type HostMessage =
  | { type: 'settings'; settings: ViewSettings; locale: SupportedLocale }
  // vault: the vault root connected to the project, also while the vault itself is shown.
  // reply: the answer to an import that ended without a saved message, as opposed to a refresh.
  | { type: 'snapshot'; snapshot: Snapshot; vault: string | null; reply?: boolean }
  // imported: the tag, when the save was an import.
  | { type: 'saved'; result: SaveResult; imported?: string };

/** Message sent from the webview to the extension host. */
export type WebviewMessage =
  | { type: 'ready' }
  | { type: 'save-change'; change: Change; base: RawDictionary }
  | { type: 'create-dictionary' }
  | { type: 'set-up-project' }
  | { type: 'import-concept'; tag: string }
  | { type: 'show'; source: Source }
  | { type: 'open-document'; source: Source; path: string };

export type { DocumentInfo, SaveResult, Snapshot, Source };
