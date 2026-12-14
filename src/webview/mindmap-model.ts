import type { Ontology } from 'tag-ontology';
import {
  applySearchFilter,
  buildLayer,
  edgeKey,
  focusIdsForMode,
  mindmapPositions,
  t,
  tPlural,
  vaultData,
  type NativeData,
  type Resolved,
  type ViewSettings,
} from 'tag-ontology/view';
import type { GraphFilters2D, Snapshot } from '../messages.ts';
import { tagColor } from './model.ts';

export interface MindMapNode {
  id: string;
  tag?: string;
  name: string;
  x: number;
  y: number;
  color?: string;
  expandable: boolean;
  expanded: boolean;
}

export interface MindMapEdge {
  source: string;
  target: string;
  related: boolean;
}

export interface MindMapData {
  root?: string;
  roots: string[];
  startFrom?: string;
  nodes: MindMapNode[];
  edges: MindMapEdge[];
  resolved?: Resolved;
  data?: NativeData;
  selectedId?: string;
  anchor?: string;
  statusText: string;
}

/** Build the pure mind map layout, nodes, edges, and status text for a starting root tag. */
export function buildMindMapData(input: {
  model: Ontology;
  snapshot: Snapshot;
  settings: ViewSettings;
  root?: string;
  expanded: readonly string[];
  showRelated: boolean;
  selectedTag?: string | null;
  filters?: GraphFilters2D;
  anchor?: string;
}): MindMapData {
  const { model, snapshot, settings, root, showRelated, selectedTag, filters, anchor } = input;
  const startFrom = selectedTag && model.placed.has(selectedTag) ? selectedTag : undefined;
  if (!root || !model.placed.has(root)) {
    return {
      roots: [...model.roots],
      ...(startFrom !== undefined && { startFrom }),
      nodes: [],
      edges: [],
      statusText: t('graph.statusMindmapPick'),
    };
  }

  const expandedSet = new Set(input.expanded);
  const rawBase = vaultData(snapshot.documents);
  const base = filters?.search.trim() ? applySearchFilter(rawBase, filters.search) : rawBase;
  const layer = buildLayer(base, model, {
    root,
    expanded: expandedSet,
    showNotes: false,
    showRelated,
  });

  const { resolved, data, kinds } = layer;
  const visibleIds = [...resolved.visible].map(tag => resolved.idOf.get(tag)!);
  const inTree = new Set(visibleIds);
  const treeEdges: [string, string][] = [];
  for (const tag of resolved.visible) {
    for (const parent of model.entries.get(tag)?.broader ?? []) {
      if (resolved.visible.has(parent) && expandedSet.has(parent)) {
        treeEdges.push([resolved.idOf.get(parent)!, resolved.idOf.get(tag)!]);
      }
    }
  }
  const outsideIds = Object.keys(data.nodes).filter(id => !inTree.has(id));
  const positions = mindmapPositions(visibleIds, treeEdges, outsideIds);

  const nodes: MindMapNode[] = [];
  const ids = new Set<string>();
  for (const id of Object.keys(data.nodes)) {
    const pos = positions.get(id);
    if (!pos) continue;
    const tag = resolved.tagOf.get(id);
    const color = settings.customColors ? tagColor(settings, model, tag) : undefined;
    nodes.push({
      id,
      ...(tag !== undefined && { tag }),
      name: tag ?? id,
      x: pos.x,
      y: pos.y,
      ...(color !== undefined && { color }),
      expandable: !!tag && (model.children.get(tag) ?? []).some(child => resolved.range.has(child)),
      expanded: !!tag && expandedSet.has(tag),
    });
    ids.add(id);
  }

  const edges: MindMapEdge[] = [];
  for (const [source, node] of Object.entries(data.nodes)) {
    if (!ids.has(source)) continue;
    for (const target of Object.keys(node.links)) {
      if (!ids.has(target)) continue;
      const related = kinds.get(edgeKey(source, target)) === 'related';
      const parentTag = resolved.tagOf.get(source);
      if (!related && parentTag && !expandedSet.has(parentTag)) continue;
      edges.push({ source, target, related });
    }
  }

  const selectedId = selectedTag ? resolved.idOf.get(selectedTag) : undefined;
  const statusText = t('graph.statusCounts', {
    visible: resolved.visible.size,
    total: model.placed.size,
    notes: tPlural('sidebar.suggestionNotes', 0),
    roots: tPlural('graph.countRoots', model.roots.length),
  });

  return {
    root,
    roots: [...model.roots],
    ...(startFrom !== undefined && { startFrom }),
    nodes,
    edges,
    resolved,
    data,
    ...(selectedId !== undefined && { selectedId }),
    ...(anchor !== undefined && { anchor }),
    statusText,
  };
}

/** Compute bright node IDs when Focus is active in the mind map. */
export function computeMindMapBright(input: {
  model: Ontology;
  data?: NativeData | undefined;
  resolved?: Resolved | undefined;
  settings: ViewSettings;
  selectedTag?: string | null | undefined;
}): ReadonlySet<string> | undefined {
  const { model, data, resolved, settings, selectedTag } = input;
  if (settings.focusMode === 'off' || !data || !resolved || !selectedTag || !resolved.visible.has(selectedTag)) {
    return undefined;
  }
  return focusIdsForMode({
    model,
    layered: data,
    resolved,
    tag: selectedTag,
    mode: settings.focusMode,
  });
}

/** Add every ancestor between `root` and `target` into `expanded` so `target` becomes visible in the mind map. */
export function mindmapAncestorsToExpand(
  model: Ontology,
  expanded: readonly string[],
  root: string,
  target: string,
): string[] {
  if (!model.placed.has(root) || !model.entries.has(target) || target === root) {
    return [...expanded];
  }
  const subtree = new Set([root, ...model.descendants(root)]);
  if (!subtree.has(target)) {
    return [...expanded];
  }
  const next = new Set(expanded);
  const queue = [...(model.entries.get(target)?.broader ?? [])];
  const seen = new Set<string>();
  while (queue.length > 0) {
    const parent = queue.pop()!;
    if (seen.has(parent) || !subtree.has(parent)) continue;
    seen.add(parent);
    next.add(parent);
    if (parent !== root) {
      queue.push(...(model.entries.get(parent)?.broader ?? []));
    }
  }
  return [...next];
}
