import {
  DEFAULT_VIEW_SETTINGS,
  FORCES,
  LABEL_SIZE,
  LINK_THICKNESS,
  NODE_SIZE,
  TEXT_FADE,
} from 'tag-ontology/view';

export type GraphMode = 'force' | 'mindmap' | 'tree' | 'tree-horizontal' | '3d' | 'explorer';
export type Layout2D = GraphMode;

export interface GraphFilters2D {
  search: string;
  orphans: boolean;
}

export interface GraphDisplay2D {
  arrows: boolean;
  textFadeThreshold: number;
  nodeSize: number;
  linkThickness: number;
  perspectiveLabels: boolean;
  labelSize: number;
}

export interface GraphForces2D {
  center: number;
  repel: number;
  link: number;
  distance: number;
  dragTension: boolean;
}

export interface GraphState {
  layout: GraphMode;
  expanded: string[];
  showNotes: boolean;
  showRelated: boolean;
  filters: GraphFilters2D;
  display: GraphDisplay2D;
  forces: GraphForces2D;
}

export interface GraphStatePatch {
  layout?: GraphMode;
  expanded?: string[];
  showNotes?: boolean;
  showRelated?: boolean;
  filters?: Partial<GraphFilters2D>;
  display?: Partial<GraphDisplay2D>;
  forces?: Partial<GraphForces2D>;
}

export const DEFAULT_GRAPH_STATE: GraphState = {
  layout: 'force',
  expanded: [],
  showNotes: DEFAULT_VIEW_SETTINGS.showNotes,
  showRelated: DEFAULT_VIEW_SETTINGS.showRelated,
  filters: {
    search: '',
    orphans: DEFAULT_VIEW_SETTINGS.filters3d.orphans,
  },
  display: {
    ...DEFAULT_VIEW_SETTINGS.display3d,
    perspectiveLabels: DEFAULT_VIEW_SETTINGS.perspectiveLabels,
    labelSize: DEFAULT_VIEW_SETTINGS.labelSize,
  },
  forces: {
    ...DEFAULT_VIEW_SETTINGS.forces3d,
    dragTension: DEFAULT_VIEW_SETTINGS.dragTension3d,
  },
};

const isRecord = (raw: unknown): raw is Record<string, unknown> =>
  raw !== null && typeof raw === 'object' && !Array.isArray(raw);

const numberIn = (value: unknown, { min, max }: { min: number; max: number }, fallback: number): number =>
  typeof value === 'number' && value >= min && value <= max ? value : fallback;

const boolOr = (value: unknown, fallback: boolean): boolean =>
  typeof value === 'boolean' ? value : fallback;

/** Sanitize persisted 2D graph workspace state, falling back to safe defaults on invalid fields. */
export function sanitizeGraphState(raw: unknown): GraphState {
  const value = isRecord(raw) ? raw : {};
  const filtersRaw = isRecord(value.filters) ? value.filters : {};
  const displayRaw = isRecord(value.display) ? value.display : {};
  const forcesRaw = isRecord(value.forces) ? value.forces : {};
  const layout: GraphMode =
    value.layout === 'mindmap' ||
    value.layout === 'tree' ||
    value.layout === 'tree-horizontal' ||
    value.layout === '3d' ||
    value.layout === 'explorer'
      ? value.layout
      : 'force';
  const expanded = Array.isArray(value.expanded)
    ? [...new Set(value.expanded.filter((tag): tag is string => typeof tag === 'string'))]
    : [];

  return {
    layout,
    expanded,
    showNotes: boolOr(value.showNotes, DEFAULT_GRAPH_STATE.showNotes),
    showRelated: boolOr(value.showRelated, DEFAULT_GRAPH_STATE.showRelated),
    filters: {
      search: typeof filtersRaw.search === 'string' ? filtersRaw.search.slice(0, 500) : DEFAULT_GRAPH_STATE.filters.search,
      orphans: boolOr(filtersRaw.orphans, DEFAULT_GRAPH_STATE.filters.orphans),
    },
    display: {
      arrows: boolOr(displayRaw.arrows, DEFAULT_GRAPH_STATE.display.arrows),
      textFadeThreshold: numberIn(displayRaw.textFadeThreshold, TEXT_FADE, DEFAULT_GRAPH_STATE.display.textFadeThreshold),
      nodeSize: numberIn(displayRaw.nodeSize, NODE_SIZE, DEFAULT_GRAPH_STATE.display.nodeSize),
      linkThickness: numberIn(displayRaw.linkThickness, LINK_THICKNESS, DEFAULT_GRAPH_STATE.display.linkThickness),
      perspectiveLabels: boolOr(displayRaw.perspectiveLabels, DEFAULT_GRAPH_STATE.display.perspectiveLabels),
      labelSize: numberIn(displayRaw.labelSize, LABEL_SIZE, DEFAULT_GRAPH_STATE.display.labelSize),
    },
    forces: {
      center: numberIn(forcesRaw.center, FORCES.center, DEFAULT_GRAPH_STATE.forces.center),
      repel: numberIn(forcesRaw.repel, FORCES.repel, DEFAULT_GRAPH_STATE.forces.repel),
      link: numberIn(forcesRaw.link, FORCES.link, DEFAULT_GRAPH_STATE.forces.link),
      distance: numberIn(forcesRaw.distance, FORCES.distance, DEFAULT_GRAPH_STATE.forces.distance),
      dragTension: boolOr(forcesRaw.dragTension, DEFAULT_GRAPH_STATE.forces.dragTension),
    },
  };
}

/** Merge a partial update into the current 2D graph state and re-sanitize all fields. */
export function mergeGraphState(current: GraphState, patch: GraphStatePatch): GraphState {
  return sanitizeGraphState({
    ...current,
    ...patch,
    filters: { ...current.filters, ...patch.filters },
    display: { ...current.display, ...patch.display },
    forces: { ...current.forces, ...patch.forces },
  });
}
