import type { Ontology } from 'tag-ontology';
import {
  applySearchFilter,
  buildLayer,
  cameraDepth,
  computeTagWeights,
  edgeKey,
  isDefaultTagSizing,
  labelScale,
  linkTone,
  removeOrphans,
  t,
  tPlural,
  vaultData,
  type EdgeKind,
  type NativeData,
  type Point3D,
  type Resolved,
  type ViewSettings,
} from 'tag-ontology/view';
import type { GraphState, Snapshot } from '../messages.ts';
import {
  basenameWithoutMd,
  computeHighlight,
  mixHex,
  nodeColor2D,
  type GraphThemeColors,
  type HighlightState,
} from './graph-model.ts';

export interface GraphNode3D {
  id: string;
  type: string;
  tag?: string;
  name: string;
  degree: number;
  weight?: number;
  radius: number;
  x?: number;
  y?: number;
  z?: number;
  fx?: number;
  fy?: number;
  fz?: number;
}

export interface GraphLink3D {
  source: string | GraphNode3D;
  target: string | GraphNode3D;
  kind: EdgeKind | 'note';
}

export type Highlight3D = HighlightState;

export interface Graph3DData {
  nodes: GraphNode3D[];
  links: GraphLink3D[];
  resolved: Resolved;
  base: NativeData;
  data: NativeData;
  statusText: string;
  visibleNoteCount: number;
  resized: boolean;
}

const LABEL_NEAR = 300;
const LABEL_FAR = 650;
const FADED_LABEL = 0.15;

/** Compute sphere radius matching Obsidian 3D graph proportions. */
export const radiusOf3D = (degree: number, nodeSize: number): number =>
  (1.4 + Math.sqrt(Math.max(0, degree)) * 0.3) * nodeSize;

/** Resolve the node ID from a link endpoint string or node object. */
export const linkEndId = (end: string | Pick<GraphNode3D, 'id'>): string =>
  typeof end === 'string' ? end : end.id;

/** Compare 3D node insertion order and link endpoints/kinds without stringifying. */
export function sameShape3D(
  prevNodes: ReadonlyMap<string, GraphNode3D>,
  prevLinks: readonly GraphLink3D[],
  nextNodes: ReadonlyMap<string, GraphNode3D>,
  nextLinks: readonly GraphLink3D[],
): boolean {
  if (prevNodes.size !== nextNodes.size || prevLinks.length !== nextLinks.length) {
    return false;
  }
  const prevKeys = prevNodes.keys();
  for (const id of nextNodes.keys()) {
    if (prevKeys.next().value !== id) return false;
  }
  for (let i = 0; i < nextLinks.length; i++) {
    const a = nextLinks[i]!;
    const b = prevLinks[i]!;
    if (a.kind !== b.kind || linkEndId(a.source) !== linkEndId(b.source) || linkEndId(a.target) !== linkEndId(b.target)) {
      return false;
    }
  }
  return true;
}

/** Build 3D graph nodes and links, preserving existing node positions and seeding new nodes beside neighbors. */
export function buildGraph3D(input: {
  model: Ontology;
  snapshot: Snapshot;
  settings: ViewSettings;
  state: GraphState;
  previous?: ReadonlyMap<string, GraphNode3D>;
  random?: () => number;
}): Graph3DData {
  const { model, snapshot, settings, state, previous, random = Math.random } = input;
  const base = vaultData(snapshot.documents);
  const searched = applySearchFilter(base, state.filters.search);
  const layer = buildLayer(searched, model, {
    expanded: new Set(state.expanded),
    showNotes: state.showNotes,
    showRelated: state.showRelated,
  });
  const filtered = state.filters.orphans ? layer.data : removeOrphans(layer.data);
  const dataNodes = filtered.nodes;

  const links: GraphLink3D[] = [];
  const degree = new Map<string, number>();
  for (const [id, node] of Object.entries(dataNodes)) {
    for (const target of Object.keys(node.links)) {
      if (!Object.hasOwn(dataNodes, target)) continue;
      links.push({ source: id, target, kind: layer.kinds.get(edgeKey(id, target)) ?? 'note' });
      degree.set(id, (degree.get(id) ?? 0) + 1);
      degree.set(target, (degree.get(target) ?? 0) + 1);
    }
  }

  const weights = isDefaultTagSizing(settings.tagSizeMode, settings.tagSizeBasis)
    ? undefined
    : computeTagWeights({
        model,
        base: searched,
        layered: filtered,
        resolved: layer.resolved,
        expanded: new Set(state.expanded),
        mode: settings.tagSizeMode,
        basis: settings.tagSizeBasis,
      });

  const nodes: GraphNode3D[] = [];
  const fresh: GraphNode3D[] = [];
  let resized = false;
  for (const [id, rawNode] of Object.entries(dataNodes)) {
    const tag = layer.resolved.tagOf.get(id);
    const deg = degree.get(id) ?? 0;
    const weight = rawNode.type === 'tag'
      ? (weights?.get(id) ?? deg)
      : (settings.noteLinkSize ? deg : 0);
    const radius = radiusOf3D(weight, state.display.nodeSize);
    const name = rawNode.type === 'tag' ? id : basenameWithoutMd(id);
    const kept = previous?.get(id);
    if (kept && kept.radius !== radius) {
      resized = true;
    }
    const item: GraphNode3D = kept ?? { id, type: rawNode.type, name, degree: deg, radius };
    if (!kept) {
      fresh.push(item);
    }
    item.type = rawNode.type;
    item.name = name;
    item.degree = deg;
    item.weight = weight;
    item.radius = radius;
    if (tag !== undefined) item.tag = tag;
    else delete item.tag;
    nodes.push(item);
  }

  if (fresh.length > 0 && previous && previous.size > 0) {
    const neighbors = new Map<string, string[]>();
    const addNeighbor = (from: string, to: string): void => {
      const list = neighbors.get(from);
      if (list) list.push(to);
      else neighbors.set(from, [to]);
    };
    for (const link of links) {
      const source = linkEndId(link.source);
      const target = linkEndId(link.target);
      addNeighbor(source, target);
      addNeighbor(target, source);
    }
    const jitter = () => (random() - 0.5) * 6;
    for (const item of fresh) {
      const anchorId = (neighbors.get(item.id) ?? []).find(id => previous.has(id));
      const anchor = anchorId !== undefined ? previous.get(anchorId) : undefined;
      if (anchor?.x === undefined) continue;
      item.x = anchor.x + jitter();
      item.y = (anchor.y ?? 0) + jitter();
      item.z = (anchor.z ?? 0) + jitter();
    }
  }

  const visibleNoteCount = nodes.filter(node => node.type !== 'tag').length;
  const statusText = t('graph.statusCounts', {
    visible: layer.resolved.visible.size,
    total: model.placed.size,
    notes: tPlural('sidebar.suggestionNotes', visibleNoteCount),
    roots: tPlural('graph.countRoots', model.roots.length),
  });
  return { nodes, links, resolved: layer.resolved, base: searched, data: filtered, statusText, visibleNoteCount, resized };
}

/** Determine active center and bright node IDs in 3D, prioritizing hover over Focus selection. */
export function computeHighlight3D(input: {
  hoverId?: string;
  selectedTag?: string | null;
  links: readonly GraphLink3D[];
  base?: NativeData;
  data: NativeData;
  resolved: Resolved;
  model: Ontology;
  settings: ViewSettings;
}): Highlight3D {
  return computeHighlight(input);
}

/** Resolve fill color for a 3D node under active highlight, settings, and theme colors. */
export function nodeColor3D(
  node: GraphNode3D,
  highlight: Highlight3D,
  model: Ontology,
  settings: ViewSettings,
  theme: GraphThemeColors,
): string {
  return nodeColor2D(node, highlight, model, settings, theme).fill;
}

/** Resolve 3D link hex color (accent, faded, or base), optionally darkening related thick cylinders toward background. */
export function linkColor3D(
  link: GraphLink3D,
  highlight: Highlight3D,
  theme: GraphThemeColors,
  relatedTint = false,
): string {
  const tone = linkTone(linkEndId(link.source), linkEndId(link.target), highlight);
  const base =
    tone === 'accent'
      ? theme.accent
      : tone === 'faded'
        ? mixHex(theme.line, theme.background, 0.7)
        : theme.line;
  return relatedTint && link.kind === 'related' ? mixHex(base, theme.background, 0.25) : base;
}

/** Compute 3D label opacity from camera distance, fade threshold slider, and highlight status. */
export function computeLabelOpacity3D(input: {
  distance: number;
  fadeThreshold: number;
  lit: boolean;
  hasHighlight: boolean;
}): number {
  const fadeFactor = 2 ** (-input.fadeThreshold);
  const near = LABEL_NEAR * fadeFactor;
  const farBand = LABEL_FAR * fadeFactor;
  const far = farBand > near ? Math.min(1, Math.max(0, (farBand - input.distance) / (farBand - near))) : 0;
  if (!input.lit) return FADED_LABEL * far;
  return input.hasHighlight ? 1 : far;
}

/** Compute 3D label scale, returning `undefined` when the node sits behind the camera (`depth <= 0`). */
export function computeLabelScale3D(input: {
  camera: Point3D;
  forward?: Point3D | undefined;
  point: Point3D;
  distance: number;
  pixels: number;
  bounds: { min: number; max: number };
}): number | undefined {
  const depth = input.forward ? cameraDepth(input.camera, input.forward, input.point) : input.distance;
  if (input.forward && depth <= 0) return undefined;
  return labelScale(input.pixels / Math.max(0.001, depth), input.bounds.min, input.bounds.max);
}

/** Place camera `flyDistance` away from `target` along the current camera viewing ray. */
export function computeFlyDestination(camera: Point3D, target: Point3D, flyDistance = 90): Point3D {
  const dx = camera.x - target.x;
  const dy = camera.y - target.y;
  const dz = camera.z - target.z;
  const length = Math.hypot(dx, dy, dz) || 1;
  return {
    x: target.x + (dx / length) * flyDistance,
    y: target.y + (dy / length) * flyDistance,
    z: target.z + (dz / length) * flyDistance,
  };
}
