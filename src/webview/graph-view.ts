import ForceGraph from 'force-graph';
import { cssColorToHex, focusFlagsFromMode, t, type ViewSettings } from 'tag-ontology/view';
import type {
  GraphHostMessage,
  GraphMode,
  GraphSettingsPatch,
  GraphState,
  GraphStatePatch,
  GraphWebviewMessage,
  Snapshot,
} from '../messages.ts';
import { PopupMenu } from './context-menu.ts';
import { el } from './dom.ts';
import { ExplorerView } from './explorer-view.ts';
import { GraphControls } from './graph-controls.ts';
import { GraphLegend } from './graph-legend.ts';
import {
  buildGraph2D,
  computeCenterTransform,
  computeFitTransform,
  computeHighlight,
  labelOpacity2D,
  linkStyle2D,
  nodeColor2D,
  sameShape2D,
  type FitInsets,
  type GraphLink2D,
  type GraphNode2D,
  type GraphThemeColors,
  type HighlightState,
} from './graph-model.ts';
import { Graph3DView } from './graph3d-view.ts';
import { iconButton, type IconName } from './icons.ts';
import {
  buildMindMapData,
  computeMindMapBright,
  mindmapAncestorsToExpand,
  type MindMapData,
} from './mindmap-model.ts';
import { MindMapView } from './mindmap-view.ts';
import { loadModel, searchSuggestions, tagColor, type Loaded } from './model.ts';

type GraphInstance = ForceGraph<GraphNode2D, GraphLink2D>;
interface ChargeForce {
  strength(value: number): unknown;
}
interface LinkForce {
  distance(value: number): LinkForce;
  strength(value: number | ((link: GraphLink2D) => number)): unknown;
}

interface ViewportSnapshot {
  zoom: number;
  x: number;
  y: number;
  width: number;
  height: number;
  nodeKey: string;
  positions: Map<string, { x: number; y: number }>;
}

const DOUBLE_CLICK_MS = 200;
const SINGLE_CLICK_WAIT_MS = 250;
const SPRING_MS = 450;
const ALPHA_MIN = 0.001;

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

const FALLBACK_THEME: GraphThemeColors = {
  background: '#1e1e1e',
  note: '#b8b8b8',
  tag: '#55c26a',
  line: '#5a5a5a',
  text: '#dadada',
  accent: '#8b6cef',
};

function readTheme(): { colors: GraphThemeColors; font: string } {
  if (typeof getComputedStyle !== 'function') {
    return { colors: FALLBACK_THEME, font: 'sans-serif' };
  }
  const style = getComputedStyle(document.body);
  const hex = (name: string, fallback: string) => {
    const raw = style.getPropertyValue(name);
    return (raw ? cssColorToHex(raw) : undefined) ?? fallback;
  };
  return {
    colors: {
      background: hex('--graph-bg', FALLBACK_THEME.background),
      note: hex('--graph-node', FALLBACK_THEME.note),
      tag: hex('--graph-node-tag', FALLBACK_THEME.tag),
      line: hex('--graph-line', FALLBACK_THEME.line),
      text: hex('--graph-text', FALLBACK_THEME.text),
      accent: hex('--color-accent', FALLBACK_THEME.accent),
    },
    font: style.fontFamily || 'sans-serif',
  };
}

/** Interactive 2D graph webview controller built on `force-graph`. */
export class GraphView {
  private readonly container: HTMLElement;
  private readonly stage: HTMLElement;
  private readonly overlay: HTMLElement;
  private readonly toolsEl: HTMLElement;
  private readonly actionsEl: HTMLElement;
  private readonly legendEl: HTMLElement;
  private readonly statusEl: HTMLElement;
  private readonly recenterEl: HTMLElement;
  private readonly legend: GraphLegend;
  private readonly controls: GraphControls;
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
  private readonly graph: GraphInstance;
  private mindmap?: MindMapView;
  private graph3d?: Graph3DView | undefined;
  private explorer?: ExplorerView | undefined;

  private settings?: ViewSettings;
  private snapshot?: Snapshot;
  private loaded?: Loaded;
  private state?: GraphState;
  private selectedTag: string | null = null;
  private centeredTag?: string | undefined;
  private moved = false;

  private mindmapRoot?: string | undefined;
  private mindmapExpanded: string[] = [];
  private mindmapAnchor?: string | undefined;
  private mindmapData?: MindMapData | undefined;

  private theme: GraphThemeColors = FALLBACK_THEME;
  private font = 'sans-serif';
  private nodesById = new Map<string, GraphNode2D>();
  private nodeColors = new Map<string, { fill: string; alpha: number }>();
  private links: GraphLink2D[] = [];
  private resolved: ReturnType<typeof buildGraph2D>['resolved'] | undefined;
  private base: ReturnType<typeof buildGraph2D>['base'] | undefined;
  private data: ReturnType<typeof buildGraph2D>['data'] | undefined;
  private treeHome = new Map<string, { x: number; y: number }>();
  private highlight: HighlightState = { hovered: false };
  private hoverId?: string | undefined;
  private hasShape = false;
  private builtLayout: GraphMode | undefined;
  private nodeKey = '';
  private lastForcesKey = '';
  private lastLayout?: GraphMode;
  private viewports = new Map<GraphMode, ViewportSnapshot>();
  private gravityNodes: GraphNode2D[] = [];

  private lastClick?: { id: string; at: number } | undefined;
  private singleClickTimer: ReturnType<typeof setTimeout> | undefined;
  private fitTimer: ReturnType<typeof setTimeout> | undefined;
  private userInteracting = false;
  private suppressZoomTrack = false;
  private wheelTimer: ReturnType<typeof setTimeout> | undefined;
  private pendingFit = false;
  private springs = new Map<string, number>();
  private tempPinned = new Set<GraphNode2D>();
  private draggingNode?: GraphNode2D | undefined;
  private draggingForce = false;
  private dragTicked = false;
  private restoreAlphaMin = false;

  private readonly resizeObserver: ResizeObserver | undefined;
  private readonly themeObserver: MutationObserver | undefined;
  private readonly stopInputListeners: () => void;

  constructor(root: HTMLElement, private readonly post: (message: GraphWebviewMessage) => void) {
    this.container = el(root, 'div', { cls: 'tag-ontology-2d' });
    this.stage = el(this.container, 'div', { cls: 'tag-ontology-2d-stage' });
    this.overlay = el(this.container, 'div', { cls: 'tag-ontology-overlay' });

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
      this.clearTimers();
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
    this.legend = new GraphLegend(legendEl, {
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

    this.controls = new GraphControls(this.container, {
      onPatch: patch => {
        this.applyPatch(patch);
      },
      onSettingsPatch: patch => {
        this.applySettingsPatch(patch);
      },
    });

    this.refreshTheme();

    const graph = (this.graph = new ForceGraph<GraphNode2D, GraphLink2D>(this.stage));
    graph
      .nodeId('id')
      .nodeLabel(() => '')
      .linkLabel(() => '')
      .nodeRelSize(1)
      .nodeVal(node => node.radius ** 2)
      .backgroundColor(this.theme.background)
      .cooldownTime(Infinity)
      .d3AlphaMin(ALPHA_MIN)
      .d3Force('center', null)
      .d3Force(
        'gravity',
        Object.assign(
          (alpha: number) => {
            const k = (this.state?.forces.center ?? 0.52) * 0.08 * alpha;
            for (const node of this.gravityNodes) {
              if (node.fx !== undefined || node.fy !== undefined) continue;
              const x = node.x ?? 0;
              const y = node.y ?? 0;
              const n = node as GraphNode2D & { vx?: number; vy?: number };
              n.vx = (n.vx ?? 0) - x * k;
              n.vy = (n.vy ?? 0) - y * k;
            }
          },
          {
            initialize: (nodes: GraphNode2D[]) => {
              this.gravityNodes = nodes;
            },
          },
        ),
      )
      .nodeCanvasObject((node, ctx, globalScale) => {
        this.drawNode(node, ctx, globalScale);
      })
      .nodePointerAreaPaint((node, paintColor, ctx) => {
        if (node.x === undefined || node.y === undefined) return;
        ctx.fillStyle = paintColor;
        ctx.beginPath();
        ctx.arc(node.x, node.y, Math.max(node.radius + 4, 8), 0, Math.PI * 2);
        ctx.fill();
      })
      .linkCanvasObject((link, ctx, globalScale) => {
        this.drawLink(link, ctx, globalScale);
      })
      .onNodeHover(node => {
        const nextId = node?.id;
        if (this.hoverId === nextId) return;
        this.hoverId = nextId;
        this.container.classList.toggle('is-pointing', nextId !== undefined);
        this.refreshHighlight();
      })
      .onNodeClick(node => {
        this.handleNodeClick(node);
      })
      .onNodeDrag(node => {
        this.handleNodeDrag(node);
      })
      .onNodeDragEnd(node => {
        this.handleNodeDragEnd(node);
      })
      .onEngineTick(() => {
        if (this.draggingForce) {
          this.dragTicked = true;
        } else if (this.restoreAlphaMin) {
          this.restoreAlphaMin = false;
          this.graph.d3AlphaMin(ALPHA_MIN);
        }
      })
      .onZoom(() => {
        if (!this.suppressZoomTrack && this.userInteracting && !this.draggingNode && !this.moved) {
          this.moved = true;
          this.syncRecenter();
        }
      });

    const cancelPendingCamera = () => {
      if (this.singleClickTimer !== undefined) {
        clearTimeout(this.singleClickTimer);
        this.singleClickTimer = undefined;
      }
      if (this.fitTimer !== undefined) {
        clearTimeout(this.fitTimer);
        this.fitTimer = undefined;
      }
    };
    const onPointerDown = () => {
      cancelPendingCamera();
      this.userInteracting = true;
    };
    const onPointerUp = () => {
      this.userInteracting = false;
    };
    const onWheel = () => {
      cancelPendingCamera();
      this.userInteracting = true;
      if (this.wheelTimer !== undefined) clearTimeout(this.wheelTimer);
      this.wheelTimer = setTimeout(() => {
        this.wheelTimer = undefined;
        this.userInteracting = false;
      }, 150);
    };
    this.stage.addEventListener('pointerdown', onPointerDown, { capture: true });
    window.addEventListener('pointerup', onPointerUp, { capture: true });
    window.addEventListener('pointercancel', onPointerUp, { capture: true });
    this.stage.addEventListener('wheel', onWheel, { capture: true, passive: true });
    this.stopInputListeners = () => {
      this.stage.removeEventListener('pointerdown', onPointerDown, { capture: true });
      window.removeEventListener('pointerup', onPointerUp, { capture: true });
      window.removeEventListener('pointercancel', onPointerUp, { capture: true });
      this.stage.removeEventListener('wheel', onWheel, { capture: true });
    };

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => {
        const width = this.stage.clientWidth;
        const height = this.stage.clientHeight;
        if (!width || !height || (this.state && !is2DCanvas(this.state.layout))) {
          this.graph.pauseAnimation();
          return;
        }
        this.graph.width(width).height(height).resumeAnimation();
      });
      this.resizeObserver.observe(this.stage);
    }

    if (typeof MutationObserver !== 'undefined') {
      this.themeObserver = new MutationObserver(() => {
        this.refreshTheme();
        this.graph.backgroundColor(this.theme.background);
        this.requestRedraw();
        this.explorer?.refreshTheme();
        this.graph3d?.refreshTheme(this.theme, this.font);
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
    this.loaded = loadModel(snapshot, this.loaded);
    if (prevKey && prevKey !== this.loaded.key) {
      this.viewports.clear();
      this.nodesById.clear();
      this.hasShape = false;
      this.builtLayout = undefined;
      this.nodeKey = '';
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
    const prevLayout = this.state?.layout;
    if (prevLayout && prevLayout !== next.layout && is2DCanvas(prevLayout)) {
      this.saveViewport(prevLayout);
    }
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
    if (this.fitTimer !== undefined) {
      clearTimeout(this.fitTimer);
      this.fitTimer = undefined;
    }
    if (this.state?.layout === 'explorer') {
      this.explorer?.addTag(tag);
      return;
    }
    if (this.state?.layout === '3d') {
      this.graph3d?.focusOn(tag);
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
    const id = this.resolved?.idOf.get(tag);
    if (!id) return;
    const node = this.nodesById.get(id);
    if (!node) return;
    this.centeredTag = tag;
    this.moved = false;
    this.syncRecenter();
    this.centerOnNode(node);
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
    if (!this.nodesById.size) return;
    const target = computeFitTransform([...this.nodesById.values()], this.viewportSize(), this.fitInsets());
    if (!target) return;
    this.moved = true;
    this.centeredTag = undefined;
    this.syncRecenter();
    this.graph.centerAt(target.x, target.y, duration);
    this.graph.zoom(target.zoom, duration);
  }

  destroy(): void {
    this.clearTimers();
    for (const raf of this.springs.values()) {
      cancelAnimationFrame(raf);
    }
    this.springs.clear();
    this.stopInputListeners();
    this.resizeObserver?.disconnect();
    this.themeObserver?.disconnect();
    this.menu.destroy();
    this.legend.destroy();
    this.controls.destroy();
    this.mindmap?.destroy();
    this.graph3d?.destroy();
    this.explorer?.destroy();
    this.graph._destructor();
  }

  private clearTimers(): void {
    if (this.singleClickTimer !== undefined) {
      clearTimeout(this.singleClickTimer);
      this.singleClickTimer = undefined;
    }
    if (this.fitTimer !== undefined) {
      clearTimeout(this.fitTimer);
      this.fitTimer = undefined;
    }
    if (this.wheelTimer !== undefined) {
      clearTimeout(this.wheelTimer);
      this.wheelTimer = undefined;
    }
  }

  private refreshTheme(): void {
    const { colors, font } = readTheme();
    this.theme = colors;
    this.font = font;
    this.nodeColors.clear();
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

  private ensureExplorer(): ExplorerView {
    if (!this.explorer) {
      this.explorer = new ExplorerView(this.container, {
        onClickTag: tag => {
          this.selectedTag = tag;
          this.post({ type: 'click-tag', tag, double: false });
        },
        onShowNote: path => {
          this.post({ type: 'show-note', path });
        },
        onOpenDocument: path => {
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
    }
    return this.explorer;
  }

  private ensureGraph3D(): Graph3DView {
    if (!this.graph3d) {
      this.graph3d = new Graph3DView(this.container, {
        onClickTag: (tag, double) => {
          this.selectedTag = tag;
          this.centeredTag = tag;
          this.moved = false;
          this.refreshHighlight();
          this.syncRecenter();
          this.post({ type: 'click-tag', tag, double });
        },
        onOpenDocument: path => {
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
    }
    return this.graph3d;
  }

  private ensureMindMap(): MindMapView {
    if (!this.mindmap) {
      this.mindmap = new MindMapView(this.container, {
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
    }
    return this.mindmap;
  }

  private applyPatch(patch: GraphStatePatch): void {
    if (!this.state) return;
    const prevLayout = this.state.layout;
    const next: GraphState = {
      ...this.state,
      ...patch,
      filters: { ...this.state.filters, ...patch.filters },
      display: { ...this.state.display, ...patch.display },
      forces: { ...this.state.forces, ...patch.forces },
    };
    if (prevLayout !== next.layout && is2DCanvas(prevLayout)) {
      this.saveViewport(prevLayout);
    }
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

  private saveViewport(layout: GraphMode): void {
    const center = this.graph.centerAt();
    const zoom = this.graph.zoom();
    const vp = this.viewportSize();
    const positions = new Map<string, { x: number; y: number }>();
    for (const node of this.nodesById.values()) {
      if (node.x !== undefined && node.y !== undefined) {
        positions.set(node.id, { x: node.x, y: node.y });
      }
    }
    this.viewports.set(layout, {
      zoom,
      x: center.x,
      y: center.y,
      width: vp.width,
      height: vp.height,
      nodeKey: this.nodeKey,
      positions,
    });
  }

  private viewportSize(): { width: number; height: number } {
    return {
      width: this.stage.clientWidth || this.graph.width(),
      height: this.stage.clientHeight || this.graph.height(),
    };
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

  private requestRedraw(): void {
    const zoom = this.graph.zoom();
    if (typeof zoom === 'number' && zoom > 0) {
      this.suppressZoomTrack = true;
      try {
        this.graph.zoom(zoom, 0);
      } finally {
        this.suppressZoomTrack = false;
      }
    }
  }

  private applyForces(): void {
    if (!this.state) return;
    const { forces } = this.state;
    const charge = this.graph.d3Force('charge');
    if (charge && 'strength' in charge && typeof charge.strength === 'function') {
      (charge as unknown as ChargeForce).strength(-forces.repel * 25);
    }
    const link = this.graph.d3Force('link');
    if (link && 'distance' in link && typeof link.distance === 'function') {
      const degreeOf = (end: string | GraphNode2D): number =>
        typeof end === 'string' ? (this.nodesById.get(end)?.degree ?? 1) : end.degree;
      (link as unknown as LinkForce)
        .distance(forces.distance * 0.46)
        .strength(item => (forces.link * 0.8) / Math.max(1, Math.min(degreeOf(item.source), degreeOf(item.target))));
    }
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
    const visible = !!this.selectedTag && !!this.resolved?.visible.has(this.selectedTag);
    this.recenterEl.hidden = !visible || (!this.moved && this.centeredTag === this.selectedTag);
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
    if (!this.loaded?.model || !this.settings || !this.resolved || !this.data) {
      this.highlight = { hovered: false };
      this.nodeColors.clear();
      this.requestRedraw();
      return;
    }
    this.highlight = computeHighlight({
      ...(this.hoverId !== undefined && { hoverId: this.hoverId }),
      selectedTag: this.selectedTag,
      links: this.links,
      ...(this.base !== undefined && { base: this.base }),
      data: this.data,
      resolved: this.resolved,
      model: this.loaded.model,
      settings: this.settings,
    });
    this.nodeColors.clear();
    this.requestRedraw();
  }

  private rebuild(): void {
    const snapshot = this.snapshot;
    const settings = this.settings;
    const state = this.state;
    const loaded = this.loaded;
    if (!snapshot || !settings || !state || !loaded) return;

    if (!loaded.model) {
      this.nodesById.clear();
      this.nodeColors.clear();
      this.links = [];
      this.resolved = undefined;
      this.base = undefined;
      this.data = undefined;
      this.treeHome.clear();
      this.mindmapData = undefined;
      this.hasShape = false;
      this.builtLayout = undefined;
      this.nodeKey = '';
      this.stage.hidden = !is2DCanvas(state.layout);
      this.mindmap?.setVisible(false);
      this.graph3d?.setVisible(false);
      this.explorer?.setVisible(false);
      this.graph.graphData({ nodes: [], links: [] });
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
      this.clearTimers();
      this.container.classList.remove('is-mindmap');
      this.stage.hidden = true;
      this.graph.pauseAnimation();
      this.mindmap?.setVisible(false);
      this.graph3d?.setVisible(false);
      const explorer = this.ensureExplorer();
      explorer.setVisible(true);
      explorer.setSelected(this.selectedTag);
      explorer.update(snapshot, loaded.model, settings);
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
      this.clearTimers();
      this.graph3d?.setVisible(false);
      this.container.classList.add('is-mindmap');
      this.stage.hidden = true;
      this.graph.pauseAnimation();
      if (this.mindmapRoot && !loaded.model.placed.has(this.mindmapRoot)) {
        this.mindmapRoot = undefined;
        this.mindmapExpanded = [];
      }
      const data = buildMindMapData({
        model: loaded.model,
        snapshot,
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
      const mindmap = this.ensureMindMap();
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
      this.clearTimers();
      this.container.classList.remove('is-mindmap');
      this.stage.hidden = true;
      this.graph.pauseAnimation();
      this.mindmap?.setVisible(false);
      const graph3d = this.ensureGraph3D();
      const fitDelay = this.pendingFit ? 900 : undefined;
      this.pendingFit = false;
      graph3d.setSelected(this.selectedTag);
      graph3d.setVisible(true);
      graph3d.update({
        model: loaded.model,
        snapshot,
        settings,
        state,
        theme: this.theme,
        font: this.font,
        ...(fitDelay !== undefined && { fitDelay }),
      });
      this.statusEl.textContent = graph3d.statusText();
      this.syncToolbar();
      this.syncRecenter();
      return;
    }

    this.graph3d?.setVisible(false);
    this.container.classList.remove('is-mindmap');
    this.stage.hidden = false;
    this.mindmap?.setVisible(false);
    const width = this.stage.clientWidth;
    const height = this.stage.clientHeight;
    if (width > 0 && height > 0) {
      this.graph.width(width).height(height).resumeAnimation();
    }

    const layoutChanged = this.lastLayout !== undefined && this.lastLayout !== state.layout;
    const first = this.lastLayout === undefined;
    this.lastLayout = state.layout;

    // Cancel active spring animations before replacing positions.
    for (const raf of this.springs.values()) {
      cancelAnimationFrame(raf);
    }
    this.springs.clear();
    this.releaseTempPins();
    this.draggingNode = undefined;
    if (this.draggingForce || this.restoreAlphaMin) {
      this.draggingForce = false;
      this.dragTicked = false;
      this.restoreAlphaMin = false;
      this.graph.d3AlphaMin(ALPHA_MIN);
    }

    const built = buildGraph2D({
      model: loaded.model,
      snapshot,
      settings,
      state,
      previous: this.nodesById,
    });

    const nextNodeKey = built.nodes.map(n => n.id).sort().join('\0');
    this.nodeKey = nextNodeKey;

    if (layoutChanged && state.layout === 'force') {
      const savedPositions = this.viewports.get('force')?.positions;
      for (const node of built.nodes) {
        const prevPos = savedPositions?.get(node.id);
        if (prevPos) {
          node.x = prevPos.x;
          node.y = prevPos.y;
        }
      }
    }

    const nextById = new Map(built.nodes.map(n => [n.id, n]));
    const reshaped =
      !this.hasShape ||
      !sameShape2D(this.builtLayout, this.nodesById, this.links, state.layout, nextById, built.links);
    this.nodesById = nextById;
    this.links = built.links;
    this.resolved = built.resolved;
    this.base = built.base;
    this.data = built.data;
    this.treeHome = built.treeHome;
    this.statusEl.textContent = built.statusText;

    const forcesKey = JSON.stringify([
      state.forces.center,
      state.forces.repel,
      state.forces.link,
      state.forces.distance,
    ]);
    const forcesChanged = this.lastForcesKey !== '' && this.lastForcesKey !== forcesKey;
    this.lastForcesKey = forcesKey;
    this.applyForces();
    if (reshaped) {
      this.hasShape = true;
      this.builtLayout = state.layout;
      this.graph.graphData({ nodes: built.nodes, links: built.links });
    } else {
      this.requestRedraw();
    }
    if ((reshaped || forcesChanged) && state.layout === 'force') {
      this.graph.d3ReheatSimulation();
    }

    this.refreshHighlight();
    this.syncToolbar();
    this.syncRecenter();

    const savedViewport = layoutChanged ? this.viewports.get(state.layout) : undefined;
    const vp = this.viewportSize();
    const viewportMatches =
      savedViewport !== undefined &&
      savedViewport.nodeKey === nextNodeKey &&
      Math.abs(savedViewport.width - vp.width) < 40 &&
      Math.abs(savedViewport.height - vp.height) < 40;
    if (viewportMatches) {
      this.moved = true;
      this.centeredTag = undefined;
      this.syncRecenter();
      this.graph.centerAt(savedViewport.x, savedViewport.y, 0);
      this.graph.zoom(savedViewport.zoom, 0);
    } else if (first || layoutChanged || this.pendingFit) {
      this.pendingFit = false;
      if (this.fitTimer !== undefined) {
        clearTimeout(this.fitTimer);
        this.fitTimer = undefined;
      }
      if (state.layout === 'force') {
        this.fitTimer = setTimeout(() => {
          this.fitTimer = undefined;
          this.fit(300);
          this.fitTimer = setTimeout(() => {
            this.fitTimer = undefined;
            this.fit(350);
          }, 650);
        }, 250);
      } else {
        this.fit(first ? 0 : 350);
      }
    }
  }

  private drawNode(node: GraphNode2D, ctx: CanvasRenderingContext2D, globalScale: number): void {
    if (node.x === undefined || node.y === undefined || !this.loaded?.model || !this.settings || !this.state) return;
    let paint = this.nodeColors.get(node.id);
    if (!paint) {
      paint = nodeColor2D(node, this.highlight, this.loaded.model, this.settings, this.theme);
      this.nodeColors.set(node.id, paint);
    }
    const { fill, alpha } = paint;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.arc(node.x, node.y, node.radius, 0, Math.PI * 2);
    ctx.fill();
    if (node.id === this.highlight.center) {
      ctx.lineWidth = 1.5 / Math.max(globalScale, 0.25);
      ctx.strokeStyle = this.theme.text;
      ctx.stroke();
    }

    const highlighted = node.id === this.highlight.center || (this.highlight.lit?.has(node.id) ?? false);
    const faded = !!this.highlight.lit && !this.highlight.lit.has(node.id);
    const labelAlpha = labelOpacity2D(globalScale, this.state.display.textFadeThreshold, highlighted, faded);
    if (labelAlpha > 0.02) {
      const labelScale = Math.max(globalScale, 0.55);
      const fontSize = (13 * this.state.display.labelSize) / labelScale;
      ctx.globalAlpha = labelAlpha;
      ctx.font = `${Math.max(fontSize, 2)}px ${this.font}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillStyle = this.theme.text;
      ctx.fillText(node.name, node.x, node.y + node.radius + 4 / labelScale);
    }
    ctx.restore();
  }

  private drawLink(link: GraphLink2D, ctx: CanvasRenderingContext2D, globalScale: number): void {
    if (!this.state) return;
    if (typeof link.source !== 'object' || typeof link.target !== 'object') return;
    const sx = link.source.x;
    const sy = link.source.y;
    const tx = link.target.x;
    const ty = link.target.y;
    if (sx === undefined || sy === undefined || tx === undefined || ty === undefined) return;

    const style = linkStyle2D(link, this.highlight, this.state.display.arrows, globalScale, this.theme);
    ctx.save();
    ctx.globalAlpha = style.alpha;
    ctx.strokeStyle = style.color;
    const scaleSafe = Math.max(globalScale, 0.25);
    ctx.lineWidth = this.state.display.linkThickness / Math.sqrt(scaleSafe);
    if (style.dashed) {
      ctx.setLineDash([5 / scaleSafe, 4 / scaleSafe]);
    }
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(tx, ty);
    ctx.stroke();

    if (style.arrow) {
      const dx = tx - sx;
      const dy = ty - sy;
      const len = Math.hypot(dx, dy);
      if (len > link.target.radius + 1) {
        const ux = dx / len;
        const uy = dy / len;
        const tipX = tx - ux * link.target.radius;
        const tipY = ty - uy * link.target.radius;
        const arrowLen = Math.min(len * 0.4, (7 * Math.max(this.state.display.linkThickness, 0.6)) / Math.sqrt(scaleSafe));
        const arrowHalf = arrowLen * 0.42;
        const baseX = tipX - ux * arrowLen;
        const baseY = tipY - uy * arrowLen;
        ctx.setLineDash([]);
        ctx.fillStyle = style.color;
        ctx.beginPath();
        ctx.moveTo(tipX, tipY);
        ctx.lineTo(baseX - uy * arrowHalf, baseY + ux * arrowHalf);
        ctx.lineTo(baseX + uy * arrowHalf, baseY - ux * arrowHalf);
        ctx.closePath();
        ctx.fill();
      }
    }
    ctx.restore();
  }

  private handleNodeClick(node: GraphNode2D): void {
    if (node.tag) {
      const now = performance.now();
      const double = this.lastClick?.id === node.id && now - this.lastClick.at < DOUBLE_CLICK_MS;
      this.lastClick = double ? undefined : { id: node.id, at: now };
      if (this.singleClickTimer !== undefined) {
        clearTimeout(this.singleClickTimer);
        this.singleClickTimer = undefined;
      }
      this.selectedTag = node.tag;
      this.centeredTag = node.tag;
      this.moved = false;
      this.refreshHighlight();
      this.syncRecenter();
      this.post({ type: 'click-tag', tag: node.tag, double });
      if (double) {
        this.centerOnNode(node);
      } else {
        this.singleClickTimer = setTimeout(() => {
          this.singleClickTimer = undefined;
          this.centerOnNode(node);
        }, SINGLE_CLICK_WAIT_MS);
      }
      return;
    }
    if (node.type === '' && this.snapshot) {
      this.post({ type: 'open-document', source: this.snapshot.source, path: node.id });
    }
  }

  private centerOnNode(node: GraphNode2D): void {
    const target = computeCenterTransform(node, this.graph.zoom(), this.viewportSize(), this.fitInsets());
    if (!target) return;
    this.graph.centerAt(target.x, target.y, 350);
    this.graph.zoom(target.zoom, 350);
  }

  private handleNodeDrag(node: GraphNode2D): void {
    if (!this.state) return;
    const running = this.springs.get(node.id);
    if (running !== undefined) {
      cancelAnimationFrame(running);
      this.springs.delete(node.id);
    }
    if (this.state.layout !== 'force') return;
    if (!this.draggingForce) {
      this.draggingForce = true;
      this.dragTicked = false;
      this.restoreAlphaMin = true;
      this.graph.d3AlphaMin(0);
    }
    if (!this.state.forces.dragTension && this.draggingNode !== node) {
      this.releaseTempPins();
      this.draggingNode = node;
      for (const other of this.nodesById.values()) {
        if (other === node || other.fx !== undefined || other.x === undefined || other.y === undefined) continue;
        other.fx = other.x;
        other.fy = other.y;
        this.tempPinned.add(other);
      }
    }
  }

  private handleNodeDragEnd(node: GraphNode2D): void {
    this.releaseTempPins();
    this.draggingNode = undefined;
    if (!this.state) return;
    if (this.state.layout === 'force') {
      delete node.fx;
      delete node.fy;
      const ticked = this.dragTicked;
      this.draggingForce = false;
      this.dragTicked = false;
      if (this.restoreAlphaMin && !ticked) {
        this.graph.d3ReheatSimulation();
      }
      return;
    }
    const home = this.treeHome.get(node.id);
    if (!home) return;
    const startX = node.x ?? home.x;
    const startY = node.y ?? home.y;
    node.fx = startX;
    node.fy = startY;
    const start = performance.now();
    const step = (now: number) => {
      const p = Math.min(1, (now - start) / SPRING_MS);
      const k = 1 + 2.2 * (p - 1) ** 3 + 1.2 * (p - 1) ** 2;
      const nextX = p < 1 ? startX + (home.x - startX) * k : home.x;
      const nextY = p < 1 ? startY + (home.y - startY) * k : home.y;
      node.x = nextX;
      node.y = nextY;
      node.fx = nextX;
      node.fy = nextY;
      this.requestRedraw();
      if (p < 1) {
        this.springs.set(node.id, requestAnimationFrame(step));
      } else {
        this.springs.delete(node.id);
      }
    };
    this.springs.set(node.id, requestAnimationFrame(step));
  }

  private releaseTempPins(): void {
    for (const pinned of this.tempPinned) {
      delete pinned.fx;
      delete pinned.fy;
    }
    this.tempPinned.clear();
  }
}
