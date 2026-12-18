import {
  buildMindMapData,
  computeMindMapBright,
  focusFlagsFromMode,
  mindmapAncestorsToExpand,
  t,
  vaultData,
  type FitInsets,
  type GraphMode,
  type MindMapData,
  type NativeData,
  type ViewSettings,
} from 'tag-ontology/view';
import {
  readDefaultGraphTheme,
  type GraphHostAdapter,
  type SharedGraphStatePatch,
} from '@tag-ontology/ui/adapter';
import { GraphControls, GraphLegend } from '@tag-ontology/ui/controls';
import type { ExplorerGraphCanvas } from '@tag-ontology/ui/explorer';
import { ForceGraph2DCanvas } from '@tag-ontology/ui/graph2d';
import type { ForceGraph3DCanvas } from '@tag-ontology/ui/graph3d';
import type { MindMapCanvas } from '@tag-ontology/ui/mindmap';
import type {
  GraphHostMessage,
  GraphSettingsPatch,
  GraphState,
  GraphStatePatch,
  GraphWebviewMessage,
  Snapshot,
} from '../messages.ts';
import { PopupMenu } from './context-menu.ts';
import { el } from './dom.ts';
import { iconButton, type IconName } from './icons.ts';
import { loadModel, searchSuggestions, tagColor, type Loaded } from './model.ts';
import { createVsCodeGraphAdapter } from './ui-adapter.ts';

type ModeLabelKey =
  | 'graph.mode.force'
  | 'graph.mode.mindmap'
  | 'graph.mode.tree'
  | 'graph.mode.treeHorizontal'
  | 'graph.mode.3d'
  | 'views.explorerTitle';

const MODES: readonly [GraphMode, IconName, ModeLabelKey][] = [
  ['force', 'share-2', 'graph.mode.force'],
  ['mindmap', 'brain-circuit', 'graph.mode.mindmap'],
  ['tree', 'network', 'graph.mode.tree'],
  ['tree-horizontal', 'list-tree', 'graph.mode.treeHorizontal'],
  ['3d', 'box', 'graph.mode.3d'],
  ['explorer', 'waypoints', 'views.explorerTitle'],
];

const is2DCanvas = (mode: GraphMode): boolean =>
  mode === 'force' || mode === 'tree' || mode === 'tree-horizontal';

const allowedLayout = (mode: GraphMode, settings: ViewSettings): GraphMode => {
  if (mode === 'tree' && !settings.enableTree) return 'force';
  if (mode === 'tree-horizontal' && !settings.enableTreeHorizontal) return 'force';
  if (mode === '3d' && !settings.enable3d) return 'force';
  if (mode === 'explorer' && !settings.enableExplorer) return 'force';
  return mode;
};

const toggleExpanded = (expanded: readonly string[], tag: string): string[] =>
  expanded.includes(tag) ? expanded.filter(item => item !== tag) : [...expanded, tag];

/** Thin VS Code Webview coordinator over shared `@tag-ontology/ui` graph canvases, controls, and legend. */
export class GraphView {
  private readonly container: HTMLElement;
  private readonly stage: HTMLElement;
  private readonly overlay: HTMLElement;
  private readonly toolsEl: HTMLElement;
  private readonly actionsEl: HTMLElement;
  private readonly legendEl: HTMLElement;
  private readonly statusEl: HTMLElement;
  private readonly recenterEl: HTMLElement;
  private readonly adapter: GraphHostAdapter;
  private readonly legend: GraphLegend;
  private readonly controls: GraphControls;
  private readonly graph2d: ForceGraph2DCanvas;
  private readonly notesBtn: HTMLButtonElement;
  private readonly relatedBtn: HTMLButtonElement;
  private readonly checkBtn: HTMLButtonElement;
  private readonly collapseBtn: HTMLButtonElement;
  private readonly expandBtn: HTMLButtonElement;
  private readonly fitBtn: HTMLButtonElement;
  private readonly homeBtn: HTMLButtonElement;
  private readonly recenterBtn: HTMLButtonElement;
  private readonly modeButtons = new Map<GraphMode, HTMLButtonElement>();
  private readonly menu = new PopupMenu();

  private mindmap: MindMapCanvas | undefined;
  private graph3d: ForceGraph3DCanvas | undefined;
  private explorer: ExplorerGraphCanvas | undefined;
  private loadingMindMap: Promise<void> | undefined;
  private loadingGraph3D: Promise<void> | undefined;
  private loadingExplorer: Promise<void> | undefined;
  private pendingCenterTag: string | undefined;
  private destroyed = false;

  private settings: ViewSettings | undefined;
  private snapshot: Snapshot | undefined;
  private loaded: Loaded | undefined;
  private cachedBase: { snapshot: Snapshot; base: NativeData } | undefined;
  private state: GraphState | undefined;
  private selectedTag: string | null = null;
  private centeredTag: string | undefined;
  private moved = false;
  private lastLayout: GraphMode | undefined;
  private pendingFit = false;
  private pendingReset2D = false;

  private mindmapRoot: string | undefined;
  private mindmapExpanded: string[] = [];
  private mindmapAnchor: string | undefined;
  private mindmapData: MindMapData | undefined;

  private readonly themeObserver: MutationObserver | undefined;

  constructor(root: HTMLElement, private readonly post: (message: GraphWebviewMessage) => void) {
    this.container = el(root, 'div', { cls: 'tag-ontology-2d' });
    this.stage = el(this.container, 'div', { cls: 'tag-ontology-2d-stage' });
    this.overlay = el(this.container, 'div', { cls: 'tag-ontology-overlay' });

    this.adapter = createVsCodeGraphAdapter(this.menu, {
      openNote: path => {
        if (this.snapshot) {
          this.post({ type: 'open-document', source: this.snapshot.source, path });
        }
      },
      onOpenCheck: () => {
        this.post({ type: 'open-check' });
      },
    });

    const tools = (this.toolsEl = el(this.overlay, 'div', { cls: 'tag-ontology-tools' }));
    this.notesBtn = iconButton(tools, 'file-text', t('graph.toggle.notes'), () => {
      if (!this.state || (this.state.layout !== 'force' && this.state.layout !== '3d')) return;
      this.applyPatch({ showNotes: !this.state.showNotes });
    });
    this.notesBtn.classList.add('tag-ontology-icon', 'tag-ontology-toggle');
    this.relatedBtn = iconButton(tools, 'link', t('graph.toggle.related'), () => {
      if (!this.state || this.state.layout === 'explorer') return;
      this.applyPatch({ showRelated: !this.state.showRelated });
    });
    this.relatedBtn.classList.add('tag-ontology-icon', 'tag-ontology-toggle');
    el(tools, 'div', { cls: 'tag-ontology-separator' });
    this.checkBtn = iconButton(tools, 'book-open-check', t('graph.dictionaryCheck'), () => {
      this.post({ type: 'open-check' });
    });
    this.checkBtn.classList.add('tag-ontology-icon');
    el(tools, 'div', { cls: 'tag-ontology-separator' });

    const layouts = el(tools, 'div', { cls: 'tag-ontology-layouts' });
    for (const [mode, icon, labelKey] of MODES) {
      const btn = iconButton(layouts, icon, t('graph.modeTooltip', { name: t(labelKey) }), () => {
        if (!this.state || this.state.layout === mode) return;
        this.applyPatch({ layout: mode });
      });
      btn.classList.add('tag-ontology-icon');
      btn.addEventListener('contextmenu', event => {
        event.preventDefault();
        this.menu.open(
          event.clientX,
          event.clientY,
          [
            {
              label: t('graph.openInNewTab'),
              icon: 'external-link',
              action: () => {
                this.post({ type: 'open-graph', layout: mode, newTab: true });
              },
            },
          ],
          btn,
        );
      });
      this.modeButtons.set(mode, btn);
    }

    const actions = (this.actionsEl = el(this.overlay, 'div', { cls: 'tag-ontology-actions' }));
    this.collapseBtn = iconButton(actions, 'chevrons-down-up', t('graph.collapseAll'), () => {
      if (!this.loaded?.model || this.state?.layout === 'explorer') return;
      if (this.state?.layout === 'mindmap') {
        if (!this.mindmapRoot) return;
        this.mindmapExpanded = [];
        this.mindmap?.requestFit();
        this.post({ type: 'mindmap-expanded', expanded: [] });
        this.rebuild();
        return;
      }
      this.pendingFit = true;
      this.applyPatch({ expanded: [] });
    });
    this.collapseBtn.classList.add('tag-ontology-icon');
    this.expandBtn = iconButton(actions, 'chevrons-up-down', t('graph.expandAll'), () => {
      if (!this.loaded?.model || this.state?.layout === 'explorer') return;
      if (this.state?.layout === 'mindmap') {
        if (!this.mindmapRoot) return;
        this.mindmapExpanded = [this.mindmapRoot, ...this.loaded.model.descendants(this.mindmapRoot)];
        this.mindmap?.requestFit();
        this.post({ type: 'mindmap-expanded', expanded: this.mindmapExpanded });
        this.rebuild();
        return;
      }
      this.pendingFit = true;
      this.applyPatch({ expanded: [...this.loaded.model.entries.keys()] });
    });
    this.expandBtn.classList.add('tag-ontology-icon');
    this.fitBtn = iconButton(actions, 'scan', t('graph.fit'), () => {
      this.fit();
    });
    this.fitBtn.classList.add('tag-ontology-icon');
    this.homeBtn = iconButton(actions, 'home', t('graph.changeStartTag'), () => {
      this.onHomeAction();
    });
    this.homeBtn.classList.add('tag-ontology-icon', 'tag-ontology-after-divider');
    this.homeBtn.hidden = true;

    this.recenterEl = el(this.overlay, 'div', { cls: 'tag-ontology-recenter' });
    this.recenterEl.hidden = true;
    this.recenterBtn = iconButton(this.recenterEl, 'locate-fixed', t('graph.centerSelected'), () => {
      if (this.selectedTag) this.centerTag(this.selectedTag);
    });
    this.recenterBtn.classList.add('tag-ontology-icon');

    const legendEl = (this.legendEl = el(this.overlay, 'div', { cls: 'tag-ontology-legend' }));
    this.legend = new GraphLegend(legendEl, this.adapter, {
      choosePalette: key => {
        this.post({ type: 'choose-palette', key });
      },
      setColor: (depth, color) => {
        this.post({ type: 'set-palette-color', depth, color });
      },
      savePalette: () => {
        this.post({ type: 'save-palette' });
      },
    });

    this.statusEl = el(this.overlay, 'div', { cls: 'tag-ontology-status', attrs: { role: 'status' } });

    this.controls = new GraphControls(this.container, this.adapter, {
      onPatch: patch => {
        this.applyPatch(this.toVsCodePatch(patch));
      },
      onSettingsPatch: patch => {
        this.applySettingsPatch(patch);
      },
    });

    this.graph2d = new ForceGraph2DCanvas(this.stage, this.adapter, {
      onClickTag: (tag, double) => {
        this.selectedTag = tag;
        this.syncRecenter();
        this.post({ type: 'click-tag', tag, double });
      },
      onOpenNote: path => {
        if (this.snapshot) {
          this.post({ type: 'open-document', source: this.snapshot.source, path });
        }
      },
      onStatusChange: text => {
        if (!this.state || is2DCanvas(this.state.layout)) {
          this.statusEl.textContent = text;
        }
      },
      onMoveChange: () => {
        if (!this.state || is2DCanvas(this.state.layout)) {
          this.syncRecenter();
        }
      },
      getFitInsets: () => this.fitInsets(),
    });

    if (typeof MutationObserver !== 'undefined') {
      this.themeObserver = new MutationObserver(() => {
        this.graph2d.refreshTheme();
        this.explorer?.refreshTheme();
        const theme = this.adapter.readTheme?.(document) ?? readDefaultGraphTheme(document);
        this.graph3d?.refreshTheme(theme.colors, theme.font);
      });
      this.themeObserver.observe(document.body, { attributes: true, attributeFilter: ['class', 'style'] });
    }
  }

  handleMessage(message: GraphHostMessage): void {
    switch (message.type) {
      case 'settings':
        this.setSettings(message.settings);
        break;
      case 'snapshot':
        this.setSnapshot(message.snapshot);
        break;
      case 'state':
        this.setState(message.state);
        break;
      case 'selection':
        this.setSelection(message.tag);
        break;
      case 'center-tag':
        this.centerTag(message.tag);
        break;
      case 'toggle-expand':
        if (this.state?.layout === 'mindmap' && this.loaded?.model && this.mindmapRoot) {
          this.mindmapAnchor = this.mindmapData?.resolved?.idOf.get(message.tag);
          this.mindmapExpanded = toggleExpanded(this.mindmapExpanded, message.tag);
          this.post({ type: 'mindmap-expanded', expanded: this.mindmapExpanded });
          this.rebuild();
        }
        break;
      case 'tag-renamed':
        if (this.mindmapRoot === message.from) {
          this.mindmapRoot = message.to;
        }
        this.mindmapExpanded = [...new Set(this.mindmapExpanded.map(tag => (tag === message.from ? message.to : tag)))];
        this.explorer?.renameTag(message.from, message.to);
        break;
      case 'take-out-notes':
        this.explorer?.takeOut(message.tag, message.paths);
        break;
      case 'fit':
        this.fit();
        break;
    }
  }

  setSettings(settings: ViewSettings): void {
    this.settings = settings;
    if (!settings.enable3d && this.graph3d) {
      this.graph3d.destroy();
      this.graph3d = undefined;
    }
    if (!settings.enableExplorer && this.explorer) {
      this.explorer.destroy();
      this.explorer = undefined;
      this.post({ type: 'update-groups', groups: {} });
    }
    this.syncLabels();
    this.legend.render(settings);
    this.controls.syncSettings(settings);
    this.controls.refreshLocale();
    this.mindmap?.refreshLocale();
    this.explorer?.refreshLocale();
    this.graph3d?.refreshLocale();
    if (this.state) {
      this.state = { ...this.state, layout: allowedLayout(this.state.layout, settings) };
      this.controls.sync(this.state);
    }
    this.syncToolbar();
    this.rebuild();
  }

  setSnapshot(snapshot: Snapshot): void {
    const prevKey = this.loaded?.key;
    this.snapshot = snapshot;
    this.cachedBase = undefined;
    this.loaded = loadModel(snapshot, this.loaded);
    if (prevKey && prevKey !== this.loaded.key) {
      this.pendingReset2D = true;
      this.pendingFit = true;
      this.mindmapRoot = undefined;
      this.mindmapExpanded = [];
      this.mindmapAnchor = undefined;
      this.mindmap?.requestFit();
      this.graph3d?.resetData();
    }
    this.rebuild();
  }

  setState(state: GraphState): void {
    const next = this.settings ? { ...state, layout: allowedLayout(state.layout, this.settings) } : state;
    this.state = next;
    this.controls.sync(next);
    this.syncToolbar();
    this.rebuild();
  }

  setSelection(tag: string | null): void {
    this.selectedTag = tag;
    this.refreshHighlight();
    this.syncRecenter();
  }

  centerTag(tag: string): void {
    if (this.state?.layout === 'explorer') {
      if (this.explorer) {
        this.explorer.addTag(tag);
      } else {
        this.pendingCenterTag = tag;
        this.loadExplorer();
      }
      return;
    }
    if (this.state?.layout === '3d') {
      if (this.graph3d) {
        this.graph3d.focusOn(tag);
      } else {
        this.pendingCenterTag = tag;
        this.loadGraph3D();
      }
      return;
    }
    if (this.state?.layout === 'mindmap') {
      if (!this.loaded?.model) return;
      if (!this.mindmapRoot) {
        const startFrom = this.loaded.model.placed.has(tag) ? tag : undefined;
        this.mindmap?.updateStartSelection(startFrom);
        return;
      }
      if (!this.mindmapData?.resolved?.range.has(tag)) return;
      const expanded = mindmapAncestorsToExpand(this.loaded.model, this.mindmapExpanded, this.mindmapRoot, tag);
      if (expanded.length !== this.mindmapExpanded.length || expanded.some((item, i) => item !== this.mindmapExpanded[i])) {
        this.mindmapExpanded = expanded;
        this.post({ type: 'mindmap-expanded', expanded });
        this.rebuild();
      }
      const id = this.mindmapData.resolved.idOf.get(tag);
      if (!id) return;
      this.centeredTag = tag;
      this.moved = false;
      this.syncRecenter();
      this.mindmap?.focusOn(id);
      return;
    }
    this.graph2d.centerTag(tag);
    this.syncRecenter();
  }

  fit(duration = 350): void {
    if (this.state?.layout === 'explorer') {
      this.explorer?.fit();
      return;
    }
    if (this.state?.layout === '3d') {
      this.graph3d?.fit();
      return;
    }
    if (this.state?.layout === 'mindmap') {
      if (!this.mindmapRoot) return;
      this.moved = true;
      this.centeredTag = undefined;
      this.syncRecenter();
      this.mindmap?.fit();
      return;
    }
    this.graph2d.fit(duration);
    this.syncRecenter();
  }

  destroy(): void {
    this.destroyed = true;
    this.themeObserver?.disconnect();
    this.menu.destroy();
    this.legend.destroy();
    this.controls.destroy();
    this.mindmap?.destroy();
    this.graph3d?.destroy();
    this.explorer?.destroy();
    this.graph2d.destroy();
  }

  private getBaseData(snapshot: Snapshot): NativeData {
    if (this.cachedBase?.snapshot === snapshot) return this.cachedBase.base;
    const base = vaultData(snapshot.documents);
    this.cachedBase = { snapshot, base };
    return base;
  }

  private toVsCodePatch(patch: SharedGraphStatePatch): GraphStatePatch {
    const out: GraphStatePatch = {};
    if (patch.layout !== undefined) out.layout = patch.layout;
    if (patch.expanded !== undefined) out.expanded = patch.expanded;
    if (patch.showNotes !== undefined) out.showNotes = patch.showNotes;
    if (patch.showRelated !== undefined) out.showRelated = patch.showRelated;
    if (patch.filters !== undefined) {
      out.filters = {
        ...(patch.filters.search !== undefined && { search: patch.filters.search }),
        ...(patch.filters.orphans !== undefined && { orphans: patch.filters.orphans }),
      };
    }
    if (patch.display !== undefined) out.display = patch.display;
    if (patch.forces !== undefined) out.forces = patch.forces;
    return out;
  }

  private onHomeAction(): void {
    if (this.state?.layout === 'explorer') {
      this.explorer?.clearCanvas();
      return;
    }
    if (this.state?.layout === 'mindmap') {
      this.mindmapRoot = undefined;
      this.mindmapExpanded = [];
      this.mindmap?.requestFit();
      this.post({ type: 'mindmap-expanded', expanded: [] });
      this.rebuild();
    }
  }

  private loadExplorer(): void {
    if (this.explorer || this.loadingExplorer) return;
    this.loadingExplorer = import('@tag-ontology/ui/explorer')
      .then(({ ExplorerGraphCanvas: ExplorerCtor }) => {
        if (this.destroyed || this.explorer) return;
        this.explorer = new ExplorerCtor(this.container, this.adapter, {
          onClickTag: tag => {
            this.selectedTag = tag;
            this.post({ type: 'click-tag', tag, double: false });
          },
          onShowNote: path => {
            this.post({ type: 'show-note', path });
          },
          onOpenNote: path => {
            if (this.snapshot) {
              this.post({ type: 'open-document', source: this.snapshot.source, path });
            }
          },
          onShowGroup: (tag, notes) => {
            this.post({ type: 'show-group', tag, notes });
          },
          onGroupsChange: groups => {
            if (this.state?.layout === 'explorer') {
              this.post({ type: 'update-groups', groups });
            }
          },
          onStatusChange: text => {
            if (this.state?.layout === 'explorer') {
              this.statusEl.textContent = text;
            }
          },
          onMoveChange: () => {
            if (this.state?.layout === 'explorer') {
              this.syncRecenter();
            }
          },
        });
        this.container.insertBefore(this.explorer.el, this.overlay);
        if (this.state?.layout === 'explorer') {
          this.rebuild();
          if (this.pendingCenterTag !== undefined) {
            const tag = this.pendingCenterTag;
            this.pendingCenterTag = undefined;
            this.explorer.addTag(tag);
          }
        }
      })
      .finally(() => {
        this.loadingExplorer = undefined;
      });
  }

  private loadGraph3D(): void {
    if (this.graph3d || this.loadingGraph3D) return;
    this.loadingGraph3D = import('@tag-ontology/ui/graph3d')
      .then(({ ForceGraph3DCanvas: Graph3DCtor }) => {
        if (this.destroyed || this.graph3d) return;
        this.graph3d = new Graph3DCtor(this.container, {
          onClickTag: (tag, double) => {
            this.selectedTag = tag;
            this.centeredTag = tag;
            this.moved = false;
            this.refreshHighlight();
            this.syncRecenter();
            this.post({ type: 'click-tag', tag, double });
          },
          onOpenNote: path => {
            if (this.snapshot) {
              this.post({ type: 'open-document', source: this.snapshot.source, path });
            }
          },
          onMoveChange: () => {
            if (this.state?.layout === '3d') {
              this.syncRecenter();
            }
          },
          onStatusChange: text => {
            if (this.state?.layout === '3d') {
              this.statusEl.textContent = text;
            }
          },
        });
        this.container.insertBefore(this.graph3d.el, this.overlay);
        if (this.state?.layout === '3d') {
          this.rebuild();
          if (this.pendingCenterTag !== undefined) {
            const tag = this.pendingCenterTag;
            this.pendingCenterTag = undefined;
            this.graph3d.focusOn(tag);
          }
        }
      })
      .finally(() => {
        this.loadingGraph3D = undefined;
      });
  }

  private loadMindMap(): void {
    if (this.mindmap || this.loadingMindMap) return;
    this.loadingMindMap = import('@tag-ontology/ui/mindmap')
      .then(({ MindMapCanvas: MindMapCtor }) => {
        if (this.destroyed || this.mindmap) return;
        this.mindmap = new MindMapCtor(this.container, {
          select: tag => {
            this.selectedTag = tag;
            this.centeredTag = tag;
            this.moved = false;
            this.refreshHighlight();
            this.syncRecenter();
            this.post({ type: 'click-tag', tag, double: false });
          },
          toggle: tag => {
            if (!this.loaded?.model || !this.mindmapRoot) return;
            this.mindmapAnchor = this.mindmapData?.resolved?.idOf.get(tag);
            this.mindmapExpanded = toggleExpanded(this.mindmapExpanded, tag);
            this.post({ type: 'mindmap-expanded', expanded: this.mindmapExpanded });
            this.rebuild();
          },
          choose: tag => {
            if (!tag || !this.loaded?.model?.placed.has(tag)) return;
            this.mindmapRoot = tag;
            this.mindmapExpanded = [];
            this.centeredTag = tag;
            this.moved = false;
            this.post({ type: 'mindmap-expanded', expanded: [] });
            this.rebuild();
          },
          suggest: query => {
            const model = this.loaded?.model;
            if (!model) return [];
            return searchSuggestions(model, query, 20)
              .filter(item => model.placed.has(item.tag))
              .slice(0, 10);
          },
          color: tag => {
            if (!this.settings?.customColors || !this.loaded?.model) return undefined;
            return tagColor(this.settings, this.loaded.model, tag);
          },
          onMove: () => {
            if (this.state?.layout === 'mindmap' && !this.moved) {
              this.moved = true;
              this.syncRecenter();
            }
          },
        });
        this.container.insertBefore(this.mindmap.el, this.overlay);
        if (this.state?.layout === 'mindmap') {
          this.mindmap.requestFit();
          this.rebuild();
        }
      })
      .finally(() => {
        this.loadingMindMap = undefined;
      });
  }

  private applyPatch(patch: GraphStatePatch): void {
    if (!this.state) return;
    const next: GraphState = {
      ...this.state,
      ...patch,
      filters: { ...this.state.filters, ...patch.filters },
      display: { ...this.state.display, ...patch.display },
      forces: { ...this.state.forces, ...patch.forces },
    };
    this.state = next;
    this.controls.sync(next);
    this.syncToolbar();
    this.rebuild();
    this.post({ type: 'save-state', patch });
  }

  private applySettingsPatch(patch: GraphSettingsPatch): void {
    if (this.settings) {
      const nextFocusMode = patch.focusMode ?? this.settings.focusMode;
      this.settings = {
        ...this.settings,
        ...patch,
        ...(patch.focusMode !== undefined && focusFlagsFromMode(nextFocusMode)),
      };
      this.controls.syncSettings(this.settings);
      this.rebuild();
    }
    this.post({ type: 'update-settings', patch });
  }

  private fitInsets(): FitInsets {
    const compact = this.overlay.classList.contains('is-compact');
    const left = compact && this.legendEl.hidden ? 48 : 92;
    const right = 88;
    const top = compact ? (this.toolsEl.offsetHeight || 34) + 36 : 52;
    const statusH = this.statusEl.offsetHeight || 18;
    const actionsH = this.actionsEl.offsetHeight || 46;
    const bottom = 12 + statusH + 12 + actionsH + 34;
    return { top, right, bottom, left };
  }

  private syncLabels(): void {
    this.notesBtn.setAttribute('aria-label', t('graph.toggle.notes'));
    this.relatedBtn.setAttribute('aria-label', t('graph.toggle.related'));
    this.relatedBtn.title = t('graph.toggle.related');
    this.checkBtn.setAttribute('aria-label', t('graph.dictionaryCheck'));
    this.checkBtn.title = t('graph.dictionaryCheck');
    this.collapseBtn.setAttribute('aria-label', t('graph.collapseAll'));
    this.collapseBtn.title = t('graph.collapseAll');
    this.expandBtn.setAttribute('aria-label', t('graph.expandAll'));
    this.expandBtn.title = t('graph.expandAll');
    this.fitBtn.setAttribute('aria-label', t('graph.fit'));
    this.fitBtn.title = t('graph.fit');
    this.homeBtn.setAttribute('aria-label', t('graph.changeStartTag'));
    this.homeBtn.title = t('graph.changeStartTag');
    this.recenterBtn.setAttribute('aria-label', t('graph.centerSelected'));
    this.recenterBtn.title = t('graph.centerSelected');
    for (const [mode, , labelKey] of MODES) {
      const btn = this.modeButtons.get(mode);
      if (!btn) continue;
      const tip = t('graph.modeTooltip', { name: t(labelKey) });
      btn.setAttribute('aria-label', tip);
      btn.title = tip;
    }
  }

  private syncToolbar(): void {
    const state = this.state;
    const settings = this.settings;
    if (!state || !settings) return;

    const inExplorer = state.layout === 'explorer';
    const inMindmap = state.layout === 'mindmap';
    this.controls.setHidden(inExplorer);

    const disableNotes = state.layout !== 'force' && state.layout !== '3d';
    this.notesBtn.disabled = disableNotes;
    this.notesBtn.setAttribute('aria-disabled', String(disableNotes));
    this.notesBtn.classList.toggle('is-active', !disableNotes && state.showNotes);
    this.notesBtn.setAttribute('aria-pressed', String(!disableNotes && state.showNotes));
    const notesLabel = inExplorer ? t('explorer.notUsed') : disableNotes ? t('graph.notesHiddenInTree') : t('graph.toggle.notes');
    this.notesBtn.title = notesLabel;
    this.notesBtn.setAttribute('aria-label', inExplorer ? t('explorer.notUsed') : t('graph.toggle.notes'));

    this.relatedBtn.disabled = inExplorer;
    this.relatedBtn.setAttribute('aria-disabled', String(inExplorer));
    this.relatedBtn.classList.toggle('is-active', !inExplorer && state.showRelated);
    this.relatedBtn.setAttribute('aria-pressed', String(!inExplorer && state.showRelated));
    const relatedLabel = inExplorer ? t('explorer.notUsed') : t('graph.toggle.related');
    this.relatedBtn.title = relatedLabel;
    this.relatedBtn.setAttribute('aria-label', relatedLabel);

    for (const [mode, btn] of this.modeButtons) {
      const shown =
        mode === 'force' ||
        mode === 'mindmap' ||
        (mode === 'tree'
          ? settings.enableTree
          : mode === 'tree-horizontal'
            ? settings.enableTreeHorizontal
            : mode === '3d'
              ? settings.enable3d
              : settings.enableExplorer);
      btn.hidden = !shown;
      const active = state.layout === mode;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    }

    const hasModel = !!this.loaded?.model;
    const canAct = hasModel && !inExplorer && (!inMindmap || !!this.mindmapRoot);
    this.collapseBtn.disabled = !canAct;
    this.collapseBtn.setAttribute('aria-disabled', String(!canAct));
    this.collapseBtn.title = inExplorer ? t('explorer.notUsed') : t('graph.collapseAll');
    this.collapseBtn.setAttribute('aria-label', inExplorer ? t('explorer.notUsed') : t('graph.collapseAll'));
    this.expandBtn.disabled = !canAct;
    this.expandBtn.setAttribute('aria-disabled', String(!canAct));
    this.expandBtn.title = inExplorer ? t('explorer.notUsed') : t('graph.expandAll');
    this.expandBtn.setAttribute('aria-label', inExplorer ? t('explorer.notUsed') : t('graph.expandAll'));
    this.fitBtn.disabled = !hasModel || (inMindmap && !this.mindmapRoot);
    this.homeBtn.hidden = !hasModel || (!inExplorer && (!inMindmap || !this.mindmapRoot));
    const homeLabel = inExplorer ? t('explorer.clearCanvas') : t('graph.changeStartTag');
    this.homeBtn.title = homeLabel;
    this.homeBtn.setAttribute('aria-label', homeLabel);
  }

  private syncRecenter(): void {
    if (this.state?.layout === 'explorer') {
      this.recenterEl.hidden = !this.explorer?.canRecenter(this.selectedTag);
      return;
    }
    if (this.state?.layout === '3d') {
      this.recenterEl.hidden = !this.graph3d?.canRecenter(this.selectedTag);
      return;
    }
    if (this.state?.layout === 'mindmap') {
      const visible = !!this.mindmapRoot && !!this.selectedTag && !!this.mindmapData?.resolved?.visible.has(this.selectedTag);
      this.recenterEl.hidden = !visible || (!this.moved && this.centeredTag === this.selectedTag);
      return;
    }
    this.recenterEl.hidden = !this.graph2d.canRecenter(this.selectedTag);
  }

  private refreshHighlight(): void {
    if (this.state?.layout === 'explorer') {
      this.explorer?.setSelected(this.selectedTag);
      return;
    }
    if (this.state?.layout === '3d') {
      this.graph3d?.setSelected(this.selectedTag);
      return;
    }
    if (this.state?.layout === 'mindmap') {
      if (!this.loaded?.model || !this.settings || !this.mindmapData) return;
      if (!this.mindmapRoot) {
        const startFrom = this.selectedTag && this.loaded.model.placed.has(this.selectedTag) ? this.selectedTag : undefined;
        this.mindmap?.updateStartSelection(startFrom);
        return;
      }
      const selectedId = this.selectedTag ? this.mindmapData.resolved?.idOf.get(this.selectedTag) : undefined;
      const bright = computeMindMapBright({
        model: this.loaded.model,
        data: this.mindmapData.data,
        resolved: this.mindmapData.resolved,
        settings: this.settings,
        selectedTag: this.selectedTag,
      });
      this.mindmap?.paint(selectedId, bright);
      return;
    }
    this.graph2d.setSelection(this.selectedTag);
  }

  private rebuild(): void {
    const snapshot = this.snapshot;
    const settings = this.settings;
    const state = this.state;
    const loaded = this.loaded;
    if (!snapshot || !settings || !state || !loaded) return;

    if (!loaded.model) {
      this.mindmapData = undefined;
      this.stage.hidden = !is2DCanvas(state.layout);
      this.graph2d.setVisible(false);
      this.mindmap?.setVisible(false);
      this.graph3d?.setVisible(false);
      this.explorer?.setVisible(false);
      this.statusEl.textContent = loaded.missing
        ? t('sidebar.notFoundTitle')
        : loaded.error ?? t('sidebar.loadErrorTitle');
      this.syncToolbar();
      this.syncRecenter();
      return;
    }

    if (state.layout === 'explorer') {
      const entering = this.lastLayout !== 'explorer';
      this.lastLayout = state.layout;
      this.container.classList.remove('is-mindmap');
      this.stage.hidden = true;
      this.graph2d.setVisible(false);
      this.mindmap?.setVisible(false);
      this.graph3d?.setVisible(false);
      const explorer = this.explorer;
      if (!explorer) {
        this.statusEl.textContent = t('graph.loadingGraph');
        this.syncToolbar();
        this.syncRecenter();
        this.loadExplorer();
        return;
      }
      explorer.setVisible(true);
      explorer.setSelected(this.selectedTag);
      explorer.update({
        sourceKey: snapshot.source,
        model: loaded.model,
        documents: snapshot.documents.map(doc => ({ path: doc.path, mtime: doc.mtime ?? 0 })),
        settings,
      });
      if (entering) {
        this.post({ type: 'update-groups', groups: explorer.currentGroups() });
      }
      this.statusEl.textContent = explorer.statusText();
      this.syncToolbar();
      this.syncRecenter();
      return;
    }

    const leavingExplorer = this.lastLayout === 'explorer';
    this.explorer?.setVisible(false);
    if (leavingExplorer) {
      this.post({ type: 'update-groups', groups: {} });
    }

    if (state.layout === 'mindmap') {
      const entering = this.lastLayout !== 'mindmap';
      this.lastLayout = state.layout;
      this.graph3d?.setVisible(false);
      this.container.classList.add('is-mindmap');
      this.stage.hidden = true;
      this.graph2d.setVisible(false);
      if (this.mindmapRoot && !loaded.model.placed.has(this.mindmapRoot)) {
        this.mindmapRoot = undefined;
        this.mindmapExpanded = [];
      }
      const data = buildMindMapData({
        model: loaded.model,
        base: this.getBaseData(snapshot),
        settings,
        ...(this.mindmapRoot !== undefined && { root: this.mindmapRoot }),
        expanded: this.mindmapExpanded,
        showRelated: state.showRelated,
        selectedTag: this.selectedTag,
        filters: state.filters,
        ...(this.mindmapAnchor !== undefined && { anchor: this.mindmapAnchor }),
      });
      this.mindmapAnchor = undefined;
      this.mindmapData = data;
      const bright = computeMindMapBright({
        model: loaded.model,
        data: data.data,
        resolved: data.resolved,
        settings,
        selectedTag: this.selectedTag,
      });
      const mindmap = this.mindmap;
      if (!mindmap) {
        this.statusEl.textContent = t('graph.loadingGraph');
        this.syncToolbar();
        this.syncRecenter();
        this.loadMindMap();
        return;
      }
      if (entering) mindmap.requestFit();
      mindmap.setVisible(true);
      mindmap.draw(data, bright);
      this.statusEl.textContent = data.statusText;
      this.syncToolbar();
      this.syncRecenter();
      return;
    }

    if (state.layout === '3d') {
      this.lastLayout = state.layout;
      this.container.classList.remove('is-mindmap');
      this.stage.hidden = true;
      this.graph2d.setVisible(false);
      this.mindmap?.setVisible(false);
      const graph3d = this.graph3d;
      if (!graph3d) {
        this.statusEl.textContent = t('graph.loadingGraph');
        this.syncToolbar();
        this.syncRecenter();
        this.loadGraph3D();
        return;
      }
      const fitDelay = this.pendingFit ? 900 : undefined;
      this.pendingFit = false;
      const theme = this.adapter.readTheme?.(document) ?? readDefaultGraphTheme(document);
      graph3d.setSelected(this.selectedTag);
      graph3d.setVisible(true);
      graph3d.update({
        model: loaded.model,
        base: this.getBaseData(snapshot),
        settings,
        state,
        theme: theme.colors,
        font: theme.font,
        selectedTag: this.selectedTag,
        ...(fitDelay !== undefined && { fitDelay }),
      });
      this.statusEl.textContent = graph3d.statusText();
      this.syncToolbar();
      this.syncRecenter();
      return;
    }

    this.lastLayout = state.layout;
    this.graph3d?.setVisible(false);
    this.mindmap?.setVisible(false);
    this.container.classList.remove('is-mindmap');
    this.stage.hidden = false;
    this.graph2d.setVisible(true);
    const pendingFit = this.pendingFit;
    const resetData = this.pendingReset2D;
    this.pendingFit = false;
    this.pendingReset2D = false;
    this.graph2d.update({
      model: loaded.model,
      base: this.getBaseData(snapshot),
      settings,
      state,
      selectedTag: this.selectedTag,
      fitOnUpdate: pendingFit,
      resetData,
    });
    this.statusEl.textContent = this.graph2d.statusText();
    this.syncToolbar();
    this.syncRecenter();
  }
}
