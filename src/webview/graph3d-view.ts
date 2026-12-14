import type { Ontology } from 'tag-ontology';
import {
  arrowAt,
  fitView,
  fogRange,
  labelBounds,
  springBack,
  t,
  type Point3D,
  type Resolved,
  type ViewSettings,
} from 'tag-ontology/view';
import type { GraphForces2D, GraphState, Snapshot } from '../messages.ts';
import { el } from './dom.ts';
import type { GraphThemeColors } from './graph-model.ts';
import {
  buildGraph3D,
  computeFlyDestination,
  computeHighlight3D,
  computeLabelOpacity3D,
  computeLabelScale3D,
  linkColor3D,
  nodeColor3D,
  sameShape3D,
  type GraphLink3D,
  type GraphNode3D,
  type Highlight3D,
} from './graph3d-model.ts';
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  Fog,
  ForceGraph3D,
  InstancedMesh,
  LineBasicMaterial,
  LineDashedMaterial,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  Object3D,
  SphereGeometry,
  SpriteText,
  Vector3,
  type ForceGraph3DInstance,
  type Material,
  type PerspectiveCamera,
  type Texture,
} from './three-deps.ts';

export interface Graph3DCallbacks {
  onClickTag(tag: string, double: boolean): void;
  onOpenDocument(path: string): void;
  onMoveChange(): void;
  onStatusChange(text: string): void;
}

export interface Graph3DUpdateInput {
  model: Ontology;
  snapshot: Snapshot;
  settings: ViewSettings;
  state: GraphState;
  theme: GraphThemeColors;
  font: string;
  fitDelay?: number;
}

type ThreeNode = GraphNode3D;
type ThreeLink = GraphLink3D;
type Graph3DInstance = ForceGraph3DInstance<ThreeNode, ThreeLink>;

interface ControlsLike {
  target: Point3D;
  addEventListener(type: string, fn: () => void): void;
  removeEventListener(type: string, fn: () => void): void;
}

interface NodeVisuals {
  dot?: Mesh<SphereGeometry, MeshBasicMaterial>;
  label?: SpriteText;
}

interface FrameState {
  cx: number;
  cy: number;
  cz: number;
  fx: number;
  fy: number;
  fz: number;
  tx: number;
  ty: number;
  tz: number;
  height: number;
  fov: number;
  fade: number;
  labelSize: number;
  perspective: boolean;
}

interface ChargeForce3D {
  strength(value: number): void;
}

interface LinkForce3D {
  distance(value: number): LinkForce3D;
  strength(value: (link: ThreeLink) => number): void;
}

const REPEL_SCALE = -6;
const DOUBLE_CLICK_MS = 200;
const DISTANCE_SCALE = 0.12;
const CENTER_SCALE = 0.04;
const ALPHA_MIN = 0.001;
const ARROW = 1.8;
const DASH = 1.6;
const GAP = 1.2;
const FLY_DISTANCE = 90;
const FLY_MS = 1000;
const SPRING_MS = 450;
const FADED_NODE = 0.2;
const TEXT_HEIGHT = 2.2;
const FONT_SIZE = 48;

const FALLBACK_THEME: GraphThemeColors = {
  background: '#1e1e1e',
  note: '#b8b8b8',
  tag: '#55c26a',
  line: '#5a5a5a',
  text: '#dadada',
  accent: '#8b6cef',
};

/** Interactive 3D force-directed graph view rendered on Three.js / WebGL. */
export class Graph3DView {
  readonly el: HTMLElement;
  private readonly stage: HTMLElement;

  private graph: Graph3DInstance | undefined;
  private initAttempted = false;
  private webglError = false;
  private visible = false;
  private closed = false;

  private ball: SphereGeometry | undefined;
  private pickMaterial: MeshBasicMaterial | undefined;
  private litDotMaterial: MeshLambertMaterial | undefined;
  private fadedDotMaterial: MeshLambertMaterial | undefined;
  private cone: ConeGeometry | undefined;
  private arrowMaterial: MeshLambertMaterial | undefined;
  private cylinder: CylinderGeometry | undefined;
  private thickLinkMaterial: MeshLambertMaterial | undefined;
  private litDots: InstancedMesh<SphereGeometry, MeshLambertMaterial> | undefined;
  private fadedDots: InstancedMesh<SphereGeometry, MeshLambertMaterial> | undefined;
  private lines: LineSegments<BufferGeometry, LineBasicMaterial> | undefined;
  private dashes: LineSegments<BufferGeometry, LineDashedMaterial> | undefined;
  private thickLinks: InstancedMesh<CylinderGeometry, MeshLambertMaterial> | undefined;
  private arrows: InstancedMesh<ConeGeometry, MeshLambertMaterial> | undefined;

  private readonly forward = new Vector3();
  private readonly arrowTransform = new Object3D();
  private readonly arrowUp = new Vector3(0, 1, 0);
  private readonly arrowDirection = new Vector3();
  private readonly tmpColor = new Color();
  private readonly visuals = new Map<string, NodeVisuals>();
  private readonly labelBase = new WeakMap<SpriteText, { x: number; y: number }>();

  private model: Ontology | undefined;
  private settings: ViewSettings | undefined;
  private state: GraphState | undefined;
  private theme: GraphThemeColors = FALLBACK_THEME;
  private font = 'sans-serif';
  private selectedTag: string | null = null;

  private nodesById = new Map<string, ThreeNode>();
  private links: ThreeLink[] = [];
  private solid: ThreeLink[] = [];
  private related: ThreeLink[] = [];
  private pointed: ThreeLink[] = [];
  private base: ReturnType<typeof buildGraph3D>['base'] | undefined;
  private data: ReturnType<typeof buildGraph3D>['data'] | undefined;
  private resolved: Resolved | undefined;
  private hasShape = false;
  private buildStatusText = '';
  private lastForces: Pick<GraphForces2D, 'center' | 'repel' | 'link' | 'distance'> | undefined;
  private lastDragTension: boolean | undefined;
  private lastArrows: boolean | undefined;
  private lastLinkThickness: number | undefined;
  private lastFadeThreshold: number | undefined;
  private lastLabelSize: number | undefined;
  private lastPerspectiveLabels: boolean | undefined;

  private hoverId: string | undefined;
  private highlight: Highlight3D = { hovered: false };
  private centeredTag: string | undefined;
  private moved = false;
  private lastClick: { id: string; at: number } | undefined;

  private dotsDirty = true;
  private linksDirty = true;
  private labelsDirty = true;
  private linkPositions = new Float64Array(0);
  private lastFrame: FrameState | undefined;

  private dragging = false;
  private restoreAlphaMin = false;
  private readonly homes = new Map<ThreeNode, Point3D>();
  private readonly springs = new Map<ThreeNode, { from: Point3D; start: number }>();

  private fitTimer: number | undefined;
  private flyTimer: number | undefined;
  private focusTimer: number | undefined;
  private flyDest: { x: number; y: number; z: number; until: number } | undefined;

  private controls: ControlsLike | undefined;
  private resizeObserver: ResizeObserver | undefined;
  private readonly disposers: (() => void)[] = [];

  private readonly onControlChange = (): void => {
    const dest = this.flyDest;
    if (dest) {
      const p = this.graph?.camera().position;
      if (p && Math.hypot(p.x - dest.x, p.y - dest.y, p.z - dest.z) < 0.05) {
        this.flyDest = undefined;
        return;
      }
      if (performance.now() < dest.until) return;
      this.flyDest = undefined;
    }
    if (!this.moved) {
      this.moved = true;
      this.callbacks.onMoveChange();
    }
  };

  constructor(parent: HTMLElement, private readonly callbacks: Graph3DCallbacks) {
    this.el = el(parent, 'div', { cls: 'tag-ontology-3d' });
    this.el.hidden = true;
    this.stage = el(this.el, 'div', { cls: 'tag-ontology-3d-stage' });
  }

  /** Show or hide the 3D viewport and start or pause WebGL rendering accordingly. */
  setVisible(visible: boolean): void {
    this.visible = visible;
    this.el.hidden = !visible;
    if (!visible) {
      this.clearTimers();
      this.hoverId = undefined;
      this.el.classList.remove('is-pointing');
      this.graph?.pauseAnimation();
      return;
    }
    if (!this.initAttempted) {
      this.initGraph();
    }
    const width = this.stage.clientWidth;
    const height = this.stage.clientHeight;
    if (this.graph && width > 0 && height > 0) {
      this.graph.width(width).height(height).resumeAnimation();
    }
  }

  /** Track currently selected tag in the graph without forcing camera flight. */
  setSelected(tag: string | null): void {
    if (this.selectedTag === tag) return;
    this.selectedTag = tag;
    this.paint();
  }

  /** Whether the Re-center button should be shown for `selectedTag`. */
  canRecenter(selectedTag: string | null): boolean {
    const visible = !!selectedTag && !!this.resolved?.visible.has(selectedTag);
    return visible && (this.moved || this.centeredTag !== selectedTag);
  }

  /** Return current status text matching Obsidian 3D graph states (including WebGL error fallback). */
  statusText(): string {
    if (this.webglError) return t('graph.webglRequired');
    if (!this.graph) return t('graph.loadingGraph');
    if (this.buildStatusText) return this.buildStatusText;
    return t('graph.loadingGraph');
  }

  /** Reset cached graph structure when switching between project and vault dictionaries. */
  resetData(): void {
    this.hasShape = false;
    this.clearTimers();
    this.clearNodeVisuals();
    this.nodesById.clear();
    this.links = [];
    this.resolved = undefined;
    this.base = undefined;
    this.data = undefined;
    this.lastFrame = undefined;
    this.hoverId = undefined;
    this.centeredTag = undefined;
    this.moved = false;
    this.homes.clear();
    this.springs.clear();
    this.graph?.graphData({ nodes: [], links: [] });
  }

  /** Sync theme background, fog color, node/link palettes, and label fonts. */
  refreshTheme(theme: GraphThemeColors, font: string): void {
    const prev = this.theme;
    const prevFont = this.font;
    this.theme = theme;
    this.font = font;
    if (!this.graph) return;
    const textChanged = theme.text !== prev.text;
    const refont = font !== prevFont;
    if (theme.background !== prev.background) {
      this.graph.backgroundColor(theme.background);
      const fog = this.graph.scene().fog;
      if (fog && 'color' in fog) {
        fog.color.set(theme.background);
      }
    }
    if (textChanged || refont) {
      for (const visual of this.visuals.values()) {
        const label = visual.label;
        if (!label) continue;
        if (textChanged) label.color = theme.text;
        if (refont) {
          label.fontFace = font;
          this.labelBase.set(label, { x: label.scale.x, y: label.scale.y });
        }
      }
    }
    this.labelsDirty = true;
    this.paint();
  }

  /** Re-render localized status after locale or label setting changes. */
  refreshLocale(): void {
    this.callbacks.onStatusChange(this.statusText());
  }

  /** Apply updated ontology data, view settings, and display/force configuration to the 3D scene. */
  update(input: Graph3DUpdateInput): void {
    this.model = input.model;
    this.settings = input.settings;
    this.state = input.state;

    if (input.theme.background !== this.theme.background || input.theme.text !== this.theme.text ||
      input.theme.tag !== this.theme.tag || input.theme.note !== this.theme.note ||
      input.theme.line !== this.theme.line || input.theme.accent !== this.theme.accent ||
      input.font !== this.font) {
      this.refreshTheme(input.theme, input.font);
    }

    const firstShape = !this.hasShape;
    const built = buildGraph3D({
      model: input.model,
      snapshot: input.snapshot,
      settings: input.settings,
      state: input.state,
      previous: this.nodesById,
    });

    this.resolved = built.resolved;
    this.base = built.base;
    this.data = built.data;
    this.buildStatusText = built.statusText;

    for (const node of built.nodes) {
      this.syncNodeVisualSize(node);
    }

    const nextById = new Map<string, ThreeNode>();
    for (const node of built.nodes) {
      nextById.set(node.id, node);
    }
    const reshaped = !this.hasShape || !sameShape3D(this.nodesById, this.links, nextById, built.links);
    for (const [id, old] of this.nodesById) {
      if (nextById.has(id)) continue;
      this.homes.delete(old);
      this.springs.delete(old);
      this.disposeNodeVisuals(id);
    }
    this.nodesById = nextById;

    const { forces, display } = input.state;
    const prevForces = this.lastForces;
    const forcesChanged =
      prevForces !== undefined &&
      (prevForces.center !== forces.center ||
        prevForces.repel !== forces.repel ||
        prevForces.link !== forces.link ||
        prevForces.distance !== forces.distance);
    this.lastForces = {
      center: forces.center,
      repel: forces.repel,
      link: forces.link,
      distance: forces.distance,
    };

    if (this.lastDragTension !== forces.dragTension) {
      this.lastDragTension = forces.dragTension;
      this.syncDragMode();
    }

    const arrowsChanged = this.lastArrows !== undefined && this.lastArrows !== display.arrows;
    this.lastArrows = display.arrows;

    const prevThickness = this.lastLinkThickness;
    this.lastLinkThickness = display.linkThickness;

    if (
      this.lastFadeThreshold !== display.textFadeThreshold ||
      this.lastLabelSize !== display.labelSize ||
      this.lastPerspectiveLabels !== display.perspectiveLabels
    ) {
      this.lastFadeThreshold = display.textFadeThreshold;
      this.lastLabelSize = display.labelSize;
      this.lastPerspectiveLabels = display.perspectiveLabels;
      this.labelsDirty = true;
    }

    this.applyForces();

    if (reshaped) {
      this.hasShape = true;
      this.links = built.links;
      if (this.graph) {
        this.graph.graphData({ nodes: built.nodes, links: built.links });
        this.buildDots();
        this.buildLinks();
        const delay = input.fitDelay ?? (firstShape ? 1500 : undefined);
        if (delay !== undefined) {
          window.clearTimeout(this.fitTimer);
          this.fitTimer = window.setTimeout(() => {
            this.fitTimer = undefined;
            this.fit();
          }, delay);
        }
      }
    } else if (this.graph) {
      if (forcesChanged) {
        this.graph.d3ReheatSimulation();
      }
      if (arrowsChanged) {
        this.buildLinks();
        this.colorLinks();
      } else if (prevThickness !== undefined && prevThickness !== display.linkThickness) {
        const wasThick = prevThickness > 1;
        const nowThick = display.linkThickness > 1;
        if (!nowThick && !wasThick) {
          this.syncLinkAppearance();
        } else {
          this.linksDirty = true;
          this.placeLinks();
          this.colorLinks();
        }
      }
      if (built.resized) {
        this.dotsDirty = true;
        this.linksDirty = true;
        this.labelsDirty = true;
        this.placeDots(true);
        this.placeLinks();
      }
    }

    this.paint();
    this.callbacks.onStatusChange(this.statusText());
  }

  /** Smoothly frame most visible nodes inside the camera viewport using `fitView`. */
  fit(): void {
    window.clearTimeout(this.fitTimer);
    window.clearTimeout(this.flyTimer);
    const graph = this.graph;
    if (!graph) return;
    const points = [...this.nodesById.values()].map(node => ({
      x: node.x ?? 0,
      y: node.y ?? 0,
      z: node.z ?? 0,
    }));
    if (!points.length) return;
    this.flyDest = undefined;
    if (!this.moved) {
      this.moved = true;
      this.callbacks.onMoveChange();
    }
    const camera = graph.camera() as PerspectiveCamera;
    const { center, distance } = fitView(points, camera.fov, camera.aspect);
    const target = this.controls?.target ?? { x: 0, y: 0, z: 0 };
    const from = camera.position;
    const dx = from.x - target.x;
    const dy = from.y - target.y;
    const dz = from.z - target.z;
    const length = Math.hypot(dx, dy, dz) || 1;
    graph.cameraPosition(
      {
        x: center.x + (dx / length) * distance,
        y: center.y + (dy / length) * distance,
        z: center.z + (dz / length) * distance,
      },
      center,
      600,
    );
  }

  /** Fly camera to look at `tag`, waiting up to 2s if the node was just expanded. */
  focusOn(tag: string): void {
    window.clearTimeout(this.flyTimer);
    window.clearTimeout(this.focusTimer);
    const id = this.resolved?.idOf.get(tag);
    if (id === undefined) return;
    this.centeredTag = tag;
    this.moved = false;
    this.callbacks.onMoveChange();
    const started = performance.now();
    const attempt = () => {
      if (this.closed || !this.visible) return;
      const item = this.nodesById.get(id);
      if (item?.x !== undefined) {
        this.flyTo(item);
        return;
      }
      if (performance.now() - started < 2000) {
        this.focusTimer = window.setTimeout(attempt, 100);
      }
    };
    attempt();
  }

  /** Dispose WebGL renderer, scene buffers, event listeners, and DOM nodes. */
  destroy(): void {
    this.closed = true;
    this.clearTimers();
    this.resizeObserver?.disconnect();
    this.resizeObserver = undefined;
    this.controls?.removeEventListener('change', this.onControlChange);
    this.controls = undefined;
    this.flyDest = undefined;
    for (const stop of this.disposers) {
      stop();
    }
    this.disposers.length = 0;

    const graph = this.graph;
    if (graph) {
      graph.pauseAnimation();
      const scene = graph.scene();
      scene.onBeforeRender = () => {};
      scene.traverse(object => {
        const mesh = object as Object3D & { geometry?: BufferGeometry; material?: Material | Material[] };
        mesh.geometry?.dispose();
        const mats = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : [];
        for (const mat of mats) {
          const withMap = mat as Material & { map?: Texture | null };
          withMap.map?.dispose();
          mat.dispose();
        }
      });
      this.ball?.dispose();
      this.pickMaterial?.dispose();
      this.litDotMaterial?.dispose();
      this.fadedDotMaterial?.dispose();
      this.cone?.dispose();
      this.arrowMaterial?.dispose();
      this.cylinder?.dispose();
      this.thickLinkMaterial?.dispose();
      this.litDots?.dispose();
      this.fadedDots?.dispose();
      this.arrows?.dispose();
      this.thickLinks?.dispose();
      graph.renderer().forceContextLoss();
      graph.renderer().dispose();
      graph._destructor();
    }

    this.graph = undefined;
    this.litDots = undefined;
    this.fadedDots = undefined;
    this.arrows = undefined;
    this.thickLinks = undefined;
    this.lines = undefined;
    this.dashes = undefined;
    this.ball = undefined;
    this.pickMaterial = undefined;
    this.litDotMaterial = undefined;
    this.fadedDotMaterial = undefined;
    this.cone = undefined;
    this.arrowMaterial = undefined;
    this.cylinder = undefined;
    this.thickLinkMaterial = undefined;
    this.visuals.clear();
    this.nodesById.clear();
    this.links = [];
    this.solid = [];
    this.related = [];
    this.pointed = [];
    this.homes.clear();
    this.springs.clear();
    this.lastFrame = undefined;
    this.el.remove();
  }

  private initGraph(): void {
    this.initAttempted = true;
    let created: Graph3DInstance;
    try {
      created = new ForceGraph3D(this.stage, { controlType: 'orbit' }) as unknown as Graph3DInstance;
    } catch {
      this.webglError = true;
      return;
    }

    this.ball = new SphereGeometry(1, 16, 12);
    this.pickMaterial = new MeshBasicMaterial({ visible: false });
    this.litDotMaterial = new MeshLambertMaterial();
    this.fadedDotMaterial = new MeshLambertMaterial({ transparent: true, opacity: FADED_NODE });
    this.cone = new ConeGeometry(ARROW / 4, ARROW, 8);
    this.arrowMaterial = new MeshLambertMaterial({ transparent: true });
    this.cylinder = new CylinderGeometry(1, 1, 1, 6, 1, true);
    this.thickLinkMaterial = new MeshLambertMaterial();

    const graph = (this.graph = created
      .backgroundColor(this.theme.background)
      .showNavInfo(false)
      .nodeId('id')
      .nodeLabel(() => '')
      .linkLabel(() => '')
      .nodeRelSize(1)
      .nodeVal(node => node.radius ** 3)
      .nodeThreeObject(node => this.nodeObject(node))
      .linkVisibility(false)
      .onNodeHover(item => {
        const nextId = item?.id;
        if (this.hoverId === nextId) return;
        this.hoverId = nextId;
        this.el.classList.toggle('is-pointing', nextId !== undefined);
        this.paint();
      })
      .onNodeClick(item => {
        this.clickNode(item);
      })
      .onNodeDrag((item, translate) => {
        this.grab(item, translate);
      })
      .onNodeDragEnd(item => {
        this.release(item);
      })
      .onEngineTick(() => {
        if (this.restoreAlphaMin && !this.dragging) {
          this.restoreAlphaMin = false;
          this.graph?.d3AlphaMin(ALPHA_MIN);
        }
      })
      .cooldownTime(Infinity)
      .d3AlphaMin(ALPHA_MIN));

    const controls = graph.controls() as ControlsLike;
    this.controls = controls;
    controls.addEventListener('change', this.onControlChange);

    const canvas = (graph.renderer() as { domElement?: HTMLElement }).domElement;
    if (canvas) {
      const onLost = (event: Event): void => {
        if (this.closed) return;
        event.preventDefault();
        graph.pauseAnimation();
      };
      const onRestored = (): void => {
        if (this.closed) return;
        this.paint();
        if (this.visible) graph.resumeAnimation();
      };
      canvas.addEventListener('webglcontextlost', onLost);
      canvas.addEventListener('webglcontextrestored', onRestored);
      this.disposers.push(() => {
        canvas.removeEventListener('webglcontextlost', onLost);
        canvas.removeEventListener('webglcontextrestored', onRestored);
      });
    }

    graph.d3Force('gravity', this.gravityForce());
    const scene = graph.scene();
    scene.fog = new Fog(this.theme.background, 1, 1000);
    this.lines = new LineSegments(new BufferGeometry(), new LineBasicMaterial({ vertexColors: true, transparent: true }));
    this.dashes = new LineSegments(
      new BufferGeometry(),
      new LineDashedMaterial({ vertexColors: true, transparent: true, dashSize: DASH, gapSize: GAP }),
    );
    this.syncLinkAppearance();
    for (const object of [this.lines, this.dashes]) {
      object.frustumCulled = false;
      scene.add(object);
    }
    scene.onBeforeRender = () => {
      this.frame();
    };

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => {
        const width = this.stage.clientWidth;
        const height = this.stage.clientHeight;
        if (!this.visible || !width || !height) {
          graph.pauseAnimation();
          return;
        }
        graph.width(width).height(height).resumeAnimation();
      });
      this.resizeObserver.observe(this.stage);
    }

    const cancelFlight = (): void => {
      window.clearTimeout(this.fitTimer);
      this.fitTimer = undefined;
      window.clearTimeout(this.flyTimer);
      this.flyTimer = undefined;
    };
    const onPointerDown = (): void => {
      cancelFlight();
    };
    const onWheel = (): void => {
      cancelFlight();
      this.flyDest = undefined;
    };
    const onPointerMove = (event: PointerEvent): void => {
      if (event.buttons) this.flyDest = undefined;
    };
    const onDocPointerUp = (event: PointerEvent): void => {
      // Three-render-objects synthesizes a touch pointerup on drag release that throws inside OrbitControls.
      if (!event.isTrusted && event.pointerType === 'touch') {
        event.stopImmediatePropagation();
      }
    };
    this.stage.addEventListener('pointerdown', onPointerDown, { capture: true });
    this.stage.addEventListener('wheel', onWheel, { capture: true, passive: true });
    this.stage.addEventListener('pointermove', onPointerMove, { capture: true });
    document.addEventListener('pointerup', onDocPointerUp, { capture: true });
    this.disposers.push(() => {
      this.stage.removeEventListener('pointerdown', onPointerDown, { capture: true });
      this.stage.removeEventListener('wheel', onWheel, { capture: true });
      this.stage.removeEventListener('pointermove', onPointerMove, { capture: true });
      document.removeEventListener('pointerup', onDocPointerUp, { capture: true });
    });
  }

  private clearTimers(): void {
    if (this.fitTimer !== undefined) {
      window.clearTimeout(this.fitTimer);
      this.fitTimer = undefined;
    }
    if (this.flyTimer !== undefined) {
      window.clearTimeout(this.flyTimer);
      this.flyTimer = undefined;
    }
    if (this.focusTimer !== undefined) {
      window.clearTimeout(this.focusTimer);
      this.focusTimer = undefined;
    }
  }

  private clearNodeVisuals(): void {
    for (const id of [...this.visuals.keys()]) {
      this.disposeNodeVisuals(id);
    }
  }

  private disposeNodeVisuals(id: string): void {
    const visual = this.visuals.get(id);
    if (!visual) return;
    this.visuals.delete(id);
    visual.dot?.removeFromParent();
    if (visual.label) {
      visual.label.removeFromParent();
      visual.label.material.map?.dispose();
      visual.label.material.dispose();
    }
  }

  private syncNodeVisualSize(node: ThreeNode): void {
    const visual = this.visuals.get(node.id);
    if (!visual) return;
    visual.dot?.scale.setScalar(node.radius);
    visual.label?.position.set(0, -(node.radius + 0.6), 0);
  }

  private nodeObject(node: ThreeNode): Object3D {
    const group = new Object3D();
    const dot = new Mesh(this.ball, this.pickMaterial);
    group.add(dot);
    this.visuals.set(node.id, { dot });
    this.syncNodeVisualSize(node);
    return group;
  }

  private ensureLabel(node: ThreeNode): SpriteText | undefined {
    const visual = this.visuals.get(node.id);
    if (visual?.label) return visual.label;
    const group = visual?.dot?.parent;
    if (!visual || !group) return undefined;
    const label = new SpriteText(node.name, TEXT_HEIGHT, this.theme.text);
    label.fontFace = this.font;
    label.fontSize = FONT_SIZE;
    label.material.depthWrite = false;
    label.material.transparent = true;
    label.center.set(0.5, 1);
    this.labelBase.set(label, { x: label.scale.x, y: label.scale.y });
    label.raycast = () => {};
    label.position.set(0, -(node.radius + 0.6), 0);
    group.add(label);
    visual.label = label;
    return label;
  }

  private paint(): void {
    const model = this.model;
    const settings = this.settings;
    if (!model || !settings || !this.data || !this.resolved) {
      this.highlight = { hovered: false };
    } else {
      this.highlight = computeHighlight3D({
        ...(this.hoverId !== undefined && { hoverId: this.hoverId }),
        selectedTag: this.selectedTag,
        links: this.links,
        ...(this.base !== undefined && { base: this.base }),
        data: this.data,
        resolved: this.resolved,
        model,
        settings,
      });
    }
    this.dotsDirty = true;
    this.labelsDirty = true;
    if (this.graph) {
      this.placeDots();
      this.colorLinks();
    }
  }

  private buildDots(): void {
    const scene = this.graph?.scene();
    if (!scene || !this.ball || !this.litDotMaterial || !this.fadedDotMaterial) return;
    const count = Math.max(1, this.nodesById.size);
    for (const old of [this.litDots, this.fadedDots]) {
      if (old) {
        scene.remove(old);
        old.dispose();
      }
    }
    this.litDots = new InstancedMesh(this.ball, this.litDotMaterial, count);
    this.fadedDots = new InstancedMesh(this.ball, this.fadedDotMaterial, count);
    for (const mesh of [this.litDots, this.fadedDots]) {
      mesh.count = 0;
      mesh.frustumCulled = false;
      mesh.raycast = () => {};
      scene.add(mesh);
    }
    this.dotsDirty = true;
  }

  private placeDots(moved = false): void {
    const litDots = this.litDots;
    const fadedDots = this.fadedDots;
    if (!litDots || !fadedDots || !this.model || !this.settings) return;
    if (!this.dotsDirty && !moved) return;
    const recolor = this.dotsDirty;
    this.dotsDirty = false;
    const placed = this.arrowTransform;
    const color = this.tmpColor;
    placed.quaternion.identity();
    let litCount = 0;
    let fadedCount = 0;
    for (const item of this.nodesById.values()) {
      if (item.x === undefined) {
        this.dotsDirty = true;
        continue;
      }
      placed.position.set(item.x, item.y ?? 0, item.z ?? 0);
      placed.scale.setScalar(item.radius);
      placed.updateMatrix();
      if (recolor) color.set(nodeColor3D(item, this.highlight, this.model, this.settings, this.theme));
      if (!this.highlight.lit || this.highlight.lit.has(item.id)) {
        litDots.setMatrixAt(litCount, placed.matrix);
        if (recolor) litDots.setColorAt(litCount, color);
        litCount++;
      } else {
        fadedDots.setMatrixAt(fadedCount, placed.matrix);
        if (recolor) fadedDots.setColorAt(fadedCount, color);
        fadedCount++;
      }
    }
    litDots.count = litCount;
    fadedDots.count = fadedCount;
    litDots.instanceMatrix.needsUpdate = true;
    fadedDots.instanceMatrix.needsUpdate = true;
    if (recolor) {
      if (litDots.instanceColor) litDots.instanceColor.needsUpdate = true;
      if (fadedDots.instanceColor) fadedDots.instanceColor.needsUpdate = true;
    }
  }

  private buildLinks(): void {
    const graph = this.graph;
    if (!graph || !this.lines || !this.dashes || !this.cone || !this.arrowMaterial || !this.cylinder || !this.thickLinkMaterial) {
      return;
    }
    const scene = graph.scene();
    const showNoteArrows = this.state?.display.arrows ?? false;
    this.solid = this.links.filter(link => link.kind !== 'related');
    this.related = this.links.filter(link => link.kind === 'related');
    this.pointed = this.links.filter(link => link.kind === 'broader' || (showNoteArrows && link.kind === 'note'));
    for (const [object, list] of [
      [this.lines, this.solid],
      [this.dashes, this.related],
    ] as const) {
      object.geometry.dispose();
      object.geometry = new BufferGeometry();
      object.geometry.setAttribute('position', new BufferAttribute(new Float32Array(list.length * 6), 3));
      object.geometry.setAttribute('color', new BufferAttribute(new Float32Array(list.length * 6), 3));
    }
    if (this.arrows) {
      scene.remove(this.arrows);
      this.arrows.dispose();
    }
    this.arrows = new InstancedMesh(this.cone, this.arrowMaterial, Math.max(1, this.pointed.length));
    this.arrows.count = this.pointed.length;
    this.arrows.frustumCulled = false;
    this.arrows.raycast = () => {};
    scene.add(this.arrows);

    if (this.thickLinks) {
      scene.remove(this.thickLinks);
      this.thickLinks.dispose();
    }
    this.thickLinks = new InstancedMesh(this.cylinder, this.thickLinkMaterial, Math.max(1, this.links.length));
    this.thickLinks.count = this.links.length;
    this.thickLinks.frustumCulled = false;
    this.thickLinks.raycast = () => {};
    scene.add(this.thickLinks);

    this.linksDirty = true;
    this.placeLinks();
  }

  private syncLinkAppearance(): void {
    const thickness = this.state?.display.linkThickness ?? 0.8;
    const thick = thickness > 1;
    const opacity = thick ? 1 : Math.max(0.1, Math.min(1, thickness));
    if (this.lines) {
      this.lines.visible = !thick;
      this.lines.material.opacity = opacity;
    }
    if (this.dashes) {
      this.dashes.visible = !thick;
      this.dashes.material.opacity = opacity;
    }
    if (this.thickLinks) this.thickLinks.visible = thick;
    if (this.arrowMaterial) this.arrowMaterial.opacity = opacity;
  }

  private placeLinks(): boolean {
    const arrows = this.arrows;
    if (!arrows || !this.lines || !this.dashes) return false;
    let changed = this.linksDirty;
    if (this.linkPositions.length !== this.nodesById.size * 3) {
      this.linkPositions = new Float64Array(this.nodesById.size * 3);
      changed = true;
    }
    let offset = 0;
    for (const node of this.nodesById.values()) {
      const x = node.x ?? 0;
      const y = node.y ?? 0;
      const z = node.z ?? 0;
      if (
        this.linkPositions[offset] !== x ||
        this.linkPositions[offset + 1] !== y ||
        this.linkPositions[offset + 2] !== z
      ) {
        changed = true;
      }
      this.linkPositions[offset++] = x;
      this.linkPositions[offset++] = y;
      this.linkPositions[offset++] = z;
    }
    if (!changed) return false;
    this.linksDirty = false;
    this.syncLinkAppearance();

    const thickness = this.state?.display.linkThickness ?? 0.8;
    const thick = thickness > 1;
    const arrowScale = thick ? 1 + (thickness - 1) * 0.15 : 1;
    const endAt = (end: string | ThreeNode) =>
      (typeof end === 'string' ? this.nodesById.get(end) : end) ?? { x: 0, y: 0, z: 0, radius: 0 };
    const placed = this.arrowTransform;

    if (thick && this.thickLinks) {
      const baseRadius = 0.08 + (thickness - 1) * 0.12;
      this.links.forEach((link, index) => {
        const from = endAt(link.source);
        const to = endAt(link.target);
        const fx = from.x ?? 0;
        const fy = from.y ?? 0;
        const fz = from.z ?? 0;
        const tx = to.x ?? 0;
        const ty = to.y ?? 0;
        const tz = to.z ?? 0;
        const dx = tx - fx;
        const dy = ty - fy;
        const dz = tz - fz;
        const length = Math.hypot(dx, dy, dz);
        const radius = baseRadius * (link.kind === 'related' ? 0.65 : 1);
        if (length < 1e-4) {
          placed.scale.setScalar(0);
        } else {
          placed.position.set((fx + tx) / 2, (fy + ty) / 2, (fz + tz) / 2);
          placed.quaternion.setFromUnitVectors(
            this.arrowUp,
            this.arrowDirection.set(dx / length, dy / length, dz / length),
          );
          placed.scale.set(radius, length, radius);
        }
        placed.updateMatrix();
        this.thickLinks!.setMatrixAt(index, placed.matrix);
      });
      this.thickLinks.instanceMatrix.needsUpdate = true;
    } else {
      for (const [object, list] of [
        [this.lines, this.solid],
        [this.dashes, this.related],
      ] as const) {
        const position = object.geometry.getAttribute('position') as InstanceType<typeof BufferAttribute>;
        const values = position.array as Float32Array;
        list.forEach((link, index) => {
          const from = endAt(link.source);
          const to = endAt(link.target);
          const pos = index * 6;
          values[pos] = from.x ?? 0;
          values[pos + 1] = from.y ?? 0;
          values[pos + 2] = from.z ?? 0;
          values[pos + 3] = to.x ?? 0;
          values[pos + 4] = to.y ?? 0;
          values[pos + 5] = to.z ?? 0;
        });
        position.needsUpdate = true;
      }
      if (this.related.length) {
        this.dashes.computeLineDistances();
      }
    }

    this.pointed.forEach((link, index) => {
      const from = endAt(link.source);
      const to = endAt(link.target);
      const arrow = arrowAt(
        { x: from.x ?? 0, y: from.y ?? 0, z: from.z ?? 0 },
        { x: to.x ?? 0, y: to.y ?? 0, z: to.z ?? 0 },
        to.radius,
        ARROW * arrowScale,
      );
      placed.scale.setScalar(arrow ? arrowScale : 0);
      if (arrow) {
        placed.position.set(arrow.center.x, arrow.center.y, arrow.center.z);
        placed.quaternion.setFromUnitVectors(
          this.arrowUp,
          this.arrowDirection.set(arrow.direction.x, arrow.direction.y, arrow.direction.z),
        );
      }
      placed.updateMatrix();
      arrows.setMatrixAt(index, placed.matrix);
    });
    arrows.instanceMatrix.needsUpdate = true;
    return true;
  }

  private colorLinks(): void {
    const arrows = this.arrows;
    if (!arrows || !this.lines || !this.dashes) return;
    this.syncLinkAppearance();
    const color = this.tmpColor;
    const thick = (this.state?.display.linkThickness ?? 0.8) > 1;
    if (thick && this.thickLinks) {
      this.links.forEach((link, index) => {
        color.set(linkColor3D(link, this.highlight, this.theme, true));
        this.thickLinks!.setColorAt(index, color);
      });
      if (this.thickLinks.instanceColor) this.thickLinks.instanceColor.needsUpdate = true;
    } else {
      for (const [object, list] of [
        [this.lines, this.solid],
        [this.dashes, this.related],
      ] as const) {
        const attribute = object.geometry.getAttribute('color') as InstanceType<typeof BufferAttribute>;
        const values = attribute.array as Float32Array;
        list.forEach((link, index) => {
          color.set(linkColor3D(link, this.highlight, this.theme, false));
          const pos = index * 6;
          values[pos] = values[pos + 3] = color.r;
          values[pos + 1] = values[pos + 4] = color.g;
          values[pos + 2] = values[pos + 5] = color.b;
        });
        attribute.needsUpdate = true;
      }
    }
    this.pointed.forEach((link, index) => {
      color.set(linkColor3D(link, this.highlight, this.theme, false));
      arrows.setColorAt(index, color);
    });
    if (arrows.instanceColor) arrows.instanceColor.needsUpdate = true;
  }

  private clickNode(item: ThreeNode): void {
    const now = performance.now();
    const double = this.lastClick?.id === item.id && now - this.lastClick.at < DOUBLE_CLICK_MS;
    this.lastClick = double ? undefined : { id: item.id, at: now };
    if (item.tag) {
      window.clearTimeout(this.flyTimer);
      this.callbacks.onClickTag(item.tag, double);
      if (!double) {
        this.centeredTag = item.tag;
        this.moved = false;
        this.callbacks.onMoveChange();
        this.flyTimer = window.setTimeout(() => {
          this.flyTimer = undefined;
          this.flyTo(item);
        }, DOUBLE_CLICK_MS);
      }
      return;
    }
    if (item.type === '' && !double) {
      this.callbacks.onOpenDocument(item.id);
    }
  }

  private flyTo(item: ThreeNode): void {
    const graph = this.graph;
    if (!graph || item.x === undefined) return;
    window.clearTimeout(this.fitTimer);
    this.fitTimer = undefined;
    const target = { x: item.x, y: item.y ?? 0, z: item.z ?? 0 };
    const dest = computeFlyDestination(graph.cameraPosition(), target, FLY_DISTANCE);
    this.flyDest = { ...dest, until: performance.now() + FLY_MS + 1000 };
    graph.cameraPosition(dest, target, FLY_MS);
  }

  private grab(item: ThreeNode, translate: Point3D): void {
    if (this.state?.forces.dragTension ?? true) {
      if (!this.dragging) {
        this.dragging = true;
        this.restoreAlphaMin = true;
        this.graph?.d3AlphaMin(0);
      }
      return;
    }
    this.graph?.cooldownTicks(0);
    if (!this.homes.has(item)) {
      this.homes.set(item, {
        x: (item.x ?? 0) - translate.x,
        y: (item.y ?? 0) - translate.y,
        z: (item.z ?? 0) - translate.z,
      });
    }
    this.springs.delete(item);
  }

  private release(item: ThreeNode): void {
    if (this.state?.forces.dragTension ?? true) {
      this.dragging = false;
      return;
    }
    this.graph?.cooldownTicks(Infinity);
    if (!this.homes.has(item)) return;
    const from = { x: item.x ?? 0, y: item.y ?? 0, z: item.z ?? 0 };
    item.fx = from.x;
    item.fy = from.y;
    item.fz = from.z;
    this.springs.set(item, { from, start: performance.now() });
  }

  private syncDragMode(): void {
    if (this.state?.forces.dragTension ?? true) {
      for (const item of this.springs.keys()) {
        delete item.fx;
        delete item.fy;
        delete item.fz;
      }
      this.springs.clear();
      this.homes.clear();
      this.graph?.cooldownTicks(Infinity);
      return;
    }
    this.dragging = false;
    this.restoreAlphaMin = false;
    this.graph?.d3AlphaMin(ALPHA_MIN);
  }

  private applyForces(): void {
    const graph = this.graph;
    const forces = this.state?.forces;
    if (!graph || !forces) return;
    const degreeOf = (end: string | ThreeNode): number =>
      typeof end === 'string' ? (this.nodesById.get(end)?.degree ?? 1) : end.degree;
    const charge = graph.d3Force('charge');
    if (charge && 'strength' in charge && typeof charge.strength === 'function') {
      (charge as unknown as ChargeForce3D).strength(forces.repel * REPEL_SCALE);
    }
    const linkForce = graph.d3Force('link');
    if (linkForce && 'distance' in linkForce && typeof linkForce.distance === 'function') {
      (linkForce as unknown as LinkForce3D)
        .distance(forces.distance * DISTANCE_SCALE)
        .strength(item => forces.link / Math.max(1, Math.min(degreeOf(item.source), degreeOf(item.target))));
    }
  }

  private gravityForce(): ((alpha: number) => void) & { initialize: (nodes: ThreeNode[]) => void } {
    let nodes: (ThreeNode & { vx?: number; vy?: number; vz?: number })[] = [];
    const force = (alpha: number): void => {
      const pull = (this.state?.forces.center ?? 0.52) * CENTER_SCALE * alpha;
      for (const node of nodes) {
        node.vx = (node.vx ?? 0) - (node.x ?? 0) * pull;
        node.vy = (node.vy ?? 0) - (node.y ?? 0) * pull;
        node.vz = (node.vz ?? 0) - (node.z ?? 0) * pull;
      }
    };
    force.initialize = (list: ThreeNode[]) => {
      nodes = list;
    };
    return force;
  }

  private frame(): void {
    const graph = this.graph;
    if (!graph) return;
    const view = graph.camera() as PerspectiveCamera;
    const camera = view.position;
    const target = this.controls?.target ?? { x: 0, y: 0, z: 0 };
    const hadSprings = this.springs.size > 0;
    const now = performance.now();

    for (const [item, spring] of this.springs) {
      if ((item as { __initialFixedPos?: unknown }).__initialFixedPos) {
        spring.from = { x: item.x ?? 0, y: item.y ?? 0, z: item.z ?? 0 };
        spring.start = now;
        continue;
      }
      const home = this.homes.get(item);
      const done = !home || now - spring.start >= SPRING_MS || this.nodesById.get(item.id) !== item;
      if (home) {
        const at = springBack(spring.from, home, (now - spring.start) / SPRING_MS);
        item.x = item.fx = at.x;
        item.y = item.fy = at.y;
        item.z = item.fz = at.z;
        const object = this.visuals.get(item.id)?.dot?.parent;
        object?.position.set(at.x, at.y, at.z);
        object?.updateMatrixWorld();
      }
      if (done) {
        delete item.fx;
        delete item.fy;
        delete item.fz;
        this.springs.delete(item);
        this.homes.delete(item);
      }
    }

    const moved = this.placeLinks();
    this.placeDots(moved);

    const forward = typeof view.getWorldDirection === 'function' ? view.getWorldDirection(this.forward) : undefined;
    const height = graph.height();
    const fade = this.state?.display.textFadeThreshold ?? 0;
    const labelSize = this.state?.display.labelSize ?? 0.8;
    const perspective = this.state?.display.perspectiveLabels ?? true;
    const prev = this.lastFrame;
    const fx = forward?.x ?? 0;
    const fy = forward?.y ?? 0;
    const fz = forward?.z ?? -1;

    if (
      !moved &&
      !hadSprings &&
      !this.labelsDirty &&
      prev &&
      prev.cx === camera.x &&
      prev.cy === camera.y &&
      prev.cz === camera.z &&
      prev.fx === fx &&
      prev.fy === fy &&
      prev.fz === fz &&
      prev.tx === target.x &&
      prev.ty === target.y &&
      prev.tz === target.z &&
      prev.height === height &&
      prev.fov === view.fov &&
      prev.fade === fade &&
      prev.labelSize === labelSize &&
      prev.perspective === perspective
    ) {
      return;
    }

    this.lastFrame = {
      cx: camera.x,
      cy: camera.y,
      cz: camera.z,
      fx,
      fy,
      fz,
      tx: target.x,
      ty: target.y,
      tz: target.z,
      height,
      fov: view.fov,
      fade,
      labelSize,
      perspective,
    };
    this.labelsDirty = false;

    const pixels = (height / (2 * Math.tan((view.fov * Math.PI) / 360))) * TEXT_HEIGHT;
    const bounds = labelBounds(labelSize, perspective);
    let radius = 0;

    for (const item of this.nodesById.values()) {
      if (item.x === undefined) continue;
      radius = Math.max(radius, Math.hypot(item.x - target.x, (item.y ?? 0) - target.y, (item.z ?? 0) - target.z));
      const lit = !this.highlight.lit || this.highlight.lit.has(item.id);
      const distance = Math.hypot(camera.x - item.x, camera.y - (item.y ?? 0), camera.z - (item.z ?? 0));
      const opacity = computeLabelOpacity3D({
        distance,
        fadeThreshold: fade,
        lit,
        hasHighlight: !!this.highlight.lit,
      });
      if (opacity <= 0) {
        const existing = this.visuals.get(item.id)?.label;
        if (existing) existing.visible = false;
        continue;
      }
      const scale = computeLabelScale3D({
        camera,
        forward,
        point: { x: item.x, y: item.y ?? 0, z: item.z ?? 0 },
        distance,
        pixels,
        bounds,
      });
      if (scale === undefined) {
        const existing = this.visuals.get(item.id)?.label;
        if (existing) existing.visible = false;
        continue;
      }
      const label = this.ensureLabel(item);
      if (!label) continue;
      label.material.opacity = opacity;
      label.visible = true;
      const base = this.labelBase.get(label);
      if (!base) continue;
      label.scale.set(base.x * scale, base.y * scale, 1);
    }

    const fog = graph.scene().fog;
    if (fog && 'near' in fog && 'far' in fog) {
      const band = fogRange(Math.hypot(camera.x - target.x, camera.y - target.y, camera.z - target.z), radius);
      fog.near = band.near;
      fog.far = band.far;
    }
  }
}
