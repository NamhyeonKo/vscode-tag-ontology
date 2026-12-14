import type { Ontology } from 'tag-ontology';
import {
  applySearchFilter,
  buildLayer,
  computeTagWeights,
  edgeKey,
  focusIdsForMode,
  hierarchyColor,
  isDefaultTagSizing,
  linkTone,
  removeOrphans,
  t,
  tPlural,
  treePositions,
  vaultData,
  type EdgeKind,
  type NativeData,
  type Resolved,
  type ViewSettings,
} from 'tag-ontology/view';
import type { GraphMode, GraphState, Snapshot } from '../messages.ts';

export interface GraphNode2D {
  id: string;
  type: string;
  tag?: string;
  name: string;
  degree: number;
  weight?: number;
  radius: number;
  x?: number;
  y?: number;
  fx?: number;
  fy?: number;
}

export interface GraphLink2D {
  source: string | GraphNode2D;
  target: string | GraphNode2D;
  kind: EdgeKind | 'note';
}

export interface GraphThemeColors {
  background: string;
  note: string;
  tag: string;
  line: string;
  text: string;
  accent: string;
}

export interface GraphBuildResult {
  nodes: GraphNode2D[];
  links: GraphLink2D[];
  resolved: Resolved;
  base: NativeData;
  data: NativeData;
  treeHome: Map<string, { x: number; y: number }>;
  statusText: string;
}

export interface HighlightState {
  center?: string;
  lit?: Set<string>;
  hovered: boolean;
}

export interface FitInsets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface FitTransform {
  x: number;
  y: number;
  zoom: number;
}

const MAX_FIT_ZOOM = 1.4;
const MIN_FIT_ZOOM = 0.08;
const FIT_WORLD_MARGIN = 60;
const REVEAL_MIN_ZOOM = 1.15;
const REVEAL_MAX_ZOOM = 1.5;
const REVEAL_TARGET_RADIUS = 9;

function computeSafeBox(
  viewport: { width: number; height: number },
  insets: FitInsets,
): { availW: number; availH: number; centerX: number; centerY: number } {
  let left = Math.max(0, insets.left);
  let right = Math.max(0, insets.right);
  let top = Math.max(0, insets.top);
  let bottom = Math.max(0, insets.bottom);

  const maxH = viewport.width * 0.48;
  const sumH = left + right;
  if (sumH > maxH && sumH > 0) {
    const scaleH = maxH / sumH;
    left *= scaleH;
    right *= scaleH;
  }

  const maxV = viewport.height * 0.52;
  const sumV = top + bottom;
  if (sumV > maxV && sumV > 0) {
    const scaleV = maxV / sumV;
    top *= scaleV;
    bottom *= scaleV;
  }

  const availW = Math.max(40, viewport.width - left - right);
  const availH = Math.max(40, viewport.height - top - bottom);
  return {
    availW,
    availH,
    centerX: left + availW / 2,
    centerY: top + availH / 2,
  };
}

/** Compute center and capped zoom so positioned nodes fit cleanly inside the overlay safe area. */
export function computeFitTransform(
  nodes: readonly Pick<GraphNode2D, 'x' | 'y' | 'radius'>[],
  viewport: { width: number; height: number },
  insets: FitInsets,
): FitTransform | undefined {
  if (viewport.width <= 0 || viewport.height <= 0) {
    return undefined;
  }
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let count = 0;

  for (const node of nodes) {
    if (
      typeof node.x !== 'number' ||
      !Number.isFinite(node.x) ||
      typeof node.y !== 'number' ||
      !Number.isFinite(node.y)
    ) {
      continue;
    }
    const r = Math.max(0, node.radius);
    if (node.x - r < minX) minX = node.x - r;
    if (node.x + r > maxX) maxX = node.x + r;
    if (node.y - r < minY) minY = node.y - r;
    if (node.y + r > maxY) maxY = node.y + r;
    count++;
  }
  if (count === 0) {
    return undefined;
  }

  const safe = computeSafeBox(viewport, insets);
  const spanX = Math.max(0, maxX - minX);
  const spanY = Math.max(0, maxY - minY);
  const zoom = Math.max(
    MIN_FIT_ZOOM,
    Math.min(MAX_FIT_ZOOM, safe.availW / (spanX + FIT_WORLD_MARGIN), safe.availH / (spanY + FIT_WORLD_MARGIN)),
  );
  const midX = (minX + maxX) / 2;
  const midY = (minY + maxY) / 2;
  return {
    x: midX - (safe.centerX - viewport.width / 2) / zoom,
    y: midY - (safe.centerY - viewport.height / 2) / zoom,
    zoom,
  };
}

/** Compute center and reveal zoom for a clicked/selected node inside the overlay safe area. */
export function computeCenterTransform(
  node: Pick<GraphNode2D, 'x' | 'y' | 'radius'>,
  currentZoom: number,
  viewport: { width: number; height: number },
  insets: FitInsets,
): FitTransform | undefined {
  if (
    node.x === undefined ||
    node.y === undefined ||
    !Number.isFinite(node.x) ||
    !Number.isFinite(node.y) ||
    viewport.width <= 0 ||
    viewport.height <= 0
  ) {
    return undefined;
  }
  const desiredZoom = Math.min(REVEAL_MAX_ZOOM, Math.max(REVEAL_MIN_ZOOM, REVEAL_TARGET_RADIUS / Math.max(node.radius, 1)));
  const zoom = Math.max(currentZoom > 0 ? currentZoom : 0, desiredZoom);
  const safe = computeSafeBox(viewport, insets);
  return {
    x: node.x - (safe.centerX - viewport.width / 2) / zoom,
    y: node.y - (safe.centerY - viewport.height / 2) / zoom,
    zoom,
  };
}

/** Return the file stem of a relative markdown note path without directories or `.md`. */
export const basenameWithoutMd = (path: string): string => path.split('/').at(-1)!.replace(/\.md$/, '');
const endId = (end: string | GraphNode2D): string => (typeof end === 'string' ? end : end.id);

/** Blend two `#rrggbb` colors by `share` in [0, 1], returning `from` if either is not a 6-digit hex color. */
export function mixHex(from: string, to: string, share: number): string {
  if (!/^#[0-9a-f]{6}$/i.test(from) || !/^#[0-9a-f]{6}$/i.test(to)) {
    return from;
  }
  const tShare = Math.min(1, Math.max(0, share));
  return (
    '#' +
    [1, 3, 5]
      .map(at => {
        const a = parseInt(from.slice(at, at + 2), 16);
        const b = parseInt(to.slice(at, at + 2), 16);
        return Math.round(a + (b - a) * tShare)
          .toString(16)
          .padStart(2, '0');
      })
      .join('')
  );
}

/** Compare 2D layout, node insertion order, and link endpoints/kinds without stringifying. */
export function sameShape2D(
  prevLayout: GraphMode | undefined,
  prevNodes: ReadonlyMap<string, GraphNode2D>,
  prevLinks: readonly GraphLink2D[],
  nextLayout: GraphMode,
  nextNodes: ReadonlyMap<string, GraphNode2D>,
  nextLinks: readonly GraphLink2D[],
): boolean {
  if (prevLayout !== nextLayout || prevNodes.size !== nextNodes.size || prevLinks.length !== nextLinks.length) {
    return false;
  }
  const prevKeys = prevNodes.keys();
  for (const id of nextNodes.keys()) {
    if (prevKeys.next().value !== id) return false;
  }
  for (let i = 0; i < nextLinks.length; i++) {
    const a = nextLinks[i]!;
    const b = prevLinks[i]!;
    if (a.kind !== b.kind || endId(a.source) !== endId(b.source) || endId(a.target) !== endId(b.target)) {
      return false;
    }
  }
  return true;
}

/** Build 2D graph nodes, links, optional pinned tree coordinates, and the status line. */
export function buildGraph2D(input: {
  model: Ontology;
  snapshot: Snapshot;
  settings: ViewSettings;
  state: GraphState;
  previous?: ReadonlyMap<string, GraphNode2D>;
}): GraphBuildResult {
  const { model, snapshot, settings, state, previous } = input;
  const base = vaultData(snapshot.documents);
  const searched = applySearchFilter(base, state.filters.search);
  const showNotes = state.showNotes && state.layout === 'force';
  const layer = buildLayer(searched, model, {
    expanded: new Set(state.expanded),
    showNotes,
    showRelated: state.showRelated,
  });
  const filtered = state.filters.orphans ? layer.data : removeOrphans(layer.data);
  const dataNodes = filtered.nodes;

  const links: GraphLink2D[] = [];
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

  const nodes: GraphNode2D[] = [];
  for (const [id, rawNode] of Object.entries(dataNodes)) {
    const tag = layer.resolved.tagOf.get(id);
    const deg = degree.get(id) ?? 0;
    const weight = rawNode.type === 'tag'
      ? (weights?.get(id) ?? deg)
      : (settings.noteLinkSize ? deg : 0);
    const radius = (5.5 + Math.sqrt(weight) * 1.4) * state.display.nodeSize;
    const name = rawNode.type === 'tag' ? id : basenameWithoutMd(id);
    const kept = previous?.get(id);
    const item: GraphNode2D = kept ?? { id, type: rawNode.type, name, degree: deg, radius };
    item.type = rawNode.type;
    item.name = name;
    item.degree = deg;
    item.weight = weight;
    item.radius = radius;
    if (tag !== undefined) item.tag = tag;
    else delete item.tag;
    nodes.push(item);
  }

  const treeHome = new Map<string, { x: number; y: number }>();
  if (state.layout !== 'force') {
    const visibleIds = [...layer.resolved.visible]
      .map(tag => layer.resolved.idOf.get(tag)!)
      .filter(id => Object.hasOwn(dataNodes, id));
    const inTree = new Set(visibleIds);
    const broaderEdges: [string, string][] = [];
    for (const tag of layer.resolved.visible) {
      const to = layer.resolved.idOf.get(tag)!;
      if (!inTree.has(to)) continue;
      for (const parent of model.entries.get(tag)?.broader ?? []) {
        if (!layer.resolved.visible.has(parent)) continue;
        const from = layer.resolved.idOf.get(parent)!;
        if (inTree.has(from)) broaderEdges.push([from, to]);
      }
    }
    const outsideIds = nodes.map(n => n.id).filter(id => !inTree.has(id));
    const positions = treePositions(visibleIds, broaderEdges, state.layout === 'tree-horizontal', outsideIds);
    for (const node of nodes) {
      const pos = positions.get(node.id);
      if (pos) {
        treeHome.set(node.id, pos);
        node.x = pos.x;
        node.y = pos.y;
        node.fx = pos.x;
        node.fy = pos.y;
      }
    }
  } else {
    for (const node of nodes) {
      delete node.fx;
      delete node.fy;
    }
  }

  const noteCount = nodes.filter(n => n.type !== 'tag').length;
  const statusText = t('graph.statusCounts', {
    visible: layer.resolved.visible.size,
    total: model.placed.size,
    notes: tPlural('sidebar.suggestionNotes', noteCount),
    roots: tPlural('graph.countRoots', model.roots.length),
  });
  return { nodes, links, resolved: layer.resolved, base: searched, data: filtered, treeHome, statusText };
}

/** Determine active center and bright nodes: hover takes priority over Focus on selected tag. */
export function computeHighlight(input: {
  hoverId?: string;
  selectedTag?: string | null;
  links: readonly GraphLink2D[];
  base?: NativeData;
  data: NativeData;
  resolved: Resolved;
  model: Ontology;
  settings: ViewSettings;
}): HighlightState {
  const { hoverId, selectedTag, links, base, data, resolved, model, settings } = input;
  if (hoverId !== undefined) {
    const lit = new Set([hoverId]);
    for (const link of links) {
      const source = endId(link.source);
      const target = endId(link.target);
      if (source === hoverId) lit.add(target);
      if (target === hoverId) lit.add(source);
    }
    return { hovered: true, center: hoverId, lit };
  }
  if (settings.focusMode !== 'off' && selectedTag && resolved.visible.has(selectedTag)) {
    const center = resolved.idOf.get(selectedTag);
    const lit = focusIdsForMode({
      model,
      base: base ?? data,
      layered: data,
      resolved,
      tag: selectedTag,
      mode: settings.focusMode,
    });
    return { hovered: false, ...(center !== undefined && { center }), ...(lit !== undefined && { lit }) };
  }
  return { hovered: false };
}

/** Resolve fill color and opacity for a node under current color settings and highlight state. */
export function nodeColor2D(
  node: GraphNode2D,
  highlight: HighlightState,
  model: Ontology,
  settings: ViewSettings,
  theme: GraphThemeColors,
): { fill: string; alpha: number } {
  let fill: string;
  if (node.id === highlight.center) {
    fill = theme.accent;
  } else if (node.type !== 'tag') {
    fill = theme.note;
  } else if (settings.customColors && settings.hierarchyColors && node.tag) {
    fill = hierarchyColor(model, node.tag, settings.hierarchyPalette) ?? (settings.tagColor || theme.accent);
  } else if (settings.customColors) {
    fill = settings.tagColor || theme.accent;
  } else {
    fill = theme.tag;
  }
  const alpha = highlight.lit && !highlight.lit.has(node.id) ? 0.2 : 1;
  return { fill, alpha };
}

/** Resolve stroke color, opacity, dash, and arrow visibility for a 2D link. */
export function linkStyle2D(
  link: GraphLink2D,
  highlight: HighlightState,
  arrows: boolean,
  scale: number,
  theme: GraphThemeColors,
): { color: string; dashed: boolean; arrow: boolean; alpha: number } {
  const tone = linkTone(endId(link.source), endId(link.target), highlight);
  const color =
    tone === 'accent' ? theme.accent : tone === 'faded' ? mixHex(theme.line, theme.background, 0.6) : theme.line;
  const alpha = tone === 'accent' ? 0.9 : tone === 'faded' ? 0.85 : 0.7;
  const dashed = link.kind === 'related';
  const arrow =
    link.kind === 'broader' ? scale > 0.35 : link.kind === 'related' ? false : arrows && scale > 0.35;
  return { color, dashed, arrow, alpha };
}

/** Compute canvas label alpha from zoom scale, textFadeThreshold, and highlight state. */
export function labelOpacity2D(
  scale: number,
  threshold: number,
  highlighted: boolean,
  faded: boolean,
): number {
  if (highlighted) return 1;
  if (faded) return 0.15;
  const fadeStart = Math.pow(2, threshold * 0.5) * 0.3;
  const fadeEnd = fadeStart * 2.0;
  return Math.min(1, Math.max(0, (scale - fadeStart) / (fadeEnd - fadeStart)));
}
