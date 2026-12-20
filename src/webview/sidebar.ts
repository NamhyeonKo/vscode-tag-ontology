import { changedFields, deletionPreview, draftOf, emptyDraft, normalizeName, type Ontology, type RawDictionary } from 'tag-ontology';
import { TAKE_OUT, relativeTime, t, tPlural, type StringMessageKey, type ViewSettings } from 'tag-ontology/view';
import { vt } from '../i18n.ts';
import type { DatedNote, GraphMode, SaveResult, Snapshot, Source, WebviewMessage } from '../messages.ts';
import { el } from './dom.ts';
import { deleteLines, nameProblem, savedOutcome, toChange, typed, type Mode } from './draft.ts';
import { drawConfirm, drawForm } from './form.ts';
import { START, current, dropTag, go, renameTag, step, type History, type PanelView } from './history.ts';
import { buildIconSvg, iconButton, setButtonIcon, type IconName } from './icons.ts';
import { checkSections, letterGroups, loadModel, navState, searchSuggestions, tagColor, type Button, type GraphButtonMode, type Loaded } from './model.ts';
import { attachSuggest, isSubmitKey } from '@tag-ontology/ui/controls';

/** `file` relative to `root` when it lies inside it. */
const relativePath = (root: string, file: string) =>
  file.startsWith(root) && /[\\/]/.test(file.charAt(root.length)) ? file.slice(root.length + 1) : file;

/** The dictionary panel: obsidian-tag-ontology's sidebar (native.ts) over a snapshot the host sends. */
export class Sidebar {
  private settings?: ViewSettings;
  private snapshot?: Snapshot;
  private vault: string | null = null;
  private loaded?: Loaded;
  // In memory only, as in the plugin: a reopened view starts at home.
  private history: History = START;
  private closedDetails = new Set<string>();
  private panelKey?: string | undefined;
  // Off until the host answers: a snapshot for creating; a saved import or a reply snapshot for importing.
  private creating = false;
  private importing = false;
  private graphOpen = false;
  private graphMode?: GraphMode | undefined;
  private expanded = new Set<string>();
  private explorerGroups: Record<string, DatedNote[]> = {};
  private groupState?: { key: string; query: string; checked: Set<string> } | undefined;
  private lastGraphIcon?: IconName;
  private mode?: Mode | undefined;
  // A save or delete the host has not answered yet.
  private pending?: { kind: 'save'; from: string; to: string; then?: () => void } | { kind: 'delete'; tag: string; parent?: string } | undefined;
  // Why the last save did not go through, shown in the form.
  private formNotice?: string | undefined;
  // What the unsaved-changes prompt's Save goes on to, once the saved dictionary is back: a form it opens starts from that.
  private afterReload?: (() => void) | undefined;
  private readonly switcher: HTMLElement;
  private readonly readOnly: HTMLElement;
  private readonly nav: Record<'back' | 'forward' | 'home' | 'check' | 'add' | 'edit' | 'graph', HTMLButtonElement>;
  private readonly labels: [HTMLElement, StringMessageKey][] = [];
  private readonly search: HTMLInputElement;
  private readonly notice: HTMLElement;
  private readonly panel: HTMLElement;
  private readonly graphBar: HTMLElement;
  private readonly openGraphLabel: HTMLElement;

  constructor(root: HTMLElement, private readonly post: (message: WebviewMessage) => void) {
    root.classList.add('tag-ontology-sidebar');
    this.switcher = el(root, 'div', { cls: 'tag-ontology-switch', attrs: { role: 'group' } });
    this.readOnly = el(root, 'p', { cls: 'tag-ontology-muted' });
    const bar = el(root, 'div', { cls: 'tag-ontology-nav' });
    const button = (name: IconName, key: StringMessageKey, action: () => void) => {
      const made = iconButton(bar, name, t(key), () => { if (!made.disabled) action(); });
      this.labels.push([made, key]);
      return made;
    };
    const back = button('arrow-left', 'sidebar.back', () => { this.navigate(h => step(h, -1)); });
    const forward = button('arrow-right', 'sidebar.forward', () => { this.navigate(h => step(h, 1)); });
    const home = button('home', 'sidebar.home', () => {
      this.navigate(h => go(h, { kind: 'home' }), () => {
        this.post({ type: 'select-tag', tag: null });
        this.post({ type: 'fit-graph' });
      });
    });
    el(bar, 'div', { cls: 'tag-ontology-spacer' });
    const check = button('list-checks', 'graph.dictionaryCheck', () => {
      this.navigate(h => current(h).kind === 'check' ? step(h, -1) : go(h, { kind: 'check' }));
    });
    const add = button('plus', 'sidebar.newTag', () => { if (this.mode?.kind === 'new') this.cancel(); else this.leave(() => { this.startNew(); }); });
    const edit = button('pencil', 'sidebar.editTag', () => { if (this.mode?.kind === 'edit') this.cancel(); else this.leave(() => { this.startEdit(); }); });
    const graph = iconButton(bar, 'share-2', t('sidebar.openGraph'), () => { if (!graph.disabled) this.clickGraphButton(); });
    this.nav = { back, forward, home, check, add, edit, graph };

    this.search = el(root, 'input', { attrs: { type: 'search' } });
    attachSuggest(this.search, query => this.loaded?.model ? searchSuggestions(this.loaded.model, query) : [], tag => { this.reveal(tag); });
    this.search.addEventListener('keydown', event => {
      // An open list handles Enter first; this covers a closed one (e.g. after Escape).
      if (!isSubmitKey(event) || !this.search.value.trim()) return;
      const [first] = this.loaded?.model ? searchSuggestions(this.loaded.model, this.search.value) : [];
      if (!first) { this.setNotice(t('notice.noMatchingTag')); return; }
      this.search.value = '';
      this.reveal(first.tag);
    });
    this.notice = el(root, 'p', { cls: 'tag-ontology-notice' });
    this.notice.hidden = true;
    this.panel = el(root, 'div', { cls: 'tag-ontology-panel' });
    this.graphBar = el(root, 'div', { cls: 'tag-ontology-graph-bar' });
    this.graphBar.hidden = true;
    const openGraphBtn = el(this.graphBar, 'button', {
      cls: 'tag-ontology-open-graph',
      attrs: { type: 'button' },
    });
    openGraphBtn.append(buildIconSvg('share-2'));
    this.openGraphLabel = el(openGraphBtn, 'span', { text: t('sidebar.openGraph') });
    openGraphBtn.addEventListener('click', () => {
      this.post({ type: 'open-graph' });
    });
  }

  setSettings(settings: ViewSettings): void {
    this.settings = settings;
    this.render();
  }

  setSnapshot(snapshot: Snapshot, vault: string | null, reply = false): void {
    const loaded = loadModel(snapshot, this.loaded);
    if (loaded.key !== this.loaded?.key) {
      this.history = START;
      this.closedDetails.clear();
      this.explorerGroups = {};
      this.groupState = undefined;
      this.setNotice();
    }
    this.loaded = loaded;
    this.snapshot = snapshot;
    this.vault = vault;
    this.creating = false;
    // A refresh can arrive while the host's modal is open; only its answer turns the import button back on.
    if (reply) this.importing = false;
    // An open form is never rebuilt by a refresh: that would drop what is being typed.
    if (this.mode) { this.drawSwitch(snapshot.source); this.syncNav(snapshot.source, loaded); return; }
    this.render();
    const then = this.afterReload;
    this.afterReload = undefined;
    then?.();
  }

  setGraphStatus(open: boolean, expanded: string[], mode?: GraphMode): void {
    this.graphOpen = open;
    this.graphMode = open ? mode : undefined;
    this.expanded = new Set(expanded);
    if (this.snapshot && this.loaded) this.syncNav(this.snapshot.source, this.loaded);
  }

  selectFromGraph(tag: string): void {
    this.leave(() => {
      if (!this.loaded?.model?.entries.has(tag)) return;
      this.history = go(this.history, { kind: 'tag', tag });
      this.closedDetails.clear();
      this.setNotice();
      this.render();
    });
  }

  showNoteFromGraph(path: string): void {
    this.leave(() => {
      if (!this.snapshot?.documents.some(doc => doc.path === path)) return;
      this.history = go(this.history, { kind: 'note', path });
      this.closedDetails.clear();
      this.setNotice();
      this.render();
    });
  }

  showGroupFromGraph(tag: string, notes: DatedNote[]): void {
    this.leave(() => {
      this.explorerGroups[tag] = notes;
      this.history = go(this.history, { kind: 'group', tag });
      this.closedDetails.clear();
      this.setNotice();
      this.render();
    });
  }

  updateGroups(groups: Record<string, DatedNote[]>): void {
    this.explorerGroups = groups;
    if (!this.mode && current(this.history).kind === 'group') {
      this.render();
    }
  }

  openCheckFromGraph(): void {
    this.leave(() => {
      this.history = go(this.history, { kind: 'check' });
      this.closedDetails.clear();
      this.setNotice();
      this.render();
    });
  }

  saved(result: SaveResult, imported?: string): void {
    const file = this.snapshot?.dictionary.file ?? '';
    // An import answers its own button and has nothing to do with a form's save.
    if (imported !== undefined) {
      this.importing = false;
      this.setNotice(result.ok ? vt('vscode.imported', { tag: imported }) : savedOutcome(result, file).notice);
      this.render();
      return;
    }
    const pending = this.pending;
    if (!pending) return;
    this.pending = undefined;
    const outcome = savedOutcome(result, file);
    if (!outcome.close) {
      this.formNotice = outcome.notice;
      this.drawForm(false);
      return;
    }
    this.mode = undefined;
    this.formNotice = undefined;
    if (pending.kind === 'save') {
      if (pending.from !== pending.to) this.history = renameTag(this.history, pending.from, pending.to);
      this.history = go(this.history, { kind: 'tag', tag: pending.to });
    } else {
      this.history = go(dropTag(this.history, pending.tag), pending.parent !== undefined ? { kind: 'tag', tag: pending.parent } : { kind: 'home' });
    }
    this.closedDetails.clear();
    this.render();
    const view = current(this.history);
    this.post({ type: 'select-tag', tag: view.kind === 'tag' ? view.tag : null });
    if (pending.kind === 'save') this.afterReload = pending.then;
  }

  // Forms start from the last dictionary that loaded, and never over the vault, a missing file or a broken one.
  private formBase(): RawDictionary | undefined {
    const snapshot = this.snapshot, loaded = this.loaded;
    if (snapshot?.source !== 'project' || !loaded?.model || loaded.missing || loaded.error !== undefined) return undefined;
    // A model loaded, so the raw dictionary has its shape.
    return structuredClone(snapshot.raw) as RawDictionary;
  }

  private startNew(initialName?: string) {
    const base = this.formBase();
    if (!base) return;
    // A continuation queued by an earlier prompt never outlives a new form.
    this.afterReload = undefined;
    const draft = emptyDraft();
    if (initialName) draft.name = normalizeName(initialName);
    this.mode = { kind: 'new', base, draft };
    this.formNotice = undefined;
    this.drawForm();
  }

  private startEdit() {
    const view = current(this.history), base = this.formBase();
    if (view.kind !== 'tag' || !base || !Object.hasOwn(base, view.tag)) return;
    // A continuation queued by an earlier prompt never outlives a new form.
    this.afterReload = undefined;
    this.mode = { kind: 'edit', tag: view.tag, base, draft: draftOf(base, view.tag) };
    this.formNotice = undefined;
    this.drawForm();
  }

  // Every way to show something else goes through here, so an open form is never left behind. Unsaved edits are only
  // dropped when the user says so.
  private leave(next: () => void): void {
    // A save or delete that is writing can't be called off, and it moves the sidebar itself when it ends.
    if (this.pending) return;
    // A continuation still waiting for a reload that never came must not fire on a later snapshot.
    this.afterReload = undefined;
    const mode = this.mode, changes = mode?.kind === 'edit' ? changedFields(mode.base, mode.tag, typed(mode)) : 0;
    if (mode?.kind !== 'edit' || !changes) { this.closeForm(); next(); return; }
    drawConfirm(this.panel, tPlural('sidebar.unsavedModalTitle', changes, { tag: mode.tag }), [], [
      { text: t('sidebar.keepEditing'), action: () => {} },
      { text: t('sidebar.discard'), action: () => { this.closeForm(); next(); } },
      { text: t('common.save'), cls: 'mod-cta', action: () => { this.save(next); } },
    ]);
  }

  // Closing redraws at once, so a step that then changes nothing (a tag that is gone) does not leave the form showing.
  private closeForm() {
    if (!this.mode) return;
    this.mode = undefined;
    this.formNotice = undefined;
    this.render();
  }

  private cancel() {
    this.leave(() => { this.render(); });
  }

  /** Saves the open form; `then` runs once the host says it went through. A failure keeps the form and its draft. */
  private save(then?: () => void) {
    const mode = this.mode;
    if (!mode || this.pending) return;
    const name = typed(mode).name, tag = mode.kind === 'edit' ? mode.tag : name;
    // The unsaved-changes prompt's Save reaches here without the form's checks.
    const error = mode.kind === 'edit' && name === mode.tag ? undefined
      : nameProblem(name, mode.base, !!this.settings?.kebabNames, mode.kind === 'edit' ? mode.tag : undefined);
    if (error) { this.formNotice = error; this.drawForm(false); return; }
    this.pending = { kind: 'save', from: tag, to: name, ...then && { then } };
    this.formNotice = undefined;
    this.drawForm(false);
    const renamePaths = mode.kind === 'edit' && mode.updateNotes && name.toLowerCase() !== tag.toLowerCase()
      ? [...(this.loaded?.model?.notesFor(tag, false) ?? [])] : [];
    this.post({
      type: 'save-change',
      change: toChange(mode),
      base: mode.base,
      ...renamePaths.length ? { rewriteNotes: { from: tag, to: name, paths: renamePaths } } : {},
    });
  }

  private askDelete() {
    const mode = this.mode, model = this.loaded?.model;
    if (mode?.kind !== 'edit' || !model || this.pending) return;
    const { tag, base } = mode;
    drawConfirm(this.panel, t('sidebar.deleteTagTitle', { tag }), deleteLines(base, tag, model.counts(tag).direct), [
      { text: t('common.cancel'), action: () => {} },
      { text: t('common.delete'), cls: 'mod-warning', action: () => { this.remove(tag, base); } },
    ]);
  }

  // Deleting writes at once: a deleted tag has no draft to keep.
  private remove(tag: string, base: RawDictionary) {
    if (this.pending) return;
    const parent = deletionPreview(base, tag).parents[0];
    this.pending = { kind: 'delete', tag, ...parent !== undefined && { parent } };
    this.formNotice = undefined;
    this.drawForm(false);
    this.post({ type: 'save-change', change: { kind: 'delete', tag }, base });
  }

  private drawForm(focusInput = true) {
    const mode = this.mode, model = this.loaded?.model, settings = this.settings, snapshot = this.snapshot;
    if (!mode || !model || !settings || !snapshot || !this.loaded) return;
    this.panelKey = undefined;
    this.panel.replaceChildren();
    this.syncNav(snapshot.source, this.loaded);
    drawForm(this.panel, {
      mode, model, settings, focusInput, saving: !!this.pending, ...this.formNotice !== undefined && { notice: this.formNotice },
      redraw: (focus = true) => { this.drawForm(focus); },
      save: () => { this.save(); },
      cancel: () => { this.cancel(); },
      askDelete: () => { this.askDelete(); },
    });
  }

  private clickGraphButton() {
    const view = current(this.history);
    const tag = view.kind === 'tag' && this.loaded?.model?.entries.has(view.tag) ? view.tag : undefined;
    if (!this.graphOpen) {
      this.post({ type: 'open-graph', ...tag !== undefined && { tag } });
      return;
    }
    if (tag !== undefined && (this.loaded?.model?.children.get(tag)?.length ?? 0) > 0) {
      this.post({ type: 'toggle-expand', tag });
    }
  }

  private navigate(update: (history: History) => History, onDone?: (view: PanelView) => void) {
    this.leave(() => {
      const next = update(this.history);
      if (next !== this.history) {
        this.history = next;
        this.closedDetails.clear();
        this.setNotice();
      }
      this.render();
      const view = current(this.history);
      if (onDone) onDone(view);
      else this.post({ type: 'select-tag', tag: view.kind === 'tag' ? view.tag : null });
    });
  }

  private reveal(tag: string) {
    if (this.mode) { this.leave(() => { this.reveal(tag); }); return; }
    // Issue and broader links can name a tag the dictionary does not have.
    if (!this.loaded?.model?.entries.has(tag)) { this.setNotice(t('notice.tagGone')); return; }
    this.navigate(h => go(h, { kind: 'tag', tag }), () => {
      this.post({ type: 'reveal-tag', tag });
    });
  }

  private setNotice(text?: string) {
    this.notice.textContent = text ?? '';
    this.notice.hidden = !text;
  }

  private render() {
    const snapshot = this.snapshot, settings = this.settings, loaded = this.loaded;
    if (!snapshot || !settings || !loaded) return;
    this.drawSwitch(snapshot.source);
    this.syncNav(snapshot.source, loaded);
    if (this.mode) this.drawForm(false);
    else this.drawPanel(snapshot, settings, loaded);
  }

  private drawSwitch(shown: Source) {
    const vault = this.vault;
    this.switcher.hidden = vault === null;
    this.readOnly.hidden = vault === null || shown !== 'vault';
    this.readOnly.textContent = vt('vscode.vaultReadOnly');
    this.switcher.setAttribute('aria-label', vt('vscode.sourceLabel'));
    this.switcher.removeAttribute('aria-busy');
    this.switcher.replaceChildren();
    if (vault === null) return;
    for (const [source, text] of [['project', vt('vscode.project')], ['vault', vault.split(/[\\/]/).filter(Boolean).at(-1) ?? vault]] as const) {
      const button = el(this.switcher, 'button', { text, attrs: { type: 'button', 'aria-pressed': String(source === shown) } });
      button.addEventListener('click', () => {
        if (source !== shown) this.leave(() => {
          // Press the choice before the host answers; the next snapshot, also after a failed read, draws the real state.
          this.switcher.setAttribute('aria-busy', 'true');
          for (const other of Array.from(this.switcher.children)) other.setAttribute('aria-pressed', String(other === button));
          this.post({ type: 'show', source });
        });
      });
    }
  }

  private syncNav(source: Source, loaded: Loaded) {
    for (const [node, key] of this.labels) {
      node.setAttribute('aria-label', t(key));
      node.title = t(key);
    }
    const placeholder = t('sidebar.searchPlaceholder');
    this.search.placeholder = placeholder;
    this.search.setAttribute('aria-label', placeholder);
    const state = navState({
      history: this.history,
      source,
      loaded,
      ...this.mode && { form: this.mode.kind },
      graphOpen: this.graphOpen,
      ...(this.graphMode !== undefined && { graphMode: this.graphMode }),
      expanded: this.expanded,
    });
    const sync = (button: HTMLButtonElement, { shown, enabled, active }: Button) => {
      button.hidden = !shown;
      button.disabled = !enabled;
      button.setAttribute('aria-disabled', String(!enabled));
      button.classList.toggle('is-active', active);
    };
    sync(this.nav.back, { shown: true, enabled: state.back, active: false });
    sync(this.nav.forward, { shown: true, enabled: state.forward, active: false });
    sync(this.nav.check, state.check);
    sync(this.nav.add, state.add);
    sync(this.nav.edit, state.edit);
    sync(this.nav.graph, state.graph);
    const graphMeta: Record<GraphButtonMode, [IconName, StringMessageKey]> = {
      open: ['share-2', 'sidebar.openGraph'],
      collapse: ['circle-dot', 'sidebar.collapseInGraph'],
      expand: ['circle-small', 'sidebar.expandInGraph'],
      leaf: ['circle-small', 'sidebar.noChildTags'],
    };
    const [graphIcon, graphLabel] = graphMeta[state.graph.mode];
    if (this.lastGraphIcon !== graphIcon) {
      this.lastGraphIcon = graphIcon;
      setButtonIcon(this.nav.graph, graphIcon);
    }
    this.nav.graph.setAttribute('aria-label', t(graphLabel));
    this.nav.graph.title = t(graphLabel);
    this.search.hidden = !state.search;
    this.openGraphLabel.textContent = t('sidebar.openGraph');
    this.graphBar.hidden = this.graphOpen || !loaded.model || !!this.mode;
  }

  private drawPanel(snapshot: Snapshot, settings: ViewSettings, loaded: Loaded) {
    const panel = this.panel, model = loaded.model, view = current(this.history);
    const hasDoc = (path: string) => snapshot.documents.some(doc => doc.path === path);
    const hasGroup = (tag: string) => (this.explorerGroups[tag]?.length ?? 0) > 0;
    const key = loaded.missing ? 'missing' : !model ? 'error'
      : view.kind === 'check' ? 'check'
      : view.kind === 'tag' && model.entries.has(view.tag) ? `tag:${view.tag}`
      : view.kind === 'note' && hasDoc(view.path) ? `note:${view.path}`
      : view.kind === 'group' && hasGroup(view.tag) ? `group:${view.tag}`
      : 'home';
    const scrollTop = panel.scrollTop, sameView = key === this.panelKey;
    this.panelKey = key;
    panel.replaceChildren();
    if (loaded.missing) this.notFound(snapshot);
    else {
      if (loaded.error !== undefined) this.loadError(loaded.error, !!model);
      if (model) {
        panel.style.setProperty('--tag-ontology-color', tagColor(settings, model, key.startsWith('tag:') ? (view as Extract<PanelView, { kind: 'tag' }>).tag : undefined));
        // The sidebar's tags match the graph's whenever custom colors are on; the title has its own setting.
        panel.classList.toggle('tag-ontology-tinted', settings.customColors);
        if (key === 'check') this.inventory(snapshot, model);
        else if (key.startsWith('tag:')) this.inspect(snapshot, settings, model, (view as Extract<PanelView, { kind: 'tag' }>).tag);
        else if (key.startsWith('note:')) this.noteView(snapshot, model, (view as Extract<PanelView, { kind: 'note' }>).path);
        else if (key.startsWith('group:')) {
          const groupTag = (view as Extract<PanelView, { kind: 'group' }>).tag;
          this.groupView(groupTag, this.explorerGroups[groupTag]!);
        } else {
          this.groupState = undefined;
          this.home(snapshot, model);
        }
      }
    }
    panel.scrollTop = sameView ? scrollTop : 0;
  }

  // Creating sets up .tow/ the way tow project init does, so no TOW install is needed.
  private notFound(snapshot: Snapshot) {
    const path = relativePath(snapshot.root, snapshot.dictionary.file);
    el(this.panel, 'h4', { text: t('sidebar.notFoundTitle') });
    if (snapshot.source === 'vault') {
      el(this.panel, 'p', { text: vt('vscode.notFoundVaultBody', { path }) });
      return;
    }
    el(this.panel, 'p', { text: vt('vscode.notFoundBody', { path }) });
    const create = el(this.panel, 'button', { cls: 'mod-cta', text: t('sidebar.createEmpty'), attrs: { type: 'button' } });
    create.disabled = this.creating;
    create.addEventListener('click', () => {
      this.creating = create.disabled = true;
      this.post({ type: 'create-dictionary' });
    });
  }

  // An empty project dictionary: ways in that need no TOW setup.
  private start(snapshot: Snapshot, model: Ontology) {
    const panel = this.panel;
    el(panel, 'h4', { text: t('sidebar.startTitle') });
    el(panel, 'p', { text: t('sidebar.startBody', { path: relativePath(snapshot.root, snapshot.dictionary.file) }) });
    const buttons = el(panel, 'div', { cls: 'tag-ontology-start' });
    const action = (text: string, run: () => void, cta = false) => {
      el(buttons, 'button', { ...cta && { cls: 'mod-cta' }, text, attrs: { type: 'button' } }).addEventListener('click', run);
    };
    action(t('sidebar.addFirstTag'), () => { this.nav.add.click(); }, true);
    if (model.unregistered.size) action(t('sidebar.reviewFound', { count: model.unregistered.size }), () => { this.nav.check.click(); });
    const vaultButton = this.switcher.children[1];
    if (this.vault !== null && vaultButton instanceof HTMLButtonElement) {
      action(vt('vscode.importFromVault', { vault: vaultButton.textContent ?? '' }), () => { vaultButton.click(); });
    }
    el(panel, 'hr');
  }

  // A dictionary that stops loading leaves the last version that loaded on show, under the reason.
  private loadError(error: string, withLast: boolean) {
    el(this.panel, 'h4', { text: t('sidebar.loadErrorTitle') });
    el(this.panel, 'p', { cls: 'tag-ontology-error', text: error });
    el(this.panel, 'p', { cls: 'tag-ontology-muted', text: withLast ? vt('vscode.loadErrorHintWithLast') : t('sidebar.loadErrorHint') });
    if (withLast) el(this.panel, 'hr');
  }

  private details(parent: HTMLElement, key: string, text: string): HTMLDetailsElement {
    const details = el(parent, 'details');
    details.open = !this.closedDetails.has(key);
    details.addEventListener('toggle', () => { if (details.open) this.closedDetails.delete(key); else this.closedDetails.add(key); });
    el(details, 'summary', { text });
    return details;
  }

  private home(snapshot: Snapshot, model: Ontology) {
    const panel = this.panel;
    if (snapshot.errors.length) {
      const details = this.details(panel, 'errors', vt('vscode.readErrors'));
      for (const line of snapshot.errors) el(details, 'p', { cls: 'tag-ontology-error', text: line });
    }
    if (snapshot.source === 'project' && !model.entries.size) this.start(snapshot, model);
    el(panel, 'h4', { text: t('sidebar.rootTags', { count: model.roots.length }) });
    this.tagLinks(panel, model, model.roots);
    el(panel, 'hr');
    el(panel, 'h4', { text: t('sidebar.allTags', { count: model.entries.size }) });
    const all = el(panel, 'div', { cls: 'tag-ontology-all' });
    for (const [letter, group] of letterGroups([...model.entries.keys()])) {
      el(all, 'div', { cls: 'tag-ontology-all-letter', text: letter });
      this.tagLinks(all, model, group);
    }
  }

  private inspect(snapshot: Snapshot, settings: ViewSettings, model: Ontology, tag: string) {
    const panel = this.panel, entry = model.entries.get(tag)!;
    const header = el(panel, 'div', { cls: 'tag-ontology-header' });
    el(header, 'h3', { text: tag, ...settings.customColors && settings.titleAccent && { cls: 'tag-ontology-accent' } });
    if (snapshot.source === 'vault') {
      const importButton = el(header, 'button', { cls: 'mod-cta', text: vt('vscode.importToProject'), attrs: { type: 'button' } });
      importButton.disabled = this.importing;
      importButton.addEventListener('click', () => {
        this.importing = importButton.disabled = true;
        this.post({ type: 'import-concept', tag });
      });
    }
    el(panel, 'p', { text: entry.description });
    if (entry.aliases.length) el(panel, 'p', { cls: 'tag-ontology-muted', text: entry.aliases.join(' · ') });
    if (entry.facet) el(panel, 'p', { cls: 'tag-ontology-muted', text: `${t('sidebar.facet')}: ${entry.facet}` });
    const counts = model.counts(tag), related = model.related(tag), children = model.children.get(tag) ?? [], parents = entry.broader ?? [];
    el(panel, 'h4', { text: t('sidebar.directAndRollup', { direct: counts.direct, rollup: counts.rollup }) });
    for (const [key, label, tags] of [
      ['parents', t('sidebar.parentsSection', { count: parents.length }), parents],
      ['children', t('sidebar.childrenSection', { count: children.length }), children],
      ['related', t('sidebar.relatedSection', { count: related.length }), related],
    ] as const) {
      if (tags.length) this.tagLinks(this.details(panel, key, label), model, tags);
    }
    el(panel, 'hr');
    for (const [rollup, key, labelKey] of [
      [false, 'tagged-notes', 'sidebar.taggedNotesSection'],
      [true, 'descendant-notes', 'sidebar.includingDescendantsSection'],
    ] as const) {
      const paths = model.notesFor(tag, rollup);
      this.noteLinks(this.details(panel, key, t(labelKey, { count: paths.length })), snapshot.source, paths);
    }
  }

  private noteView(snapshot: Snapshot, model: Ontology, path: string) {
    const panel = this.panel;
    el(panel, 'h3', { text: path.split('/').at(-1)!.replace(/\.md$/, '') });
    el(panel, 'p', { cls: 'tag-ontology-muted', text: path });
    const tags = model.tagsOf(path);
    if (tags.length) this.tagLinks(panel, model, tags);
    el(panel, 'button', { cls: 'mod-cta', text: t('sidebar.openNote'), attrs: { type: 'button' } })
      .addEventListener('click', () => { this.post({ type: 'open-document', source: snapshot.source, path }); });
  }

  private groupView(tag: string, notes: readonly DatedNote[]) {
    const panel = this.panel;
    const state = this.groupState?.key === tag ? this.groupState : (this.groupState = { key: tag, query: '', checked: new Set() });
    const present = new Set(notes.map(note => note.path));
    for (const path of state.checked) if (!present.has(path)) state.checked.delete(path);
    el(panel, 'h3', { text: tPlural('sidebar.groupTitle', notes.length, { tag }) });
    const filterLabel = t('sidebar.filterNotes');
    const filter = el(panel, 'input', { attrs: { type: 'search', placeholder: filterLabel, 'aria-label': filterLabel } });
    filter.value = state.query;
    const list = el(panel, 'ul', { cls: 'tag-ontology-group' });
    const now = Date.now();
    let rows: { input: HTMLInputElement; path: string }[] = [];
    const nameOf = (path: string) => path.split('/').at(-1)!.replace(/\.md$/, '');
    const draw = () => {
      list.replaceChildren();
      const query = filter.value.trim().toLowerCase();
      rows = notes
        .filter(note => nameOf(note.path).toLowerCase().includes(query))
        .map(note => {
          const item = el(list, 'li');
          const label = el(item, 'label');
          const input = el(label, 'input', { attrs: { type: 'checkbox' } });
          input.checked = state.checked.has(note.path);
          input.addEventListener('change', () => {
            if (input.checked) state.checked.add(note.path);
            else state.checked.delete(note.path);
          });
          el(label, 'span', { text: nameOf(note.path) });
          el(label, 'small', { cls: 'tag-ontology-muted', text: relativeTime(note.mtime, now) });
          return { input, path: note.path };
        });
    };
    filter.addEventListener('input', () => {
      state.query = filter.value;
      draw();
    });
    draw();
    const buttons = el(panel, 'div', { cls: 'tag-ontology-group-buttons' });
    el(buttons, 'button', { cls: 'mod-cta', text: t('sidebar.takeOutSelected'), attrs: { type: 'button' } })
      .addEventListener('click', () => {
        const picked = rows.filter(row => row.input.checked).map(row => row.path);
        for (const path of picked) state.checked.delete(path);
        if (picked.length) this.post({ type: 'take-out-notes', tag, paths: picked });
      });
    el(buttons, 'button', { text: t('sidebar.takeOutLatest', { count: TAKE_OUT }), attrs: { type: 'button' } })
      .addEventListener('click', () => {
        this.post({ type: 'take-out-notes', tag, paths: notes.slice(0, TAKE_OUT).map(note => note.path) });
      });
  }

  private inventory(snapshot: Snapshot, model: Ontology) {
    const panel = this.panel, sections = checkSections(model, snapshot);
    if (sections.problems.length) {
      const list = el(this.details(panel, 'problems', vt('vscode.problemsHeading', { count: sections.problems.length })), 'ul');
      for (const issue of sections.problems) {
        const row = el(list, 'li', { text: issue.message });
        if (issue.tag !== undefined) { row.append(' '); this.tagLink(row, model, issue.tag); }
      }
    }
    const canEdit = snapshot.source === 'project';
    const section = (key: string, title: string): HTMLDetailsElement => {
      const box = this.details(panel, key, title);
      box.classList.add('tag-ontology-check-section');
      return box;
    };
    const addInlineAction = (details: HTMLDetailsElement, icon: 'plus' | 'pencil', label: string, run: () => void) => {
      const summary = details.querySelector('summary');
      if (!summary) return;
      summary.classList.add('tag-ontology-check-summary');
      const btn = iconButton(summary, icon, label, () => { run(); });
      btn.classList.add('tag-ontology-check-inline-btn');
      btn.addEventListener('click', event => { event.preventDefault(); event.stopPropagation(); }, true);
    };

    const summaryTagPill = (summary: HTMLElement, tagName: string, inDict: boolean) => {
      const pill = el(summary, 'a', { cls: 'tag tag-ontology-check-pill', text: '#' + tagName, attrs: { title: '#' + tagName, ...inDict ? { href: '#' } : {} } });
      if (this.settings?.customColors) pill.style.setProperty('--tag-ontology-tags', tagColor(this.settings, model, tagName));
      if (inDict) {
        pill.addEventListener('click', event => { event.preventDefault(); event.stopPropagation(); this.reveal(tagName); });
      }
      return pill;
    };
    const renderTagSummary = (details: HTMLDetailsElement, summaryText: string, tags: { name: string; inDict: boolean }[]) => {
      const summary = details.querySelector('summary');
      if (!summary) return;
      summary.textContent = '';
      let rest = summaryText;
      for (const item of tags) {
        const token = '#' + item.name;
        const idx = rest.indexOf(token);
        if (idx === -1) continue;
        if (idx > 0) summary.append(rest.slice(0, idx));
        summaryTagPill(summary, item.name, item.inDict);
        rest = rest.slice(idx + token.length);
      }
      if (rest) summary.append(rest);
    };

    const unregSection = section('check:unregistered', t('sidebar.notInDict', { count: sections.unregistered.length }));
    el(unregSection, 'p', { cls: 'tag-ontology-muted', text: vt('vscode.checkIntro') });
    for (const { tag, notes, similar } of sections.unregistered) {
      const summaryText = tPlural('sidebar.unregisteredSummary', notes.length, { tag });
      const details = this.details(unregSection, `unregistered:${tag}`, summaryText);
      renderTagSummary(details, summaryText, [{ name: tag, inDict: false }]);
      if (canEdit) addInlineAction(details, 'plus', t('sidebar.addToDict'), () => { this.startNew(tag); });
      if (similar.length) el(details, 'p', { cls: 'tag-ontology-muted', text: t('sidebar.similar', { tags: similar.map(name => '#' + name).join(', ') }) });
      this.noteLinks(details, snapshot.source, notes);
    }
    if (sections.aliases.length) {
      const details = section('aliases', t('sidebar.aliasHeading', { count: sections.aliases.length }));
      el(details, 'p', { cls: 'tag-ontology-muted', text: vt('vscode.aliasIntro') });
      for (const group of sections.aliases) {
        const summaryText = tPlural('sidebar.aliasGroupSummary', group.notes.length, { tag: group.tag, canonical: group.canonical });
        const nested = this.details(details, `alias:${group.tag}->${group.canonical}`, summaryText);
        renderTagSummary(nested, summaryText, [{ name: group.tag, inDict: false }, { name: group.canonical, inDict: true }]);
        if (canEdit) {
          const label = tPlural('sidebar.replaceInNotes', group.notes.length, { canonical: group.canonical });
          addInlineAction(nested, 'pencil', label, () => {
            drawConfirm(panel, label, [
              tPlural('sidebar.replaceConfirm', group.notes.length, { tag: group.tag, canonical: group.canonical }),
            ], [
              { text: t('common.cancel'), action: () => {} },
              { text: t('common.save'), cls: 'mod-cta', action: () => { this.post({ type: 'rewrite-notes', from: group.tag, to: group.canonical, paths: [...group.notes] }); } },
            ]);
          });
        }
        this.noteLinks(nested, snapshot.source, group.notes);
      }
    }
    if (sections.broader.length) {
      const details = section('broader', t('sidebar.broaderHeading', { count: sections.broader.length }));
      el(details, 'p', { cls: 'tag-ontology-muted', text: t('sidebar.broaderIntro') });
      for (const group of sections.broader) {
        const summaryText = tPlural('sidebar.broaderSummary', group.notes.length, { tag: group.tag });
        const nested = this.details(details, `broader:${group.tag}`, summaryText);
        renderTagSummary(nested, summaryText, [{ name: group.tag, inDict: true }]);
        this.noteLinks(nested, snapshot.source, group.notes);
      }
    }
    const unused = section('unused', t('sidebar.unusedHeading', { count: sections.unused.length }));
    el(unused, 'p', { cls: 'tag-ontology-muted', text: t('sidebar.unusedIntro') });
    this.tagLinks(unused, model, sections.unused);
  }

  private tagLink(parent: HTMLElement, model: Ontology, tag: string) {
    const link = el(parent, 'a', { cls: 'tag', text: '#' + tag, attrs: { href: '#', title: '#' + tag } });
    if (this.settings?.customColors) link.style.setProperty('--tag-ontology-tags', tagColor(this.settings, model, tag));
    link.addEventListener('click', event => { event.preventDefault(); this.reveal(tag); });
  }

  // The tag style tells tags apart from buttons and note links.
  private tagLinks(parent: HTMLElement, model: Ontology, tags: readonly string[]) {
    const asList = this.settings?.tagListStyle === 'list';
    // As a list it is the same bulleted list as the note lists.
    const list = el(parent, asList ? 'ul' : 'div', { cls: asList ? 'tag-ontology-tag-list' : 'tag-ontology-tags' });
    for (const tag of tags) this.tagLink(asList ? el(list, 'li') : list, model, tag);
  }

  private noteLinks(parent: HTMLElement, source: Source, paths: readonly string[]) {
    const list = el(parent, 'ul');
    for (const path of paths) {
      const link = el(el(list, 'li'), 'a', { text: path.split('/').at(-1)!.replace(/\.md$/, ''), attrs: { href: '#', title: path } });
      link.addEventListener('click', event => { event.preventDefault(); this.post({ type: 'open-document', source, path }); });
    }
  }
}
