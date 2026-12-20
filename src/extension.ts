import { readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { relative, sep } from 'node:path';
import * as vscode from 'vscode';
import { Ontology, isWellFormed, type Change, type RawDictionary } from 'tag-ontology';
import {
  FOCUS_MODES, TAG_SIZE_BASES, TAG_SIZE_MODES,
  choosePalette, deletePalette, editPalette, getLocale, paletteGroups, paletteSelection, PaletteValidationError,
  resizePalette, resolveLocale, rewriteNoteTag, savePalette, setLocale, t, tPlural, type ViewSettings,
} from 'tag-ontology/view';
import { importChanges, missingBroader, saveChanges } from './host/dictionary.ts';
import { ancestorsToExpand, coerceLayout, pruneExpanded, toggleExpandedList } from './host/graph-sync.ts';
import { paletteUpdates } from './host/palettes.ts';
import { ConfigError } from './host/project.ts';
import { readSettings, settingUpdates } from './host/settings.ts';
import { ensureDictionary, setUpProject } from './host/setup.ts';
import { documentFile, isWatched, noteInRoot, readSnapshot, type Snapshot, type Source } from './host/snapshot.ts';
import { mergeGraphState, sanitizeGraphState, type GraphMode, type GraphState, type GraphStatePatch } from './host/state.ts';
import { vt } from './i18n.ts';
import type { DatedNote, GraphHostMessage, GraphSettingsPatch, GraphWebviewMessage, HostMessage, WebviewMessage } from './messages.ts';

/** URI scheme of the read-only virtual documents that show connected-vault notes. */
const VAULT_SCHEME = 'tag-ontology-vault';
const GRAPH_STATE_KEY = 'tagOntology.graphState';

function rewriteProjectNotes(snapshot: Snapshot, from: string, to: string, paths: readonly string[]): number {
  let updated = 0;
  for (const rel of paths) {
    const file = documentFile(snapshot, rel);
    if (!file) continue;
    try {
      const before = readFileSync(file, 'utf8');
      const res = rewriteNoteTag(before, from, to);
      if (res.changed) {
        writeFileSync(file, res.text, 'utf8');
        updated++;
      }
    } catch {
      // Skip unreadable or vanished files without aborting the remaining notes.
    }
  }
  if (updated > 0) {
    void vscode.window.showInformationMessage(tPlural('sidebar.renameNotesUpdated', updated, { from, to }));
  }
  return updated;
}

/** Extension public API exposed from `activate` for integration and smoke tests. */
export interface Api {
  snapshot(): Snapshot | undefined;
  reload(): Promise<Snapshot | undefined>;
  webviewReady: Promise<void>;
  /** Handle a raw sidebar webview message as the webview would send it. For smoke tests. */
  receive(raw: unknown): Promise<void>;
  graphReady: Promise<void>;
  graphState(): GraphState;
  /** Handle a raw graph webview message as the graph webview would send it. For smoke tests. */
  receiveGraph(raw: unknown): Promise<void>;
}

let activeDebounce: ReturnType<typeof setTimeout> | undefined;

function clearDebounce(): void {
  if (activeDebounce !== undefined) {
    clearTimeout(activeDebounce);
    activeDebounce = undefined;
  }
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function showError(error: unknown): void {
  void vscode.window.showErrorMessage(`Tag Ontology: ${errorMessage(error)}`);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isChange(value: unknown): value is Change {
  if (!isRecord(value) || typeof value.kind !== 'string') {
    return false;
  }
  if (value.kind === 'delete') {
    return typeof value.tag === 'string';
  }
  if (value.kind === 'add') {
    return isRecord(value.draft);
  }
  if (value.kind === 'edit') {
    return typeof value.tag === 'string' && isRecord(value.draft);
  }
  return false;
}

function isGraphMode(value: unknown): value is GraphMode {
  return value === 'force' || value === 'mindmap' || value === 'tree' || value === 'tree-horizontal' || value === '3d' || value === 'explorer';
}

function isDatedNote(value: unknown): value is DatedNote {
  return isRecord(value) && typeof value.path === 'string' && typeof value.mtime === 'number' && Number.isFinite(value.mtime);
}

function isGroupsRecord(value: unknown): value is Record<string, DatedNote[]> {
  if (!isRecord(value)) return false;
  return Object.values(value).every(items => Array.isArray(items) && items.every(isDatedNote));
}

function asWebviewMessage(raw: unknown): WebviewMessage | null {
  if (!isRecord(raw) || typeof raw.type !== 'string') {
    return null;
  }
  switch (raw.type) {
    case 'ready':
    case 'create-dictionary':
    case 'fit-graph':
      return { type: raw.type };
    case 'import-concept':
      return typeof raw.tag === 'string' ? { type: 'import-concept', tag: raw.tag } : null;
    case 'show':
      return raw.source === 'project' || raw.source === 'vault' ? { type: 'show', source: raw.source } : null;
    case 'open-document':
      return (raw.source === 'project' || raw.source === 'vault') && typeof raw.path === 'string'
        ? { type: 'open-document', source: raw.source, path: raw.path }
        : null;
    case 'save-change':
      return isChange(raw.change) && isRecord(raw.base)
        ? { type: 'save-change', change: raw.change, base: raw.base as RawDictionary }
        : null;
    case 'open-graph':
      return raw.tag === undefined || typeof raw.tag === 'string'
        ? { type: 'open-graph', ...(raw.tag !== undefined && { tag: raw.tag }) }
        : null;
    case 'select-tag':
      return raw.tag === null || typeof raw.tag === 'string'
        ? { type: 'select-tag', tag: raw.tag }
        : null;
    case 'reveal-tag':
    case 'toggle-expand':
      return typeof raw.tag === 'string' ? { type: raw.type, tag: raw.tag } : null;
    case 'take-out-notes':
      return typeof raw.tag === 'string' && Array.isArray(raw.paths) && raw.paths.every((p): p is string => typeof p === 'string')
        ? { type: 'take-out-notes', tag: raw.tag, paths: raw.paths }
        : null;
    default:
      return null;
  }
}

function asGraphStatePatch(raw: Record<string, unknown>): GraphStatePatch {
  const patch: GraphStatePatch = {};
  if (isGraphMode(raw.layout)) {
    patch.layout = raw.layout;
  }
  if (Array.isArray(raw.expanded)) {
    patch.expanded = raw.expanded.filter((tag): tag is string => typeof tag === 'string');
  }
  if (typeof raw.showNotes === 'boolean') {
    patch.showNotes = raw.showNotes;
  }
  if (typeof raw.showRelated === 'boolean') {
    patch.showRelated = raw.showRelated;
  }
  if (isRecord(raw.filters)) {
    patch.filters = {
      ...(typeof raw.filters.search === 'string' && { search: raw.filters.search }),
      ...(typeof raw.filters.orphans === 'boolean' && { orphans: raw.filters.orphans }),
    };
  }
  if (isRecord(raw.display)) {
    patch.display = {
      ...(typeof raw.display.arrows === 'boolean' && { arrows: raw.display.arrows }),
      ...(typeof raw.display.textFadeThreshold === 'number' && { textFadeThreshold: raw.display.textFadeThreshold }),
      ...(typeof raw.display.nodeSize === 'number' && { nodeSize: raw.display.nodeSize }),
      ...(typeof raw.display.linkThickness === 'number' && { linkThickness: raw.display.linkThickness }),
      ...(typeof raw.display.perspectiveLabels === 'boolean' && { perspectiveLabels: raw.display.perspectiveLabels }),
      ...(typeof raw.display.labelSize === 'number' && { labelSize: raw.display.labelSize }),
    };
  }
  if (isRecord(raw.forces)) {
    patch.forces = {
      ...(typeof raw.forces.center === 'number' && { center: raw.forces.center }),
      ...(typeof raw.forces.repel === 'number' && { repel: raw.forces.repel }),
      ...(typeof raw.forces.link === 'number' && { link: raw.forces.link }),
      ...(typeof raw.forces.distance === 'number' && { distance: raw.forces.distance }),
      ...(typeof raw.forces.dragTension === 'boolean' && { dragTension: raw.forces.dragTension }),
    };
  }
  return patch;
}

const isOneOf = <T extends string>(value: unknown, choices: readonly T[]): value is T =>
  typeof value === 'string' && choices.includes(value as T);

function asGraphSettingsPatch(raw: Record<string, unknown>): GraphSettingsPatch {
  return {
    ...(isOneOf(raw.tagSizeMode, TAG_SIZE_MODES) && { tagSizeMode: raw.tagSizeMode }),
    ...(isOneOf(raw.tagSizeBasis, TAG_SIZE_BASES) && { tagSizeBasis: raw.tagSizeBasis }),
    ...(typeof raw.noteLinkSize === 'boolean' && { noteLinkSize: raw.noteLinkSize }),
    ...(isOneOf(raw.focusMode, FOCUS_MODES) && { focusMode: raw.focusMode }),
  };
}

function asGraphWebviewMessage(raw: unknown): GraphWebviewMessage | null {
  if (!isRecord(raw) || typeof raw.type !== 'string') {
    return null;
  }
  switch (raw.type) {
    case 'graph-ready':
    case 'open-check':
    case 'save-palette':
      return { type: raw.type };
    case 'save-state':
      return isRecord(raw.patch) ? { type: 'save-state', patch: asGraphStatePatch(raw.patch) } : null;
    case 'update-settings':
      return isRecord(raw.patch) ? { type: 'update-settings', patch: asGraphSettingsPatch(raw.patch) } : null;
    case 'mindmap-expanded':
      return Array.isArray(raw.expanded)
        ? { type: 'mindmap-expanded', expanded: raw.expanded.filter((tag): tag is string => typeof tag === 'string') }
        : null;
    case 'click-tag':
      return typeof raw.tag === 'string' && typeof raw.double === 'boolean'
        ? { type: 'click-tag', tag: raw.tag, double: raw.double }
        : null;
    case 'open-document':
      return (raw.source === 'project' || raw.source === 'vault') && typeof raw.path === 'string'
        ? { type: 'open-document', source: raw.source, path: raw.path }
        : null;
    case 'show-note':
      return typeof raw.path === 'string' ? { type: 'show-note', path: raw.path } : null;
    case 'show-group':
      return typeof raw.tag === 'string' && Array.isArray(raw.notes) && raw.notes.every(isDatedNote)
        ? { type: 'show-group', tag: raw.tag, notes: raw.notes }
        : null;
    case 'update-groups':
      return isGroupsRecord(raw.groups) ? { type: 'update-groups', groups: raw.groups } : null;
    case 'choose-palette':
      return typeof raw.key === 'string' ? { type: 'choose-palette', key: raw.key } : null;
    case 'set-palette-color':
      return typeof raw.depth === 'number' && Number.isInteger(raw.depth) && typeof raw.color === 'string'
        ? { type: 'set-palette-color', depth: raw.depth, color: raw.color }
        : null;
    case 'open-graph': {
      if (raw.layout !== undefined && !isGraphMode(raw.layout)) {
        return null;
      }
      if (raw.newTab !== undefined && typeof raw.newTab !== 'boolean') {
        return null;
      }
      return {
        type: 'open-graph',
        ...(raw.layout !== undefined && { layout: raw.layout }),
        ...(raw.newTab !== undefined && { newTab: raw.newTab }),
      };
    }
    default:
      return null;
  }
}

function tryOntology(snapshot: Snapshot | undefined): Ontology | undefined {
  if (!snapshot?.dictionary.exists || snapshot.raw === undefined) {
    return undefined;
  }
  try {
    return new Ontology(snapshot.raw, snapshot.documents);
  } catch {
    return undefined;
  }
}

function webviewHtml(
  webview: vscode.Webview,
  extensionUri: vscode.Uri,
  scriptFile = 'webview.js',
  styleFile = 'webview.css',
  bodyClass?: string,
): string {
  const scriptUri = webview.asWebviewUri(vscode.Uri.joinPath(extensionUri, 'dist', scriptFile));
  const styleUri = webview.asWebviewUri(vscode.Uri.joinPath(extensionUri, 'dist', styleFile));
  const isGraph = scriptFile === 'graph/graph.js';
  const imgSrc = isGraph ? ' img-src data:;' : '';
  const csp = `default-src 'none'; script-src ${webview.cspSource}; style-src ${webview.cspSource};${imgSrc}`;
  const bodyTag = bodyClass ? `<body class="${bodyClass}">` : '<body>';
  const scriptTag = isGraph
    ? `  <script type="module" src="${scriptUri.toString()}"></script>`
    : `  <script src="${scriptUri.toString()}"></script>`;
  return [
    '<!DOCTYPE html>',
    '<html lang="en">',
    '<head>',
    '  <meta charset="UTF-8">',
    `  <meta http-equiv="Content-Security-Policy" content="${csp}">`,
    '  <meta name="viewport" content="width=device-width, initial-scale=1.0">',
    `  <link rel="stylesheet" href="${styleUri.toString()}">`,
    '  <title>Tag Ontology</title>',
    '</head>',
    bodyTag,
    '  <div id="root"></div>',
    scriptTag,
    '</body>',
    '</html>',
  ].join('\n');
}

interface GraphSession {
  panel: vscode.WebviewPanel;
  ready: boolean;
  mode: GraphMode;
  mindmapExpanded: string[];
  explorerGroups: Record<string, DatedNote[]>;
}

const panelTitleFor = (mode: GraphMode): string =>
  mode === 'explorer' ? t('views.explorerTitle') : mode === '3d' ? t('views.graph3dTitle') : t('commands.openGraph');

/** Activate the Tag Ontology extension for the first open workspace folder. */
export function activate(context: vscode.ExtensionContext): Api {
  clearDebounce();

  const readConfig = () => {
    const config = vscode.workspace.getConfiguration('tagOntology');
    return readSettings(key => {
      if (key === 'focusMode') {
        const inspected = config.inspect<unknown>(key);
        return inspected?.workspaceFolderValue ?? inspected?.workspaceValue ?? inspected?.globalValue;
      }
      return config.get(key);
    });
  };
  let settings = readConfig();
  const applyLocale = (): void => {
    setLocale(resolveLocale(settings.language, vscode.env.language));
  };
  applyLocale();

  const initialGraphState = sanitizeGraphState(context.workspaceState.get(GRAPH_STATE_KEY));
  let graphState: GraphState = {
    ...initialGraphState,
    layout: coerceLayout(initialGraphState.layout, settings),
  };

  const configTargetFor = (config: vscode.WorkspaceConfiguration, key: string): vscode.ConfigurationTarget => {
    const inspected = config.inspect(key);
    if (inspected?.workspaceFolderValue !== undefined) return vscode.ConfigurationTarget.WorkspaceFolder;
    if (inspected?.workspaceValue !== undefined) return vscode.ConfigurationTarget.Workspace;
    return vscode.ConfigurationTarget.Global;
  };

  /** Write graph display settings updates to VS Code config; the configuration listener re-reads and syncs open views. */
  const writeSettingsPatch = async (patch: GraphSettingsPatch): Promise<void> => {
    const entries = Object.entries(settingUpdates(patch));
    if (entries.length === 0) return;
    const config = vscode.workspace.getConfiguration('tagOntology');
    try {
      for (const [key, value] of entries) {
        await config.update(key, value, configTargetFor(config, key));
      }
    } catch (error) {
      showError(error);
    }
  };

  /** Write a core palette change to the user settings; the configuration listener then re-reads and reposts them. */
  const writePalette = async (change: Partial<ViewSettings> | undefined, failure?: 'notice.deletePaletteFailed'): Promise<void> => {
    if (!change) return;
    const config = vscode.workspace.getConfiguration('tagOntology');
    try {
      for (const [key, value] of Object.entries(paletteUpdates(change))) {
        await config.update(key, value, vscode.ConfigurationTarget.Global);
      }
    } catch (error) {
      if (failure) void vscode.window.showErrorMessage(t(failure, { error: errorMessage(error) }));
      else showError(error);
    }
  };

  const folders = vscode.workspace.workspaceFolders ?? [];
  const folder = folders[0];
  if (folders.length > 1 && folder) {
    const item = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left);
    item.text = `$(info) ${vt('vscode.firstFolderOnly')}`;
    item.tooltip = vt('vscode.firstFolderTooltip', { name: folder.name });
    item.show();
    context.subscriptions.push(item);
  }

  let project: Snapshot | undefined;
  let vaultSnapshot: Snapshot | undefined;
  let shown: Source = 'project';
  let shownSnapshot: Snapshot | undefined;
  let selectedTag: string | null = null;

  let currentView: vscode.WebviewView | undefined;
  let viewReady = false;
  let resolveWebviewReady: (() => void) | undefined;
  const webviewReady = new Promise<void>(resolve => {
    resolveWebviewReady = resolve;
  });

  const graphPanels = new Set<GraphSession>();
  let activeGraph: GraphSession | undefined;
  let resolveGraphReady: (() => void) | undefined;
  const graphReady = new Promise<void>(resolve => {
    resolveGraphReady = resolve;
  });

  type PendingSidebarView =
    | { kind: 'tag'; tag: string }
    | { kind: 'check' }
    | { kind: 'note'; path: string }
    | { kind: 'group'; tag: string; notes: DatedNote[] };
  let pendingCenterTag: string | undefined;
  let pendingSidebarView: PendingSidebarView | undefined;

  // Counts saved replies, so a request that ends without one can still be answered.
  let savedPosts = 0;
  const postMessage = (message: HostMessage): void => {
    if (message.type === 'saved') {
      savedPosts += 1;
    }
    if (currentView && viewReady) {
      void Promise.resolve(currentView.webview.postMessage(message)).catch(() => undefined);
    }
  };

  const postToGraph = (session: GraphSession, message: GraphHostMessage): void => {
    if (session.ready) {
      void Promise.resolve(session.panel.webview.postMessage(message)).catch(() => undefined);
    }
  };

  const broadcastGraph = (message: GraphHostMessage): void => {
    for (const session of graphPanels) {
      postToGraph(session, message);
    }
  };

  const currentGraphSession = (): GraphSession | undefined =>
    activeGraph && graphPanels.has(activeGraph) ? activeGraph : [...graphPanels].find(s => s.panel.active) ?? [...graphPanels].at(-1);

  const postGraphStatus = (): void => {
    const current = currentGraphSession();
    postMessage({
      type: 'graph-status',
      open: graphPanels.size > 0,
      expanded: current?.mode === 'mindmap' ? current.mindmapExpanded : graphState.expanded,
      ...(current !== undefined && { mode: current.mode }),
    });
  };

  const postExplorerGroups = (): void => {
    const groups: Record<string, DatedNote[]> = {};
    for (const session of graphPanels) {
      if (session.mode === 'explorer' && session !== activeGraph) {
        Object.assign(groups, session.explorerGroups);
      }
    }
    if (activeGraph && graphPanels.has(activeGraph) && activeGraph.mode === 'explorer') {
      Object.assign(groups, activeGraph.explorerGroups);
    }
    postMessage({ type: 'update-groups', groups });
  };

  const updateGraphState = async (patch: GraphStatePatch, originSession?: GraphSession): Promise<void> => {
    const merged = mergeGraphState(graphState, patch);
    graphState = { ...merged, layout: coerceLayout(merged.layout, settings) };
    let groupsChanged = false;
    if (patch.layout !== undefined && originSession) {
      const wasExplorer = originSession.mode === 'explorer';
      originSession.mode = coerceLayout(patch.layout, settings);
      originSession.panel.title = panelTitleFor(originSession.mode);
      if (wasExplorer && originSession.mode !== 'explorer') {
        originSession.explorerGroups = {};
        groupsChanged = true;
      }
    }
    await context.workspaceState.update(GRAPH_STATE_KEY, graphState);
    for (const session of graphPanels) {
      postToGraph(session, { type: 'state', state: { ...graphState, layout: session.mode } });
    }
    if (groupsChanged) {
      postExplorerGroups();
    }
    postGraphStatus();
  };

  const postSettings = (): void => {
    const locale = getLocale();
    postMessage({ type: 'settings', settings, locale });
    broadcastGraph({ type: 'settings', settings, locale });
  };

  const postSnapshot = (reply = false): void => {
    if (shownSnapshot) {
      postMessage({ type: 'snapshot', snapshot: shownSnapshot, vault: project?.vault ?? null, ...reply && { reply } });
      broadcastGraph({ type: 'snapshot', snapshot: shownSnapshot, vault: project?.vault ?? null });
    }
  };

  const openDocument = async (source: Source, path: string): Promise<void> => {
    // Only paths listed in the visible snapshot open; anything else (../x.md, absolute, excluded) is refused.
    const visible = shownSnapshot?.source === source ? shownSnapshot : undefined;
    const file = visible ? documentFile(visible, path) : null;
    if (!file) {
      void vscode.window.showWarningMessage(t('notice.noteMissing'));
      return;
    }
    const uri = vscode.Uri.file(file);
    try {
      await vscode.window.showTextDocument(source === 'vault' ? uri.with({ scheme: VAULT_SCHEME }) : uri, {
        preview: true,
      });
    } catch (error) {
      void vscode.window.showErrorMessage(t('notice.openNoteFailed', { error: errorMessage(error) }));
    }
  };

  const revealSidebar = async (): Promise<void> => {
    if (!currentView || !currentView.visible) {
      await vscode.commands.executeCommand('tagOntology.sidebar.focus');
    }
  };

  const openGraphPanel = async (options?: { layout?: GraphMode; newTab?: boolean; revealTag?: string }): Promise<void> => {
    const existing = !options?.newTab ? currentGraphSession() : undefined;
    if (options?.layout && !options.newTab) {
      await updateGraphState({ layout: options.layout }, existing);
    }
    if (options?.revealTag) {
      selectedTag = options.revealTag;
      const model = tryOntology(shownSnapshot);
      if (model && model.entries.has(options.revealTag)) {
        const expanded = ancestorsToExpand(model, graphState.expanded, options.revealTag);
        if (expanded.length !== graphState.expanded.length || expanded.some((tag, i) => tag !== graphState.expanded[i])) {
          await updateGraphState({ expanded });
        }
      }
      pendingCenterTag = options.revealTag;
    }
    if (existing) {
      activeGraph = existing;
      existing.panel.reveal();
      if (existing.ready && options?.revealTag) {
        postToGraph(existing, { type: 'selection', tag: selectedTag });
        postToGraph(existing, { type: 'center-tag', tag: options.revealTag });
        pendingCenterTag = undefined;
      }
      postGraphStatus();
      return;
    }
    const mode = coerceLayout(options?.layout ?? graphState.layout, settings);
    const panel = vscode.window.createWebviewPanel(
      'tagOntology.graph',
      panelTitleFor(mode),
      vscode.ViewColumn.Active,
      {
        enableScripts: true,
        retainContextWhenHidden: true,
        localResourceRoots: [vscode.Uri.joinPath(context.extensionUri, 'dist')],
      },
    );
    panel.iconPath = vscode.Uri.joinPath(context.extensionUri, 'media', 'tags.svg');
    const session: GraphSession = { panel, ready: false, mode, mindmapExpanded: [], explorerGroups: {} };
    graphPanels.add(session);
    activeGraph = session;
    panel.webview.html = webviewHtml(panel.webview, context.extensionUri, 'graph/graph.js', 'graph.css', 'tag-ontology-graph-body');
    const listener = panel.webview.onDidReceiveMessage((raw: unknown) => {
      void handleGraphMessage(session, raw).catch(showError);
    });
    const viewStateListener = panel.onDidChangeViewState(event => {
      if (event.webviewPanel.active) {
        activeGraph = session;
        postGraphStatus();
        postExplorerGroups();
      }
    });
    panel.onDidDispose(() => {
      const hadExplorer = session.mode === 'explorer' || Object.keys(session.explorerGroups).length > 0;
      listener.dispose();
      viewStateListener.dispose();
      graphPanels.delete(session);
      if (activeGraph === session) {
        activeGraph = [...graphPanels].find(s => s.panel.active) ?? [...graphPanels].at(-1);
      }
      if (hadExplorer) {
        postExplorerGroups();
      }
      postGraphStatus();
    });
    postGraphStatus();
  };

  const reload = async (): Promise<Snapshot | undefined> => {
    if (!folder) {
      project = undefined;
      vaultSnapshot = undefined;
      shownSnapshot = undefined;
      return undefined;
    }
    return vscode.window.withProgress(
      { location: vscode.ProgressLocation.Window, title: vt('vscode.scanning') },
      async () => {
        const nextProject = readSnapshot(folder.uri.fsPath, 'project');
        let nextVault: Snapshot | undefined;
        if (shown === 'vault' && nextProject.vault) {
          nextVault = readSnapshot(nextProject.vault, 'vault');
        } else {
          shown = 'project';
        }
        project = nextProject;
        vaultSnapshot = nextVault;
        shownSnapshot = nextVault ?? nextProject;
        if (shown === 'project') {
          const model = tryOntology(nextProject);
          if (model) {
            const pruned = pruneExpanded(model, graphState.expanded);
            if (pruned.length !== graphState.expanded.length) {
              await updateGraphState({ expanded: pruned });
            }
          }
        }
        postSnapshot();
        return shownSnapshot;
      },
    );
  };

  const requireFolder = (): vscode.WorkspaceFolder | undefined => {
    if (!folder) {
      void vscode.window.showInformationMessage(vt('vscode.openFolder'));
      return undefined;
    }
    return folder;
  };

  // Creating the dictionary (the sidebar button, the command, or importing into a folder without one) sets up what the
  // folder lacks, as tow project init does, so TOW need not be installed; the notice says what appeared.
  const ensureProjectDictionary = (target: Snapshot): void => {
    if (target.dictionary.exists) {
      return;
    }
    const made = ensureDictionary(target.root, homedir(), target.vault, target.dictionary.file);
    if (made === 'project') {
      void vscode.window.showInformationMessage(vt('vscode.setUpDone'));
    } else if (made === 'dictionary') {
      void vscode.window.showInformationMessage(vt('vscode.dictionaryCreated', { path: target.dictionary.file }));
    }
  };

  const handleImportConcept = async (tag: string): Promise<void> => {
    if (!project || !project.vault) {
      void vscode.window.showErrorMessage(vt('vscode.noVault'));
      return;
    }
    const projectRaw: unknown = project.dictionary.exists ? project.raw : {};
    const dictionaryFile = project.dictionary.file;
    let targetVault: Snapshot;
    try {
      targetVault = vaultSnapshot ?? readSnapshot(project.vault, 'vault');
    } catch (error) {
      showError(error);
      return;
    }
    const vaultRaw: unknown = targetVault.raw;
    if (!isWellFormed(projectRaw) || !isWellFormed(vaultRaw)) {
      void vscode.window.showErrorMessage(vt('vscode.importNotWellFormed'));
      return;
    }

    const missing = missingBroader(projectRaw, vaultRaw, tag);
    let withBroader = false;
    if (missing.length > 0) {
      const withLabel = vt('vscode.importWithBroader');
      const choice = await vscode.window.showInformationMessage(
        vt('vscode.importBroaderTitle', { tag }),
        {
          modal: true,
          detail: vt('vscode.importBroaderDetail', { tags: missing.map(name => `#${name}`).join(', ') }),
        },
        withLabel,
        vt('vscode.importOnlyThis'),
      );
      if (choice === undefined) {
        return;
      }
      withBroader = choice === withLabel;
    }

    const planned = importChanges(projectRaw, vaultRaw, tag, withBroader);
    if (!planned.ok) {
      void vscode.window.showErrorMessage(planned.message);
      return;
    }
    ensureProjectDictionary(project);
    const result = saveChanges(dictionaryFile, planned.changes, projectRaw);
    postMessage({ type: 'saved', result, imported: tag });
    await reload();
  };

  const handleWebviewMessage = async (raw: unknown): Promise<void> => {
    const message = asWebviewMessage(raw);
    if (!message) {
      return;
    }
    switch (message.type) {
      case 'ready':
        viewReady = true;
        resolveWebviewReady?.();
        resolveWebviewReady = undefined;
        postSettings();
        postSnapshot();
        postGraphStatus();
        postExplorerGroups();
        if (pendingSidebarView) {
          const pending = pendingSidebarView;
          pendingSidebarView = undefined;
          if (pending.kind === 'check') {
            postMessage({ type: 'open-check' });
          } else if (pending.kind === 'tag') {
            postMessage({ type: 'select-tag', tag: pending.tag });
          } else if (pending.kind === 'note') {
            postMessage({ type: 'show-note', path: pending.path });
          } else {
            postMessage({ type: 'show-group', tag: pending.tag, notes: pending.notes });
          }
        }
        return;
      case 'save-change': {
        if (!project) {
          postMessage({ type: 'saved', result: { ok: false, reason: 'missing' } });
          return;
        }
        if (shown === 'vault') {
          postMessage({
            type: 'saved',
            result: { ok: false, reason: 'invalid', message: vt('vscode.cannotEditVault') },
          });
          return;
        }
        const result = saveChanges(project.dictionary.file, [message.change], message.base);
        postMessage({ type: 'saved', result });
        if (result.ok && message.rewriteNotes) {
          rewriteProjectNotes(project, message.rewriteNotes.from, message.rewriteNotes.to, message.rewriteNotes.paths);
        }
        if (result.ok && message.change.kind === 'edit' && message.change.tag !== message.change.draft.name) {
          const from = message.change.tag;
          const to = message.change.draft.name;
          if (selectedTag === from) {
            selectedTag = to;
          }
          for (const session of graphPanels) {
            session.mindmapExpanded = [...new Set(session.mindmapExpanded.map(tag => (tag === from ? to : tag)))];
          }
          graphState = {
            ...graphState,
            expanded: [...new Set(graphState.expanded.map(tag => (tag === from ? to : tag)))],
          };
          await context.workspaceState.update(GRAPH_STATE_KEY, graphState);
          broadcastGraph({ type: 'tag-renamed', from, to });
        }
        await reload();
        return;
      }
      case 'rewrite-notes': {
        if (!project || shown !== 'project') return;
        rewriteProjectNotes(project, message.from, message.to, message.paths);
        await reload();
        return;
      }
      // The webview turns its button off until a reply. Some paths end with no reply (an error), so those get a fresh snapshot.
      case 'create-dictionary':
        try {
          await vscode.commands.executeCommand('tagOntology.createDictionary');
        } finally {
          postSnapshot();
        }
        return;
      case 'import-concept': {
        const before = savedPosts;
        try {
          await handleImportConcept(message.tag);
        } finally {
          if (savedPosts === before) {
            postSnapshot(true);
          }
        }
        return;
      }
      case 'show': {
        // A failed read keeps what was on screen, so `shown` goes back with it.
        const before = shown;
        shown = message.source;
        try {
          await reload();
        } catch (error) {
          shown = before;
          // The webview already shows the new source as pressed; this snapshot puts it back.
          postSnapshot();
          throw error;
        }
        return;
      }
      case 'open-document':
        await openDocument(message.source, message.path);
        return;
      case 'open-graph':
        await openGraphPanel({ ...(message.tag !== undefined && { revealTag: message.tag }) });
        return;
      case 'select-tag':
        selectedTag = message.tag;
        broadcastGraph({ type: 'selection', tag: selectedTag });
        return;
      case 'reveal-tag': {
        selectedTag = message.tag;
        const model = tryOntology(shownSnapshot);
        if (model && model.entries.has(message.tag)) {
          const expanded = ancestorsToExpand(model, graphState.expanded, message.tag);
          if (expanded.length !== graphState.expanded.length || expanded.some((tag, i) => tag !== graphState.expanded[i])) {
            await updateGraphState({ expanded });
          }
        }
        broadcastGraph({ type: 'selection', tag: selectedTag });
        broadcastGraph({ type: 'center-tag', tag: message.tag });
        return;
      }
      case 'toggle-expand': {
        const current = currentGraphSession();
        if (current?.mode === 'mindmap') {
          postToGraph(current, { type: 'toggle-expand', tag: message.tag });
        } else {
          await updateGraphState({ expanded: toggleExpandedList(graphState.expanded, message.tag) });
        }
        return;
      }
      case 'fit-graph':
        broadcastGraph({ type: 'fit' });
        return;
      case 'take-out-notes': {
        const current = currentGraphSession();
        const target =
          (current?.mode === 'explorer' && Object.hasOwn(current.explorerGroups, message.tag) ? current : undefined) ??
          [...graphPanels].find(s => s.mode === 'explorer' && Object.hasOwn(s.explorerGroups, message.tag)) ??
          [...graphPanels].find(s => s.mode === 'explorer');
        if (target) {
          postToGraph(target, { type: 'take-out-notes', tag: message.tag, paths: message.paths });
        }
        return;
      }
    }
  };

  const handleGraphMessage = async (session: GraphSession | undefined, raw: unknown): Promise<void> => {
    const message = asGraphWebviewMessage(raw);
    if (!message) {
      return;
    }
    switch (message.type) {
      case 'graph-ready':
        if (session) {
          session.ready = true;
          activeGraph = session;
          resolveGraphReady?.();
          resolveGraphReady = undefined;
          postToGraph(session, { type: 'settings', settings, locale: getLocale() });
          if (shownSnapshot) {
            postToGraph(session, { type: 'snapshot', snapshot: shownSnapshot, vault: project?.vault ?? null });
          }
          postToGraph(session, { type: 'state', state: { ...graphState, layout: session.mode } });
          postToGraph(session, { type: 'selection', tag: selectedTag });
          if (pendingCenterTag !== undefined) {
            const tag = pendingCenterTag;
            pendingCenterTag = undefined;
            postToGraph(session, { type: 'center-tag', tag });
          }
          postGraphStatus();
        }
        return;
      case 'save-state':
        if (session) {
          activeGraph = session;
        }
        await updateGraphState(message.patch, session);
        return;
      case 'update-settings':
        if (session) {
          activeGraph = session;
        }
        await writeSettingsPatch(message.patch);
        return;
      case 'mindmap-expanded':
        if (session) {
          activeGraph = session;
          session.mindmapExpanded = [...new Set(message.expanded)];
          postGraphStatus();
        }
        return;
      case 'click-tag':
        if (session) activeGraph = session;
        selectedTag = message.tag;
        if (message.double) {
          await updateGraphState({ expanded: toggleExpandedList(graphState.expanded, message.tag) });
        }
        broadcastGraph({ type: 'selection', tag: selectedTag });
        if (viewReady) {
          postMessage({ type: 'select-tag', tag: message.tag });
        } else {
          pendingSidebarView = { kind: 'tag', tag: message.tag };
        }
        await revealSidebar();
        return;
      case 'open-document':
        if (session) activeGraph = session;
        await openDocument(message.source, message.path);
        return;
      case 'open-check':
        if (session) activeGraph = session;
        if (viewReady) {
          postMessage({ type: 'open-check' });
        } else {
          pendingSidebarView = { kind: 'check' };
        }
        await revealSidebar();
        return;
      case 'show-note':
        if (session) activeGraph = session;
        if (viewReady) {
          postMessage({ type: 'show-note', path: message.path });
        } else {
          pendingSidebarView = { kind: 'note', path: message.path };
        }
        await revealSidebar();
        return;
      case 'show-group':
        if (session) {
          activeGraph = session;
          session.explorerGroups[message.tag] = message.notes;
          postExplorerGroups();
        }
        if (viewReady) {
          postMessage({ type: 'show-group', tag: message.tag, notes: message.notes });
        } else {
          pendingSidebarView = { kind: 'group', tag: message.tag, notes: message.notes };
        }
        await revealSidebar();
        return;
      case 'update-groups':
        if (session) {
          activeGraph = session;
          session.explorerGroups = message.groups;
          postExplorerGroups();
        }
        return;
      case 'choose-palette':
        await writePalette(choosePalette(settings, message.key));
        return;
      case 'set-palette-color': {
        const trimmed = message.color.trim();
        const next = [...settings.hierarchyPalette];
        if (/^#[0-9a-f]{6}$/i.test(trimmed) && message.depth >= 0 && message.depth < next.length && next[message.depth] !== trimmed) {
          next[message.depth] = trimmed;
          await writePalette(editPalette(settings, next));
        }
        return;
      }
      case 'save-palette':
        await vscode.commands.executeCommand('tagOntology.savePaletteAs');
        return;
      case 'open-graph':
        await openGraphPanel({
          ...(message.layout !== undefined && { layout: message.layout }),
          ...(message.newTab !== undefined && { newTab: message.newTab }),
        });
        return;
    }
  };

  const provider: vscode.WebviewViewProvider = {
    resolveWebviewView(webviewView) {
      currentView = webviewView;
      viewReady = false;
      webviewView.webview.options = {
        enableScripts: true,
        localResourceRoots: [vscode.Uri.joinPath(context.extensionUri, 'dist')],
      };
      webviewView.webview.html = webviewHtml(webviewView.webview, context.extensionUri);

      const messageListener = webviewView.webview.onDidReceiveMessage((raw: unknown) => {
        void handleWebviewMessage(raw).catch(showError);
      });
      webviewView.onDidDispose(() => {
        messageListener.dispose();
        if (currentView === webviewView) {
          currentView = undefined;
          viewReady = false;
        }
      });
    },
  };

  const ensureProject = async (): Promise<Snapshot | undefined> => {
    if (!project) {
      await reload();
    }
    return project;
  };

  const reloadInBackground = (): void => {
    void reload().catch(showError);
  };

  context.subscriptions.push(
    // ponytail: the sidebar keeps its webview alive while hidden so history and an open form survive; drop this and restore from vscode.getState() if memory use matters.
    vscode.window.registerWebviewViewProvider('tagOntology.sidebar', provider, {
      webviewOptions: { retainContextWhenHidden: true },
    }),
    vscode.workspace.registerTextDocumentContentProvider(VAULT_SCHEME, {
      provideTextDocumentContent(uri) {
        // The open-document check covers the listed notes; this one stops other URIs, and symlinks pointing out of the vault, from reading files outside it.
        let real: string | null = null;
        try {
          real = realpathSync(uri.with({ scheme: 'file' }).fsPath);
        } catch {
          // A missing or unreadable file is reported as a missing note below.
        }
        if (real === null || !project?.vault || noteInRoot(project.vault, real) === null) {
          throw new Error(t('notice.noteMissing'));
        }
        return readFileSync(real, 'utf8');
      },
    }),
    vscode.workspace.onDidChangeConfiguration(event => {
      if (!event.affectsConfiguration('tagOntology')) {
        return;
      }
      settings = readConfig();
      applyLocale();
      const nextLayout = coerceLayout(graphState.layout, settings);
      let modeChanged = nextLayout !== graphState.layout;
      let groupsChanged = false;
      for (const session of graphPanels) {
        const coerced = coerceLayout(session.mode, settings);
        if (coerced !== session.mode) {
          if (session.mode === 'explorer') {
            session.explorerGroups = {};
            groupsChanged = true;
          }
          session.mode = coerced;
          modeChanged = true;
        }
        session.panel.title = panelTitleFor(session.mode);
      }
      if (groupsChanged) {
        postExplorerGroups();
      }
      if (modeChanged) {
        void updateGraphState({ layout: nextLayout });
      }
      postSettings();
    }),
    vscode.commands.registerCommand('tagOntology.openGraph', async () => {
      await openGraphPanel();
    }),
    vscode.commands.registerCommand('tagOntology.open3dGraph', async () => {
      if (!settings.enable3d) return;
      await openGraphPanel({ layout: '3d' });
    }),
    vscode.commands.registerCommand('tagOntology.openExplorer', async () => {
      if (!settings.enableExplorer) return;
      await openGraphPanel({ layout: 'explorer' });
    }),
    vscode.commands.registerCommand('tagOntology.choosePalette', async () => {
      const current = paletteSelection(settings);
      const items = paletteGroups(settings).filter(group => group.options.length).flatMap(group => [
        { label: group.label, kind: vscode.QuickPickItemKind.Separator },
        ...group.options.map(option => ({ label: option.value === current ? `$(check) ${option.label}` : option.label, key: option.value })),
      ]);
      const picked = await vscode.window.showQuickPick(items, { placeHolder: t('settings.colors.palette.desc') });
      if (picked && 'key' in picked && picked.key !== paletteSelection(settings)) {
        await writePalette(choosePalette(settings, picked.key));
      }
    }),
    vscode.commands.registerCommand('tagOntology.addPaletteLevel', () => writePalette(resizePalette(settings, 1))),
    vscode.commands.registerCommand('tagOntology.removePaletteLevel', () => writePalette(resizePalette(settings, -1))),
    vscode.commands.registerCommand('tagOntology.setPaletteColor', async () => {
      const palette = settings.hierarchyPalette;
      const level = await vscode.window.showQuickPick(palette.map((color, index) => ({
        label: index === 0 ? t('settings.colors.depthRoot') : t('settings.colors.depthLevel', { index }), description: color, index,
      })), { placeHolder: t('settings.colors.levelColors.name') });
      if (!level) return;
      const color = await vscode.window.showInputBox({
        prompt: level.label, value: level.description,
        validateInput: value => /^#[0-9a-f]{6}$/i.test(value.trim()) ? undefined : vt('vscode.invalidColor'),
      });
      // Re-read: the settings may have changed while the input box was open (same checks as the plugin's setPaletteColor).
      const next = [...settings.hierarchyPalette];
      const trimmed = color?.trim();
      if (!trimmed || !/^#[0-9a-f]{6}$/i.test(trimmed) || level.index >= next.length || next[level.index] === trimmed) return;
      next[level.index] = trimmed;
      await writePalette(editPalette(settings, next));
    }),
    vscode.commands.registerCommand('tagOntology.savePaletteAs', async () => {
      const name = await vscode.window.showInputBox({
        title: t('palettes.saveTitle'), prompt: t('palettes.nameLabel'), placeHolder: t('palettes.namePlaceholder'),
        validateInput: value => {
          try {
            savePalette(settings, value);
            return undefined;
          } catch (error) {
            if (error instanceof PaletteValidationError) return t(error.code === 'invalid-name' ? 'palettes.errInvalidName' : 'palettes.errDuplicateName');
            throw error;
          }
        },
      });
      if (name === undefined) return;
      let change: ReturnType<typeof savePalette>;
      try {
        change = savePalette(settings, name);
      } catch (error) {
        if (error instanceof PaletteValidationError) {
          void vscode.window.showErrorMessage(t(error.code === 'invalid-name' ? 'palettes.errInvalidName' : 'palettes.errDuplicateName'));
          return;
        }
        throw error;
      }
      await writePalette(change);
    }),
    vscode.commands.registerCommand('tagOntology.managePalettes', async () => {
      if (!settings.savedHierarchyPalettes.length) {
        void vscode.window.showInformationMessage(t('palettes.empty'));
        return;
      }
      const picked = await vscode.window.showQuickPick(settings.savedHierarchyPalettes.map(palette => ({
        label: palette.name, description: tPlural('palettes.levelsCount', palette.colors.length),
      })), { title: t('palettes.myPalettes') });
      if (!picked) return;
      const active = paletteSelection(settings) === 'saved:' + picked.label;
      const button = t('palettes.deleteButton');
      const answer = await vscode.window.showWarningMessage(t('palettes.deleteTitle', { name: picked.label }),
        { modal: true, detail: t(active ? 'palettes.deleteDescActive' : 'palettes.deleteDescInactive') }, button);
      if (answer === button) await writePalette(deletePalette(settings, picked.label), 'notice.deletePaletteFailed');
    }),
    vscode.commands.registerCommand('tagOntology.reload', async () => {
      if (!requireFolder()) {
        return;
      }
      await reload();
    }),
    vscode.commands.registerCommand('tagOntology.setUpProject', async () => {
      const target = requireFolder();
      if (!target) {
        return;
      }
      const currentProject = await ensureProject();
      try {
        setUpProject(target.uri.fsPath, homedir(), currentProject?.vault ?? null);
      } catch (error) {
        if (error instanceof ConfigError) {
          void vscode.window.showErrorMessage(error.message);
          return;
        }
        throw error;
      }
      await reload();
    }),
    vscode.commands.registerCommand('tagOntology.createDictionary', async () => {
      const target = requireFolder();
      if (!target) {
        return;
      }
      const currentProject = await ensureProject();
      if (!currentProject) {
        return;
      }
      if (currentProject.dictionary.exists) {
        void vscode.window.showInformationMessage(vt('vscode.dictionaryExists', { path: currentProject.dictionary.file }));
        return;
      }
      ensureProjectDictionary(currentProject);
      await reload();
    }),
    { dispose: clearDebounce },
    {
      dispose() {
        for (const session of graphPanels) {
          session.panel.dispose();
        }
        graphPanels.clear();
      },
    },
  );

  if (folder) {
    // ponytail: a connected vault outside the folder is not watched; it reloads on Reload or when switching views. Watch it if users edit the vault while VS Code is open.
    const watcher = vscode.workspace.createFileSystemWatcher(new vscode.RelativePattern(folder, '**/*.{md,json}'));
    const scheduleReload = (uri: vscode.Uri): void => {
      if (!project) {
        return;
      }
      const relPath = relative(folder.uri.fsPath, uri.fsPath).split(sep).join('/');
      if (!isWatched(relPath, project)) {
        return;
      }
      clearDebounce();
      activeDebounce = setTimeout(() => {
        activeDebounce = undefined;
        reloadInBackground();
      }, 300);
    };
    context.subscriptions.push(
      watcher,
      watcher.onDidCreate(scheduleReload),
      watcher.onDidChange(scheduleReload),
      watcher.onDidDelete(scheduleReload),
    );
  }

  reloadInBackground();

  return {
    snapshot: () => shownSnapshot,
    reload,
    webviewReady,
    receive: raw => handleWebviewMessage(raw),
    graphReady,
    graphState: () => graphState,
    receiveGraph: raw => handleGraphMessage([...graphPanels][0], raw),
  };
}

/** Clean up any pending reload timer when the extension deactivates. */
export function deactivate(): void {
  clearDebounce();
}
