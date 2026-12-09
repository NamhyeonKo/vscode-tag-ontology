import type { Ontology } from 'tag-ontology';
import {
  facetColors,
  hierarchyColor,
  relativeTime,
  searchAround,
  t,
  tPlural,
  type Card,
  type OnCanvas,
  type ViewSettings,
} from 'tag-ontology/view';
import type { DatedNote, DocumentInfo } from '../messages.ts';

export interface ExplorerColors {
  tag: string;
  muted: string;
  line: string;
  card: string;
  border: string;
  text: string;
  accent: string;
}

export type ExplorerAction = 'children' | 'parents' | 'related';

const WIDTH = { tag: 230, note: 210, group: 220 } as const;

const basenameWithoutMd = (path: string): string => path.split('/').at(-1)!.replace(/\.md$/, '');
const folderOf = (path: string): string => path.split('/').slice(0, -1).join('/') || '/';

/** Index document modification timestamps from the latest snapshot metadata. */
export function documentMtimeMap(documents: readonly DocumentInfo[]): Map<string, number> {
  return new Map(documents.map(doc => [doc.path, doc.mtime ?? 0]));
}

/** Build the pure SVG card definition for a dictionary tag. */
export function explorerTagCard(input: {
  model: Ontology;
  tag: string;
  settings: ViewSettings;
  colors: ExplorerColors;
  facets?: ReadonlyMap<string, string>;
}): Card {
  const { model, tag, settings, colors } = input;
  const entry = model.entries.get(tag);
  const counts = model.counts(tag);
  const facets =
    input.facets ?? facetColors([...model.entries.values()].flatMap(item => (item.facet ? [item.facet] : [])));

  let color = colors.tag;
  if (settings.customColors) {
    if (settings.hierarchyColors) {
      color = hierarchyColor(model, tag, settings.hierarchyPalette) ?? (settings.tagColor || colors.accent);
    } else {
      color = settings.tagColor || colors.accent;
    }
  } else if (entry?.facet) {
    color = facets.get(entry.facet) ?? colors.tag;
  }

  return {
    icon: 'tag',
    color,
    title: `#${tag}`,
    sub: t('explorer.cardSub', {
      detail: entry?.facet ?? t('explorer.conceptFallback'),
      kind: t('explorer.kindTag'),
    }),
    width: WIDTH.tag,
    rows: [
      [t('explorer.rowDirectNotes'), String(counts.direct)],
      [t('explorer.rowIncludingDescendants'), String(counts.rollup)],
      [t('explorer.rowChildren'), String(model.children.get(tag)?.length ?? 0)],
    ],
  };
}

/** Build the pure SVG card definition for a note card. */
export function explorerNoteCard(path: string, mtime: number, colors: ExplorerColors, now = Date.now()): Card {
  return {
    icon: 'note',
    color: colors.muted,
    title: basenameWithoutMd(path),
    sub: t('explorer.cardSub', { detail: folderOf(path), kind: t('explorer.kindNote') }),
    width: WIDTH.note,
    rows: [[t('explorer.rowModified'), relativeTime(mtime, now)]],
  };
}

/** Build the pure SVG card definition for a stacked group of notes under a tag. */
export function explorerGroupCard(
  tag: string,
  notes: readonly DatedNote[],
  colors: ExplorerColors,
  now = Date.now(),
): Card {
  return {
    icon: 'group',
    color: colors.accent,
    stacked: true,
    title: tPlural('sidebar.suggestionNotes', notes.length),
    sub: t('explorer.cardSub', { detail: `#${tag}`, kind: t('explorer.kindGroup') }),
    width: WIDTH.group,
    rows: [[t('explorer.rowLatest'), relativeTime(notes[0]?.mtime ?? 0, now)]],
  };
}

/** Build the enabled context-menu items for a tag card based on off-canvas relations. */
export function explorerTagMenuSpec(
  model: Ontology,
  tag: string,
  on: OnCanvas,
): { expansions: { kind: ExplorerAction; label: string }[]; showNotesCount: number } {
  const around = searchAround(model, tag, on);
  const candidates: [ExplorerAction, string, number][] = [
    ['children', t('explorer.expandChildren', { count: around.children.length }), around.children.length],
    ['parents', t('explorer.expandParents', { count: around.parents.length }), around.parents.length],
    ['related', t('explorer.expandRelated', { count: around.related.length }), around.related.length],
  ];
  return {
    expansions: candidates.filter(([, , count]) => count > 0).map(([kind, label]) => ({ kind, label })),
    showNotesCount: around.notes.length,
  };
}

/** Format the bottom status bar text for cards currently on the explorer canvas. */
export function explorerStatusLine(on: OnCanvas): string {
  return t('explorer.statusLine', {
    tags: tPlural('explorer.countTags', on.tags.size),
    notes: tPlural('sidebar.suggestionNotes', on.notes.size),
    groups: tPlural('explorer.countGroups', on.groups.size),
  });
}
