import type { Ontology } from 'tag-ontology';
import type { ViewSettings } from 'tag-ontology/view';
import type { GraphMode } from './state.ts';

/** Add `tag` and all of its `broader` ancestors to the expanded set, preserving existing order. */
export function ancestorsToExpand(model: Ontology, expanded: readonly string[], tag: string): string[] {
  if (!model.entries.has(tag)) {
    return [...expanded];
  }
  const result = new Set(expanded);
  const pending = [tag];
  const seen = new Set<string>();
  while (pending.length > 0) {
    const current = pending.pop()!;
    if (seen.has(current) || !model.entries.has(current)) {
      continue;
    }
    seen.add(current);
    result.add(current);
    for (const parent of model.entries.get(current)?.broader ?? []) {
      pending.push(parent);
    }
  }
  return [...result];
}

/** Toggle a single tag in the expanded list without affecting other expanded tags. */
export function toggleExpandedList(expanded: readonly string[], tag: string): string[] {
  return expanded.includes(tag) ? expanded.filter(item => item !== tag) : [...expanded, tag];
}

/** Drop expanded tags that are no longer present in the loaded ontology. */
export function pruneExpanded(model: Ontology, expanded: readonly string[]): string[] {
  return expanded.filter(tag => model.entries.has(tag));
}

/** Fall back to `force` when the selected graph mode is turned off in settings. */
export function coerceLayout(
  layout: GraphMode,
  settings: Pick<ViewSettings, 'enableTree' | 'enableTreeHorizontal' | 'enable3d' | 'enableExplorer'>,
): GraphMode {
  if (layout === 'tree' && !settings.enableTree) {
    return 'force';
  }
  if (layout === 'tree-horizontal' && !settings.enableTreeHorizontal) {
    return 'force';
  }
  if (layout === '3d' && !settings.enable3d) {
    return 'force';
  }
  if (layout === 'explorer' && !settings.enableExplorer) {
    return 'force';
  }
  return layout;
}
