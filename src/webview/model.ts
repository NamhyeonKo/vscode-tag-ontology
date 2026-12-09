import { Ontology, excluded, isShapeIssue, usage, type Draft, type Issue, type RawDictionary, type Suggestion } from 'tag-ontology';
import { groupNonCanonical, groupRedundant, hierarchyColor, type NonCanonicalGroup, type RedundantGroup, type ViewSettings } from 'tag-ontology/view';
import type { GraphMode, Snapshot, Source } from '../messages.ts';
import { current, type History } from './history.ts';

export interface Loaded { key: string; missing: boolean; model?: Ontology; error?: string }

/** Builds the ontology of a snapshot. A dictionary that does not load keeps the last model of the same folder, so forms and the check stay usable. */
export function loadModel(snapshot: Snapshot, last: Loaded | undefined): Loaded {
  const key = `${snapshot.source}\0${snapshot.root}`;
  // A project with no dictionary yet starts empty: the host creates the file on the first save.
  if (!snapshot.dictionary.exists && snapshot.source === 'vault') return { key, missing: true };
  try {
    return { key, missing: false, model: new Ontology(snapshot.dictionary.exists ? snapshot.raw : {}, snapshot.documents) };
  } catch (error) {
    const kept = last?.key === key ? last.model : undefined;
    return { key, missing: false, ...kept && { model: kept }, error: snapshot.issues.find(isShapeIssue)?.message ?? (error as Error).message };
  }
}

/** Hierarchy depth color, then the picked color, then the theme accent. */
export function tagColor(settings: ViewSettings, model: Ontology | undefined, tag?: string): string {
  if (settings.customColors && settings.hierarchyColors && model && tag) {
    const color = hierarchyColor(model, tag, settings.hierarchyPalette);
    if (color) return color;
  }
  return settings.tagColor || 'var(--color-accent)';
}

export function searchSuggestions(model: Ontology, query: string, limit?: number): Suggestion[] {
  return model.suggest(query, limit).map(s => s.alias === undefined ? { ...s, notes: model.counts(s.tag).direct } : s);
}

/** Tags used in notes but not in the dictionary: the most used first. */
export function nameSuggestions(model: Ontology, query: string): Suggestion[] {
  const q = query.trim().toLowerCase();
  return [...model.unregistered].filter(([tag]) => tag.toLowerCase().includes(q))
    .sort(([a, left], [b, right]) => right.length - left.length || a.localeCompare(b)).slice(0, 10)
    .map(([tag, notes]) => ({ tag, notes: notes.length }));
}

export type ListKey = 'parents' | 'children' | 'related';

/** The model can already hold tags added to the file after the form opened; the draft only knows `base`. */
export function pickerSuggestions(model: Ontology, base: RawDictionary, editing: string | undefined, draft: Draft, kind: ListKey, query: string): Suggestion[] {
  const skip = excluded(base, editing, draft, kind);
  return model.suggest(query, 50).filter(s => Object.hasOwn(base, s.tag) && !skip.has(s.tag)).slice(0, 10);
}

/** Digits share one group; anything else that is not a-z (another script) goes under its own first letter. */
export function letterGroups(tags: readonly string[]): [string, string[]][] {
  const groups = new Map<string, string[]>();
  for (const tag of [...tags].sort((a, b) => a.localeCompare(b))) {
    // An empty name loads with only a warning, so there may be no first character.
    const first = Array.from(tag)[0] ?? '', letter = /\d/.test(first) ? '0–9' : first.toUpperCase();
    let group = groups.get(letter);
    if (!group) groups.set(letter, group = []);
    group.push(tag);
  }
  return [...groups];
}

export interface CheckSections {
  problems: Issue[];
  unregistered: { tag: string; notes: string[]; similar: string[] }[];
  aliases: NonCanonicalGroup[];
  broader: RedundantGroup[];
  unused: string[];
}

export function checkSections(model: Ontology, snapshot: Snapshot): CheckSections {
  let found: ReturnType<typeof usage> | undefined;
  try { found = usage(snapshot.raw, snapshot.documents); } catch { /* the dictionary has errors; the model's own findings remain */ }
  return {
    problems: snapshot.issues,
    unregistered: [...model.unregistered].map(([tag, notes]) => ({ tag, notes, similar: found?.unregistered.find(item => item.tag === tag)?.similar ?? [] })),
    aliases: found ? groupNonCanonical(found.nonCanonical) : [],
    broader: found ? groupRedundant(found.redundant) : [],
    unused: model.unused,
  };
}

export interface Button { shown: boolean; enabled: boolean; active: boolean }
export type GraphButtonMode = 'open' | 'expand' | 'collapse' | 'leaf';
export interface NavState {
  back: boolean;
  forward: boolean;
  add: Button;
  edit: Button;
  check: Button;
  graph: Button & { mode: GraphButtonMode };
  search: boolean;
}

export function navState({
  history,
  source,
  loaded,
  form,
  graphOpen,
  graphMode,
  expanded,
}: {
  history: History;
  source: Source;
  loaded: Loaded | undefined;
  form?: 'new' | 'edit';
  graphOpen?: boolean;
  graphMode?: GraphMode;
  expanded?: ReadonlySet<string>;
}): NavState {
  const view = current(history), model = loaded?.model;
  // Forms start from the last dictionary that loaded, so they wait while the file is missing or broken.
  const ready = !!model && !loaded.missing && loaded.error === undefined, writable = source === 'project';
  let graph: NavState['graph'];
  if (!graphOpen) {
    graph = { shown: true, enabled: !!model, active: false, mode: 'open' };
  } else if (graphMode !== 'explorer' && view.kind === 'tag' && model && (model.children.get(view.tag)?.length ?? 0) > 0) {
    const active = expanded?.has(view.tag) ?? false;
    graph = { shown: true, enabled: true, active, mode: active ? 'collapse' : 'expand' };
  } else {
    graph = { shown: true, enabled: false, active: false, mode: 'leaf' };
  }
  return {
    back: history.at > 0,
    forward: history.at < history.views.length - 1,
    add: { shown: writable, enabled: ready, active: form === 'new' },
    edit: { shown: writable, enabled: ready && view.kind === 'tag' && model.entries.has(view.tag), active: form === 'edit' },
    check: { shown: true, enabled: !!model, active: view.kind === 'check' },
    graph,
    // Searching would only leave the form, so the box steps aside while one is open.
    search: form === undefined,
  };
}
