import type { Suggestion } from 'tag-ontology';
import { tPlural } from 'tag-ontology/view';
import { el } from './dom.ts';

/** Enter that commits an IME composition (e.g. Korean) is not a submit. */
export function isSubmitKey(event: Pick<KeyboardEvent, 'key' | 'isComposing'>): boolean {
  return event.key === 'Enter' && !event.isComposing;
}

/** The row ArrowDown/ArrowUp moves to, wrapping around; -1 with no rows. Other keys keep the row. */
export function nextIndex(index: number, count: number, key: string): number {
  if (count === 0) return -1;
  if (key === 'ArrowDown') return (index + 1) % count;
  if (key === 'ArrowUp') return index <= 0 ? count - 1 : index - 1;
  return index;
}

/**
 * Type-ahead under `input`, in place of Obsidian's AbstractInputSuggest (plugin search.ts). The input must already be in
 * the page: it moves into a positioned wrapper so the list sits just below it.
 */
export function attachSuggest(input: HTMLInputElement, source: (query: string) => Suggestion[], choose: (tag: string) => void): void {
  const anchor = el(null, 'div', { cls: 'tag-ontology-suggest-anchor' });
  input.replaceWith(anchor);
  anchor.append(input);
  const list = el(anchor, 'ul', { cls: 'tag-ontology-suggest', attrs: { role: 'listbox' } });
  list.hidden = true;
  let items: Suggestion[] = [], index = -1;

  const close = () => { list.hidden = true; list.replaceChildren(); items = []; index = -1; };
  const pick = (tag: string) => { input.value = ''; close(); choose(tag); };
  const select = (next: number) => {
    index = next;
    Array.from(list.children).forEach((row, i) => { row.setAttribute('aria-selected', String(i === index)); });
    list.children[index]?.scrollIntoView({ block: 'nearest' });
  };

  input.addEventListener('input', () => {
    close();
    items = source(input.value);
    for (const item of items) {
      const row = el(list, 'li', { attrs: { role: 'option', 'aria-selected': 'false' } });
      el(row, 'div', { cls: 'tag-ontology-suggestion-tag', text: item.tag });
      const detail = item.alias ?? (item.notes === undefined ? undefined : tPlural('sidebar.suggestionNotes', item.notes));
      if (detail) el(row, 'div', { cls: 'tag-ontology-suggestion-alias', text: detail });
      // mousedown, not click: the input keeps focus, so blur does not close the list first.
      row.addEventListener('mousedown', event => { event.preventDefault(); pick(item.tag); });
    }
    list.hidden = items.length === 0;
  });
  input.addEventListener('keydown', event => {
    if (list.hidden) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      select(nextIndex(index, items.length, event.key));
    } else if (event.key === 'Escape') {
      close();
    } else if (isSubmitKey(event)) {
      const item = items[index];
      if (!item) { close(); return; } // nothing picked: Enter goes on to the input's own handler
      event.preventDefault();
      event.stopImmediatePropagation();
      pick(item.tag);
    }
  });
  input.addEventListener('blur', close);
}
