import cytoscape, { type CollectionReturnValue, type Core, type EventObject, type NodeSingular, type StylesheetJson } from 'cytoscape';
import type { Ontology } from 'tag-ontology';
import {
  TAKE_OUT,
  canvasEdges,
  cardHeight,
  cardImage,
  cssColorToHex,
  facetColors,
  groupPaths,
  grouped,
  placeAside,
  placeColumn,
  pruneCanvas,
  searchAround,
  t,
  type Box,
  type Card,
  type CardTheme,
  type OnCanvas,
  type Point,
  type Size,
  type ViewSettings,
} from 'tag-ontology/view';
import type { DatedNote, Snapshot } from '../messages.ts';
import { PopupMenu, type PopupMenuItem } from './context-menu.ts';
import { el } from './dom.ts';
import {
  documentMtimeMap,
  explorerGroupCard,
  explorerNoteCard,
  explorerStatusLine,
  explorerTagCard,
  explorerTagMenuSpec,
  type ExplorerAction,
  type ExplorerColors,
} from './explorer-model.ts';
import { searchSuggestions, tagColor } from './model.ts';
import { attachSuggest, isSubmitKey } from './suggest.ts';

const FALLBACK_COLORS: ExplorerColors = {
  tag: '#55c26a',
  muted: '#9a9a9a',
  line: '#5a5a5a',
  card: '#262626',
  border: '#3a3a3a',
  text: '#dadada',
  accent: '#8b6cef',
};

const ACTION_ICONS: Record<ExplorerAction, 'git-branch' | 'arrow-up-circle' | 'link'> = {
  children: 'git-branch',
  parents: 'arrow-up-circle',
  related: 'link',
};

export interface ExplorerCallbacks {
  onClickTag(tag: string): void;
  onShowNote(path: string): void;
  onOpenDocument(path: string): void;
  onShowGroup(tag: string, notes: DatedNote[]): void;
  onGroupsChange(groups: Record<string, DatedNote[]>): void;
  onStatusChange(text: string): void;
  onMoveChange(): void;
}

function readTheme(target: HTMLElement): { colors: ExplorerColors; cardTheme: CardTheme } {
  if (typeof getComputedStyle !== 'function') {
    return {
      colors: FALLBACK_COLORS,
      cardTheme: {
        card: FALLBACK_COLORS.card,
        border: FALLBACK_COLORS.border,
        title: FALLBACK_COLORS.text,
        sub: FALLBACK_COLORS.muted,
        row: FALLBACK_COLORS.text,
        divider: FALLBACK_COLORS.border,
        font: 'sans-serif',
      },
    };
  }
  const style = getComputedStyle(target);
  const read = (name: string, fallback: string) => {
    const raw = style.getPropertyValue(name);
    return (raw ? cssColorToHex(raw) : undefined) ?? fallback;
  };
  const colors: ExplorerColors = {
    tag: read('--graph-node-tag', FALLBACK_COLORS.tag),
    muted: read('--text-muted', FALLBACK_COLORS.muted),
    line: read('--graph-line', FALLBACK_COLORS.line),
    card: read('--background-secondary', FALLBACK_COLORS.card),
    border: read('--background-modifier-border', FALLBACK_COLORS.border),
    text: read('--text-normal', FALLBACK_COLORS.text),
    accent: read('--interactive-accent', FALLBACK_COLORS.accent),
  };
  const font = style.getPropertyValue('--font-interface').trim() || style.fontFamily || 'sans-serif';
  return {
    colors,
    cardTheme: {
      card: colors.card,
      border: colors.border,
      title: colors.text,
      sub: colors.muted,
      row: colors.text,
      divider: colors.border,
      font,
    },
  };
}

function clientPosOf(event: EventObject): { x: number; y: number } {
  const original = event.originalEvent as MouseEvent | TouchEvent | undefined;
  if (original && 'clientX' in original && typeof original.clientX === 'number') {
    return { x: original.clientX, y: original.clientY };
  }
  if (original && 'changedTouches' in original && original.changedTouches.length > 0) {
    const touch = original.changedTouches[0]!;
    return { x: touch.clientX, y: touch.clientY };
  }
  const rendered = event.renderedPosition;
  return { x: rendered.x, y: rendered.y };
}

/** Cytoscape card-exploration canvas matching obsidian-tag-ontology's Ontology explorer. */
export class ExplorerView {
  readonly el: HTMLElement;
  private readonly stage: HTMLElement;
  private readonly start: HTMLElement;
  private readonly startHeading: HTMLElement;
  private readonly startHint: HTMLElement;
  private readonly startSearch: HTMLInputElement;
  private readonly continueChip: HTMLElement;
  private readonly rootsLabel: HTMLElement;
  private readonly rootsList: HTMLElement;
  private readonly menu = new PopupMenu();
  private readonly measurer: CanvasRenderingContext2D | undefined;
  private readonly resize: ResizeObserver | undefined;
  private readonly stopStageListeners: () => void;
  private cy?: Core | undefined;

  private model?: Ontology;
  private snapshot?: Snapshot;
  private settings?: ViewSettings;
  private selectedTag: string | null = null;
  private sourceKey = '';
  private docMtimes = new Map<string, number>();
  private facets?: { model: Ontology; colors: Map<string, string> } | undefined;

  private colors: ExplorerColors = FALLBACK_COLORS;
  private cardTheme: CardTheme = {
    card: FALLBACK_COLORS.card,
    border: FALLBACK_COLORS.border,
    title: FALLBACK_COLORS.text,
    sub: FALLBACK_COLORS.muted,
    row: FALLBACK_COLORS.text,
    divider: FALLBACK_COLORS.border,
    font: 'sans-serif',
  };

  private centeredTag?: string | undefined;
  private pendingCenterId?: string | undefined;
  private moved = false;
  private centering = false;
  private lastGroupsKey = '';

  constructor(parent: HTMLElement, private readonly callbacks: ExplorerCallbacks) {
    this.el = el(parent, 'div', { cls: 'tag-ontology-explorer' });
    this.stage = el(this.el, 'div', { cls: 'tag-ontology-explorer-stage' });
    this.measurer = document.createElement('canvas').getContext('2d') ?? undefined;

    this.start = el(this.el, 'div', { cls: 'tag-ontology-explorer-start' });
    this.startHeading = el(this.start, 'h3');
    this.startHint = el(this.start, 'p', { cls: 'tag-ontology-muted' });
    this.startSearch = el(this.start, 'input', { attrs: { type: 'search' } });
    const suggest = (query: string) => {
      if (!this.model) return [];
      return searchSuggestions(this.model, query, 20)
        .filter(item => this.model!.entries.has(item.tag))
        .slice(0, 10);
    };
    attachSuggest(this.startSearch, suggest, tag => {
      this.addTag(tag);
    });
    this.startSearch.addEventListener('keydown', event => {
      if (!isSubmitKey(event) || !this.startSearch.value.trim()) return;
      const [first] = suggest(this.startSearch.value);
      if (!first) return;
      this.startSearch.value = '';
      this.addTag(first.tag);
    });
    this.continueChip = el(this.start, 'div', { cls: 'tag-ontology-tags' });
    const rootsBox = el(this.start, 'div', { cls: 'tag-ontology-explorer-roots' });
    this.rootsLabel = el(rootsBox, 'div', { cls: 'tag-ontology-muted' });
    this.rootsList = el(rootsBox, 'div', { cls: 'tag-ontology-tags' });
    this.syncLocaleText();

    const onContext = (event: MouseEvent) => {
      event.preventDefault();
    };
    const onPointerDown = () => {
      this.centering = false;
    };
    const onWheel = () => {
      this.centering = false;
    };
    this.stage.addEventListener('contextmenu', onContext);
    this.stage.addEventListener('pointerdown', onPointerDown, { capture: true });
    this.stage.addEventListener('wheel', onWheel, { capture: true, passive: true });
    this.stopStageListeners = () => {
      this.stage.removeEventListener('contextmenu', onContext);
      this.stage.removeEventListener('pointerdown', onPointerDown, { capture: true });
      this.stage.removeEventListener('wheel', onWheel, { capture: true });
    };

    const theme = readTheme(this.el);
    this.colors = theme.colors;
    this.cardTheme = theme.cardTheme;

    this.cy = cytoscape({
      container: this.stage,
      minZoom: 0.1,
      maxZoom: 3,
      style: this.style(),
    });

    if (typeof ResizeObserver !== 'undefined') {
      this.resize = new ResizeObserver(() => {
        this.onResize();
      });
      this.resize.observe(this.stage);
    }

    this.cy.on('pan zoom', () => {
      if (!this.centering && !this.moved) {
        this.moved = true;
        this.callbacks.onMoveChange();
      }
    });
    this.cy.on('tap', 'node[type="tag"]', event => {
      const tag = this.tagOf(event);
      this.callbacks.onClickTag(tag);
      this.callbacks.onMoveChange();
    });
    this.cy.on('dbltap', 'node[type="tag"]', event => {
      this.expand(event.target as NodeSingular, 'children');
    });
    this.cy.on('cxttap', 'node[type="tag"]', event => {
      this.openTagMenu(event);
    });
    this.cy.on('tap', 'node[type="note"]', event => {
      this.callbacks.onShowNote(this.pathOf(event));
    });
    this.cy.on('dbltap', 'node[type="note"]', event => {
      this.callbacks.onOpenDocument(this.pathOf(event));
    });
    this.cy.on('cxttap', 'node[type="note"]', event => {
      const node = event.target as NodeSingular;
      const path = this.pathOf(event);
      this.openCardMenu(event, [
        { label: t('sidebar.openNote'), icon: 'file-text', action: () => { this.callbacks.onOpenDocument(path); } },
      ], node);
    });
    this.cy.on('tap', 'node[type="group"]', event => {
      const node = event.target as NodeSingular;
      const tag = this.tagOf(event);
      this.callbacks.onShowGroup(tag, [...(node.data('notes') as DatedNote[])]);
    });
    this.cy.on('dbltap', 'node[type="group"]', event => {
      this.takeLatest(this.tagOf(event));
    });
    this.cy.on('cxttap', 'node[type="group"]', event => {
      const node = event.target as NodeSingular;
      const tag = this.tagOf(event);
      this.openCardMenu(event, [
        {
          label: t('sidebar.takeOutLatest', { count: TAKE_OUT }),
          icon: 'arrow-down-to-line',
          action: () => { this.takeLatest(tag); },
        },
      ], node);
    });
  }

  setVisible(visible: boolean): void {
    this.el.hidden = !visible;
    if (visible) {
      this.onResize();
    } else {
      this.menu.close();
    }
  }

  update(snapshot: Snapshot, model: Ontology, settings: ViewSettings): void {
    const nextSourceKey = `${snapshot.source}\0${snapshot.root}`;
    const sourceChanged = this.sourceKey !== '' && this.sourceKey !== nextSourceKey;
    this.sourceKey = nextSourceKey;
    this.snapshot = snapshot;
    this.model = model;
    this.settings = settings;
    this.docMtimes = documentMtimeMap(snapshot.documents);
    this.facets = undefined;

    if (!this.cy) return;
    if (sourceChanged) {
      this.cy.elements().remove();
      this.centeredTag = undefined;
      this.pendingCenterId = undefined;
      this.moved = false;
      this.menu.close();
    } else {
      const pruned = pruneCanvas(model, path => this.exists(path), this.onCanvas());
      for (const id of [
        ...pruned.tags.map(tag => `tag:${tag}`),
        ...pruned.notes.map(path => `note:${path}`),
        ...pruned.groups.map(tag => `group:${tag}`),
      ]) {
        this.cy.getElementById(id).remove();
      }
    }

    const theme = readTheme(this.el);
    this.colors = theme.colors;
    this.cardTheme = theme.cardTheme;
    this.cy.style(this.style());
    this.regroup(false);
    this.cy.nodes().forEach(node => {
      this.redraw(node);
    });
    this.changed(false);
  }

  setSelected(tag: string | null): void {
    this.selectedTag = tag;
    this.updateStart();
    if (!this.cy) return;
    const node = tag ? this.cy.getElementById(`tag:${tag}`) : undefined;
    if (node?.nonempty()) {
      if (!node.selected()) {
        this.cy.elements().unselect();
        node.select();
      }
    } else {
      this.cy.elements().unselect();
    }
    this.callbacks.onMoveChange();
  }

  addTag(tag: string): void {
    const cy = this.cy;
    if (!cy || !this.model?.entries.has(tag)) return;
    let node = cy.getElementById(`tag:${tag}`);
    if (node.empty()) {
      const card = this.tagCard(tag);
      const first = cy.nodes().empty();
      node = this.addNode(`tag:${tag}`, card, { type: 'tag', tag }, placeAside(this.taken(), this.size(card)));
      this.changed();
      if (first) {
        this.centering = true;
        cy.zoom(1);
        cy.center(node);
        this.centering = false;
      }
    }
    cy.elements().unselect();
    node.select();
    this.centerOn(tag, node);
  }

  takeOut(tag: string, paths: readonly string[]): void {
    const cy = this.cy;
    const group = cy?.getElementById(`group:${tag}`);
    if (!cy || !group?.nonempty()) return;
    const held = new Set((group.data('notes') as DatedNote[]).map(note => note.path));
    const fresh = paths.filter(path => held.has(path) && cy.getElementById(`note:${path}`).empty());
    if (!fresh.length) return;
    const cards = fresh.map(path => this.noteCard(path));
    const spots = placeColumn(group.position(), 1, cards.map(card => this.size(card)), this.taken());
    const added = fresh.reduce(
      (all, path, i) => all.union(this.addNode(`note:${path}`, cards[i]!, { type: 'note', path }, spots[i]!)),
      cy.collection(),
    );
    this.reveal(added);
  }

  renameTag(from: string, to: string): void {
    const cy = this.cy;
    if (!cy) return;
    this.replace(cy.getElementById(`tag:${from}`), `tag:${to}`, { tag: to });
    this.replace(cy.getElementById(`group:${from}`), `group:${to}`, { tag: to });
    if (this.centeredTag === from) {
      this.centeredTag = to;
    }
    if (this.selectedTag === from) {
      this.selectedTag = to;
    }
    this.changed(false);
  }

  fit(): void {
    const cy = this.cy;
    if (!cy || cy.nodes().empty()) return;
    this.centering = false;
    this.moved = true;
    this.callbacks.onMoveChange();
    cy.animate({ fit: { eles: cy.elements(), padding: 40 } }, { duration: 300 });
  }

  centerOn(tag: string, node = this.cy?.getElementById(`tag:${tag}`)): void {
    const cy = this.cy;
    if (!cy || !node?.nonempty()) return;
    this.centeredTag = tag;
    this.moved = false;
    this.callbacks.onMoveChange();
    if (!cy.width()) {
      this.pendingCenterId = node.id();
      return;
    }
    this.centering = true;
    cy.animate(
      { center: { eles: node } },
      {
        duration: 250,
        complete: () => {
          this.centering = false;
        },
      },
    );
  }

  clearCanvas(): void {
    this.menu.close();
    this.cy?.elements().remove();
    this.centeredTag = undefined;
    this.pendingCenterId = undefined;
    this.moved = false;
    this.changed(false);
  }

  refreshTheme(): void {
    if (!this.cy) return;
    const prev = this.colors;
    const prevFont = this.cardTheme.font;
    const next = readTheme(this.el);
    if (
      next.colors.tag === prev.tag &&
      next.colors.muted === prev.muted &&
      next.colors.line === prev.line &&
      next.colors.card === prev.card &&
      next.colors.border === prev.border &&
      next.colors.text === prev.text &&
      next.colors.accent === prev.accent &&
      next.cardTheme.font === prevFont
    ) {
      return;
    }
    this.colors = next.colors;
    this.cardTheme = next.cardTheme;
    this.cy.style(this.style());
    this.cy.nodes().forEach(node => {
      this.redraw(node);
    });
    this.changed(false);
  }

  refreshLocale(): void {
    this.syncLocaleText();
    this.cy?.nodes().forEach(node => {
      this.redraw(node);
    });
    this.changed(false);
  }

  canRecenter(tag: string | null): boolean {
    if (!tag || !this.cy) return false;
    const visible = this.cy.getElementById(`tag:${tag}`).nonempty();
    return visible && (this.moved || this.centeredTag !== tag);
  }

  statusText(): string {
    return explorerStatusLine(this.onCanvas());
  }

  currentGroups(): Record<string, DatedNote[]> {
    const groups: Record<string, DatedNote[]> = {};
    if (!this.cy) return groups;
    this.cy.nodes('[type="group"]').forEach(group => {
      const tag = group.data('tag') as string;
      const notes = group.data('notes') as DatedNote[];
      if (notes.length > 0) {
        groups[tag] = notes;
      }
    });
    return groups;
  }

  destroy(): void {
    this.menu.destroy();
    this.stopStageListeners();
    this.resize?.disconnect();
    this.cy?.destroy();
    this.cy = undefined;
    this.el.remove();
  }

  private onResize(): void {
    const cy = this.cy;
    if (!cy) return;
    cy.resize();
    if (!this.pendingCenterId || !cy.width()) return;
    const node = cy.getElementById(this.pendingCenterId);
    this.pendingCenterId = undefined;
    if (node.nonempty()) {
      this.centering = true;
      cy.center(node);
      this.centering = false;
    }
  }

  private syncLocaleText(): void {
    this.startHeading.textContent = t('graph.startHeading');
    this.startHint.textContent = t('graph.startHint');
    const placeholder = t('sidebar.searchPlaceholder');
    this.startSearch.placeholder = placeholder;
    this.startSearch.setAttribute('aria-label', placeholder);
    this.rootsLabel.textContent = t('graph.startRoots');
    this.updateStart();
  }

  private updateStart(): void {
    const model = this.model;
    this.start.hidden = !!this.cy && this.cy.nodes().nonempty();
    this.continueChip.replaceChildren();
    this.rootsList.replaceChildren();
    if (!model) {
      this.rootsLabel.hidden = true;
      return;
    }
    if (this.selectedTag && model.entries.has(this.selectedTag)) {
      this.chip(this.continueChip, t('graph.continueFrom', { tag: this.selectedTag }), this.selectedTag);
    }
    this.rootsLabel.hidden = model.roots.length === 0;
    for (const tag of model.roots) {
      this.chip(this.rootsList, `#${tag}`, tag);
    }
  }

  private chip(parent: HTMLElement, text: string, tag: string): void {
    const chip = el(parent, 'a', { cls: 'tag', text, attrs: { href: '#' } });
    if (this.settings?.customColors && this.model) {
      chip.style.setProperty('--tag-ontology-tags', tagColor(this.settings, this.model, tag));
    }
    chip.addEventListener('click', event => {
      event.preventDefault();
      this.addTag(tag);
    });
  }

  private changed(runRegroup = true): void {
    if (runRegroup) {
      this.regroup(false);
    }
    this.syncEdges();
    this.updateStart();
    this.callbacks.onMoveChange();
    this.callbacks.onStatusChange(this.statusText());
    this.emitGroupsIfChanged();
  }

  private emitGroupsIfChanged(): void {
    const groups = this.currentGroups();
    const key = JSON.stringify(groups);
    if (key !== this.lastGroupsKey) {
      this.lastGroupsKey = key;
      this.callbacks.onGroupsChange(groups);
    }
  }

  private regroup(notify = true): void {
    const cy = this.cy;
    const model = this.model;
    if (!cy || !model) return;
    const on = this.onCanvas();
    cy.nodes('[type="group"]').forEach(group => {
      const tag = group.data('tag') as string;
      const notes = groupPaths(model, tag, on, path => this.exists(path))
        .map(path => ({ path, mtime: this.mtime(path) }))
        .sort((a, b) => b.mtime - a.mtime);
      const held = group.data('notes') as DatedNote[];
      if (notes.length === held.length && notes.every((note, i) => note.path === held[i]!.path && note.mtime === held[i]!.mtime)) {
        return;
      }
      if (!notes.length) {
        group.remove();
        return;
      }
      group.data('notes', notes);
      this.redraw(group);
    });
    if (notify) {
      this.emitGroupsIfChanged();
    }
  }

  private exists(path: string): boolean {
    return this.docMtimes.has(path);
  }

  private mtime(path: string): number {
    return this.docMtimes.get(path) ?? 0;
  }

  private onCanvas(): OnCanvas {
    const of = (type: string, key: string) =>
      new Set((this.cy?.nodes(`[type="${type}"]`) ?? []).map(node => node.data(key) as string));
    return { tags: of('tag', 'tag'), notes: of('note', 'path'), groups: of('group', 'tag') };
  }

  private taken(): Box[] {
    return (this.cy?.nodes() ?? []).map(node => {
      const p = node.position();
      const w = node.data('w') as number;
      const h = node.data('h') as number;
      return { x1: p.x - w / 2, y1: p.y - h / 2, x2: p.x + w / 2, y2: p.y + h / 2 };
    });
  }

  private tagOf(event: EventObject): string {
    return (event.target as NodeSingular).data('tag') as string;
  }

  private pathOf(event: EventObject): string {
    return (event.target as NodeSingular).data('path') as string;
  }

  private takeLatest(tag: string): void {
    const group = this.cy?.getElementById(`group:${tag}`);
    if (!group?.nonempty()) return;
    const notes = group.data('notes') as DatedNote[];
    this.takeOut(tag, notes.slice(0, TAKE_OUT).map(note => note.path));
  }

  private expand(node: NodeSingular, kind: ExplorerAction): void {
    const model = this.model;
    const cy = this.cy;
    if (!model || !cy) return;
    const tags = searchAround(model, node.data('tag') as string, this.onCanvas())[kind];
    if (!tags.length) return;
    const cards = tags.map(tag => this.tagCard(tag));
    const spots = placeColumn(node.position(), kind === 'parents' ? -1 : 1, cards.map(card => this.size(card)), this.taken());
    const added = tags.reduce(
      (all, tag, i) => all.union(this.addNode(`tag:${tag}`, cards[i]!, { type: 'tag', tag }, spots[i]!)),
      cy.collection(),
    );
    this.reveal(added);
  }

  private showNotes(node: NodeSingular): void {
    const model = this.model;
    const cy = this.cy;
    if (!model || !cy) return;
    const tag = node.data('tag') as string;
    const paths = searchAround(model, tag, this.onCanvas()).notes;
    if (!paths.length) return;
    if (grouped(paths.length)) {
      const notes = paths.map(path => ({ path, mtime: this.mtime(path) })).sort((a, b) => b.mtime - a.mtime);
      const card = this.groupCard(tag, notes);
      const [spot] = placeColumn(node.position(), 1, [this.size(card)], this.taken());
      this.reveal(this.addNode(`group:${tag}`, card, { type: 'group', tag, notes }, spot!));
      return;
    }
    const cards = paths.map(path => this.noteCard(path));
    const spots = placeColumn(node.position(), 1, cards.map(card => this.size(card)), this.taken());
    const added = paths.reduce(
      (all, path, i) => all.union(this.addNode(`note:${path}`, cards[i]!, { type: 'note', path }, spots[i]!)),
      cy.collection(),
    );
    this.reveal(added);
  }

  private reveal(added: CollectionReturnValue): void {
    const cy = this.cy;
    this.changed();
    if (!cy || added.empty()) return;
    const view = cy.extent();
    const box = added.boundingBox();
    if (box.x1 < view.x1 || box.x2 > view.x2 || box.y1 < view.y1 || box.y2 > view.y2) {
      this.centering = false;
      cy.animate({ center: { eles: added } }, { duration: 250 });
    }
  }

  private openTagMenu(event: EventObject): void {
    const model = this.model;
    if (!model) return;
    const node = event.target as NodeSingular;
    const tag = this.tagOf(event);
    const spec = explorerTagMenuSpec(model, tag, this.onCanvas());
    const items: PopupMenuItem[] = spec.expansions.map(item => ({
      label: item.label,
      icon: ACTION_ICONS[item.kind],
      action: () => { this.expand(node, item.kind); },
    }));
    if (spec.showNotesCount > 0) {
      items.push({ separator: true });
      items.push({
        label: t('explorer.showNotes', { count: spec.showNotesCount }),
        icon: 'file-text',
        action: () => { this.showNotes(node); },
      });
    }
    this.openCardMenu(event, items, node);
  }

  private openCardMenu(event: EventObject, leading: PopupMenuItem[], node: NodeSingular): void {
    const items: PopupMenuItem[] = [
      ...leading,
      { separator: true },
      { label: t('explorer.removeFromCanvas'), icon: 'x', action: () => { this.remove(node); } },
    ];
    const pos = clientPosOf(event);
    this.menu.open(pos.x, pos.y, items);
  }

  private remove(node: NodeSingular): void {
    node.remove();
    this.changed();
  }

  private replace(old: CollectionReturnValue, id: string, data: Record<string, unknown>): void {
    if (old.empty() || !this.cy) return;
    const node = old[0] as NodeSingular;
    const selected = node.selected();
    const position = { ...node.position() };
    const kept = { ...(node.data() as Record<string, unknown>) };
    node.remove();
    const added = this.cy.add({ group: 'nodes', data: { ...kept, ...data, id }, position });
    if (selected) added.select();
  }

  private addNode(id: string, card: Card, data: Record<string, unknown>, position: Point): CollectionReturnValue {
    const image = cardImage(card, this.cardTheme, (text, px, bold) => this.measure(text, px, bold));
    return this.cy!.add({
      group: 'nodes',
      data: { id, ...data, img: image.uri, w: image.width, h: image.height },
      position,
    });
  }

  private size(card: Card): Size {
    return { w: card.width, h: cardHeight(card.rows.length) };
  }

  private measure(text: string, px: number, bold: boolean): number {
    const ctx = this.measurer;
    if (!ctx) return text.length * px * 0.6;
    ctx.font = `${bold ? '600 ' : ''}${px}px ${this.cardTheme.font}, -apple-system, "Segoe UI", sans-serif`;
    return ctx.measureText(text).width;
  }

  private tagCard(tag: string): Card {
    const model = this.model!;
    const settings = this.settings!;
    if (!settings.customColors && this.facets?.model !== model) {
      this.facets = {
        model,
        colors: facetColors([...model.entries.values()].flatMap(entry => (entry.facet ? [entry.facet] : []))),
      };
    }
    return explorerTagCard({
      model,
      tag,
      settings,
      colors: this.colors,
      ...(this.facets ? { facets: this.facets.colors } : {}),
    });
  }

  private noteCard(path: string): Card {
    return explorerNoteCard(path, this.mtime(path), this.colors);
  }

  private groupCard(tag: string, notes: readonly DatedNote[]): Card {
    return explorerGroupCard(tag, notes, this.colors);
  }

  private cardOf(node: NodeSingular): Card | undefined {
    const type = node.data('type') as string;
    if (type === 'tag') {
      const tag = node.data('tag') as string;
      return this.model?.entries.has(tag) ? this.tagCard(tag) : undefined;
    }
    if (type === 'note') {
      return this.noteCard(node.data('path') as string);
    }
    if (type === 'group') {
      return this.groupCard(node.data('tag') as string, node.data('notes') as DatedNote[]);
    }
    return undefined;
  }

  private redraw(node: NodeSingular): void {
    const card = this.cardOf(node);
    if (!card) return;
    const image = cardImage(card, this.cardTheme, (text, px, bold) => this.measure(text, px, bold));
    node.data({ img: image.uri, w: image.width, h: image.height });
  }

  private syncEdges(): void {
    const cy = this.cy;
    const model = this.model;
    if (!cy || !model) return;
    const wanted = new Map(canvasEdges(model, this.onCanvas()).map(edge => [edge.id, edge]));
    cy.edges().filter(edge => !wanted.has(edge.id())).remove();
    for (const edge of wanted.values()) {
      if (cy.getElementById(edge.id).nonempty()) continue;
      cy.add({ group: 'edges', data: { ...edge } });
    }
  }

  private style(): StylesheetJson {
    const { line, accent } = this.colors;
    return [
      {
        selector: 'node',
        style: {
          shape: 'round-rectangle',
          width: 'data(w)',
          height: 'data(h)',
          'background-image': 'data(img)',
          'background-fit': 'none',
          'background-clip': 'none',
          'background-opacity': 0,
          'border-width': 0,
        },
      },
      {
        selector: 'node:selected',
        style: {
          'overlay-color': accent,
          'overlay-opacity': 0.18,
          'overlay-padding': 4,
          'overlay-shape': 'round-rectangle',
        },
      },
      { selector: 'node:active', style: { 'overlay-opacity': 0 } },
      { selector: 'edge', style: { width: 1, 'line-color': line, 'curve-style': 'bezier', opacity: 0.8 } },
      {
        selector: 'edge[kind="broader"]',
        style: { width: 2, 'line-color': line, 'target-arrow-shape': 'triangle', 'target-arrow-color': line, opacity: 1 },
      },
      {
        selector: 'edge[kind="related"]',
        style: { width: 1.6, 'line-style': 'dashed', 'line-dash-pattern': [6, 4], 'line-color': accent, opacity: 1 },
      },
    ];
  }
}
