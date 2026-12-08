import { readFileSync, realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { relative, sep } from 'node:path';
import * as vscode from 'vscode';
import { isWellFormed, type Change, type RawDictionary } from 'tag-ontology';
import {
  choosePalette, deletePalette, editPalette, getLocale, paletteGroups, paletteSelection, PaletteValidationError,
  resizePalette, resolveLocale, savePalette, setLocale, t, tPlural, type ViewSettings,
} from 'tag-ontology/view';
import { createDictionary, importChanges, missingBroader, saveChanges } from './host/dictionary.ts';
import { paletteUpdates } from './host/palettes.ts';
import { ConfigError } from './host/project.ts';
import { readSettings } from './host/settings.ts';
import { setUpProject } from './host/setup.ts';
import { documentFile, isWatched, noteInRoot, readSnapshot, type Snapshot, type Source } from './host/snapshot.ts';
import { vt } from './i18n.ts';
import type { HostMessage, WebviewMessage } from './messages.ts';

/** URI scheme of the read-only virtual documents that show connected-vault notes. */
const VAULT_SCHEME = 'tag-ontology-vault';

/** Extension public API exposed from `activate` for integration and smoke tests. */
export interface Api {
  snapshot(): Snapshot | undefined;
  reload(): Promise<Snapshot | undefined>;
  webviewReady: Promise<void>;
  /** Handle a raw webview message as the webview would send it. For smoke tests. */
  receive(raw: unknown): Promise<void>;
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

function asWebviewMessage(raw: unknown): WebviewMessage | null {
  if (!isRecord(raw) || typeof raw.type !== 'string') {
    return null;
  }
  switch (raw.type) {
    case 'ready':
    case 'create-dictionary':
    case 'set-up-project':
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
    default:
      return null;
  }
}

function webviewHtml(webview: vscode.Webview, extensionUri: vscode.Uri): string {
  const scriptUri = webview.asWebviewUri(vscode.Uri.joinPath(extensionUri, 'dist', 'webview.js'));
  const styleUri = webview.asWebviewUri(vscode.Uri.joinPath(extensionUri, 'dist', 'webview.css'));
  const csp = `default-src 'none'; script-src ${webview.cspSource}; style-src ${webview.cspSource};`;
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
    '<body>',
    '  <div id="root"></div>',
    `  <script src="${scriptUri.toString()}"></script>`,
    '</body>',
    '</html>',
  ].join('\n');
}

/** Activate the Tag Ontology extension for the first open workspace folder. */
export function activate(context: vscode.ExtensionContext): Api {
  clearDebounce();

  const readConfig = () => readSettings(key => vscode.workspace.getConfiguration('tagOntology').get(key));
  let settings = readConfig();
  const applyLocale = (): void => {
    setLocale(resolveLocale(settings.language, vscode.env.language));
  };
  applyLocale();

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

  let currentView: vscode.WebviewView | undefined;
  let viewReady = false;
  let resolveWebviewReady: (() => void) | undefined;
  const webviewReady = new Promise<void>(resolve => {
    resolveWebviewReady = resolve;
  });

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

  const postSettings = (): void => {
    postMessage({ type: 'settings', settings, locale: getLocale() });
  };

  const postSnapshot = (reply = false): void => {
    if (shownSnapshot) {
      postMessage({ type: 'snapshot', snapshot: shownSnapshot, vault: project?.vault ?? null, ...reply && { reply } });
    }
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
      () => {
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
        postSnapshot();
        return Promise.resolve(shownSnapshot);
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

  const handleImportConcept = async (tag: string): Promise<void> => {
    if (!project || !project.vault) {
      void vscode.window.showErrorMessage(vt('vscode.noVault'));
      return;
    }
    const projectRaw: unknown = project.raw;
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
        await reload();
        return;
      }
      // The webview turns its button off until a reply. Some paths end with no reply (a cancelled prompt, an error),
      // so those get a fresh snapshot.
      case 'create-dictionary':
        try {
          await vscode.commands.executeCommand('tagOntology.createDictionary');
        } finally {
          postSnapshot();
        }
        return;
      case 'set-up-project':
        await vscode.commands.executeCommand('tagOntology.setUpProject');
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
      case 'open-document': {
        // Only paths listed in the visible snapshot open; anything else (../x.md, absolute, excluded) is refused.
        const visible = shownSnapshot?.source === message.source ? shownSnapshot : undefined;
        const file = visible ? documentFile(visible, message.path) : null;
        if (!file) {
          void vscode.window.showWarningMessage(t('notice.noteMissing'));
          return;
        }
        const uri = vscode.Uri.file(file);
        try {
          await vscode.window.showTextDocument(message.source === 'vault' ? uri.with({ scheme: VAULT_SCHEME }) : uri, {
            preview: true,
          });
        } catch (error) {
          void vscode.window.showErrorMessage(t('notice.openNoteFailed', { error: errorMessage(error) }));
        }
        return;
      }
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
      postSettings();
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
      try {
        createDictionary(currentProject.dictionary.file);
      } catch (error) {
        if (error instanceof Error && 'code' in error && error.code === 'EEXIST') {
          void vscode.window.showInformationMessage(
            vt('vscode.dictionaryExists', { path: currentProject.dictionary.file }),
          );
          await reload();
          return;
        }
        throw error;
      }
      await reload();
    }),
    { dispose: clearDebounce },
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
  };
}

/** Clean up any pending reload timer when the extension deactivates. */
export function deactivate(): void {
  clearDebounce();
}
