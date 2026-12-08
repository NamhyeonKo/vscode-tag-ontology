export type PanelView = { kind: 'home' } | { kind: 'tag'; tag: string } | { kind: 'check' };
export interface History { views: PanelView[]; at: number }

export const START: History = { views: [{ kind: 'home' }], at: 0 };

const same = (a: PanelView, b: PanelView) => a.kind === b.kind && (a.kind !== 'tag' || (b.kind === 'tag' && a.tag === b.tag));

export const current = (history: History): PanelView => history.views[history.at]!;

/** Like a browser: a new view drops the forward entries; the view already shown changes nothing. */
export function go(history: History, view: PanelView): History {
  if (same(current(history), view)) return history;
  return { views: [...history.views.slice(0, history.at + 1), view], at: history.at + 1 };
}

export function step(history: History, by: -1 | 1): History {
  const at = history.at + by;
  return at < 0 || at >= history.views.length ? history : { ...history, at };
}

export function renameTag(history: History, from: string, to: string): History {
  return { ...history, views: history.views.map(view => view.kind === 'tag' && view.tag === from ? { kind: 'tag', tag: to } : view) };
}

/** A deleted tag leaves the history up to the current view, and so do the neighbors that would then repeat. */
export function dropTag(history: History, tag: string): History {
  const kept = history.views.slice(0, history.at + 1).filter(view => !(view.kind === 'tag' && view.tag === tag));
  const views = kept.filter((view, i) => i === 0 || !same(view, kept[i - 1]!));
  return views.length ? { views, at: views.length - 1 } : START;
}
