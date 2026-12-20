import type { Change, RawDictionary } from 'tag-ontology';
import type { SupportedLocale, ViewSettings } from 'tag-ontology/view';
import type { SaveResult } from './host/dictionary.ts';
import type { DocumentInfo } from './host/documents.ts';
import type { Snapshot, Source } from './host/snapshot.ts';
import type { GraphDisplay2D, GraphFilters2D, GraphForces2D, GraphMode, GraphState, GraphStatePatch, Layout2D } from './host/state.ts';

export interface DatedNote {
  path: string;
  mtime: number;
}

/** Message sent from the extension host to the sidebar webview. */
export type HostMessage =
  | { type: 'settings'; settings: ViewSettings; locale: SupportedLocale }
  // vault: the vault root connected to the project, also while the vault itself is shown.
  // reply: the answer to an import that ended without a saved message, as opposed to a refresh.
  | { type: 'snapshot'; snapshot: Snapshot; vault: string | null; reply?: boolean }
  // imported: the tag, when the save was an import.
  | { type: 'saved'; result: SaveResult; imported?: string }
  | { type: 'graph-status'; open: boolean; expanded: string[]; mode?: GraphMode }
  | { type: 'select-tag'; tag: string }
  | { type: 'open-check' }
  | { type: 'show-note'; path: string }
  | { type: 'show-group'; tag: string; notes: DatedNote[] }
  | { type: 'update-groups'; groups: Record<string, DatedNote[]> };

/** Message sent from the sidebar webview to the extension host. */
export type WebviewMessage =
  | { type: 'ready' }
  | { type: 'create-dictionary' }
  | { type: 'save-change'; change: Change; base: RawDictionary; rewriteNotes?: { from: string; to: string; paths: string[] } }
  | { type: 'rewrite-notes'; from: string; to: string; paths: string[] }
  | { type: 'import-concept'; tag: string }
  | { type: 'show'; source: Source }
  | { type: 'open-document'; source: Source; path: string }
  | { type: 'open-graph'; tag?: string }
  | { type: 'select-tag'; tag: string | null }
  | { type: 'reveal-tag'; tag: string }
  | { type: 'toggle-expand'; tag: string }
  | { type: 'fit-graph' }
  | { type: 'take-out-notes'; tag: string; paths: string[] };

/** Message sent from the extension host to a graph webview panel. */
export type GraphHostMessage =
  | { type: 'settings'; settings: ViewSettings; locale: SupportedLocale }
  | { type: 'snapshot'; snapshot: Snapshot; vault: string | null }
  | { type: 'state'; state: GraphState }
  | { type: 'selection'; tag: string | null }
  | { type: 'center-tag'; tag: string }
  | { type: 'toggle-expand'; tag: string }
  | { type: 'tag-renamed'; from: string; to: string }
  | { type: 'take-out-notes'; tag: string; paths: string[] }
  | { type: 'fit' };

export type GraphSettingsPatch = Partial<
  Pick<ViewSettings, 'tagSizeMode' | 'tagSizeBasis' | 'noteLinkSize' | 'focusMode'>
>;

/** Message sent from a graph webview panel to the extension host. */
export type GraphWebviewMessage =
  | { type: 'graph-ready' }
  | { type: 'save-state'; patch: GraphStatePatch }
  | { type: 'update-settings'; patch: GraphSettingsPatch }
  | { type: 'mindmap-expanded'; expanded: string[] }
  | { type: 'click-tag'; tag: string; double: boolean }
  | { type: 'open-document'; source: Source; path: string }
  | { type: 'open-check' }
  | { type: 'show-note'; path: string }
  | { type: 'show-group'; tag: string; notes: DatedNote[] }
  | { type: 'update-groups'; groups: Record<string, DatedNote[]> }
  | { type: 'choose-palette'; key: string }
  | { type: 'set-palette-color'; depth: number; color: string }
  | { type: 'save-palette' }
  | { type: 'open-graph'; layout?: GraphMode; newTab?: boolean };

export type {
  DocumentInfo,
  GraphDisplay2D,
  GraphFilters2D,
  GraphForces2D,
  GraphMode,
  GraphState,
  GraphStatePatch,
  Layout2D,
  SaveResult,
  Snapshot,
  Source,
};
