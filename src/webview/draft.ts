import { changedFields, deletionPreview, isKebabName, nameError, type Change, type Draft, type RawDictionary } from 'tag-ontology';
import { t, tPlural, translateTagNameError } from 'tag-ontology/view';
import type { SaveResult } from '../messages.ts';
import type { ListKey } from './model.ts';

/** The open form: a tag being edited or a new one, over the dictionary as it was when the form opened. */
export type Mode = ({ kind: 'edit'; tag: string } | { kind: 'new' }) & { base: RawDictionary; draft: Draft; alias?: string; query?: string; open?: 'aliases' | ListKey; updateNotes?: boolean };

/** The draft with the alias still being typed, so typing one and pressing Save keeps it. */
export function typed(mode: Mode): Draft {
  const alias = mode.alias?.trim();
  return alias && !mode.draft.aliases.includes(alias) ? { ...mode.draft, aliases: [...mode.draft.aliases, alias] } : mode.draft;
}

/** Obsidian's tag rules, plus kebab-case names while that setting is on. */
export function nameProblem(name: string, base: RawDictionary, kebab: boolean, current?: string): string | undefined {
  const baseError = nameError(name, base, current);
  if (baseError) return translateTagNameError(baseError);
  return kebab && !isKebabName(name) ? t('sidebar.errKebabCase') : undefined;
}

export interface FormStatus { message: string; isError: boolean; changes: number; canSave: boolean }

/** The form's hint or error line, its unsaved count and whether Save can run. `notes`: notes that use the edited tag. */
export function formStatus(mode: Mode, notes: number, kebab: boolean, saving: boolean): FormStatus {
  const { base, draft } = mode, tag = mode.kind === 'edit' ? mode.tag : undefined;
  // A new tag's empty name is not an error yet, only not ready.
  // An unchanged name is never an error, so a key written before these rules can still be edited.
  const error = tag === undefined ? draft.name ? nameProblem(draft.name, base, kebab) : undefined
    : draft.name === tag ? undefined : nameProblem(draft.name, base, kebab, tag);
  const changes = tag === undefined ? 0 : changedFields(base, tag, typed(mode));
  // Notes match dictionary tags ignoring case, so a case-only rename keeps them.
  const hint = tag === undefined ? t('sidebar.pickOrTypeHint')
    : draft.name.toLowerCase() !== tag.toLowerCase() && notes && !mode.updateNotes ? tPlural('sidebar.renameKeepWarning', notes, { tag }) : '';
  return { message: error ?? hint, isError: !!error, changes, canSave: (tag === undefined ? !!draft.name : !!changes) && !error && !saving };
}

export function toChange(mode: Mode): Change {
  return mode.kind === 'edit' ? { kind: 'edit', tag: mode.tag, draft: typed(mode) } : { kind: 'add', draft: typed(mode) };
}

/** What deleting `tag` does to its children, related tags and notes. */
export function deleteLines(base: RawDictionary, tag: string, notes: number): string[] {
  const { parents, children, roots, related } = deletionPreview(base, tag);
  const tags = (list: string[]) => list.map(item => '#' + item).join(', ');
  return [
    ...children.length && parents.length ? [tPlural('sidebar.deleteChildrenMove', children.length, { parents: tags(parents) })] : [],
    ...roots.length && !parents.length ? [tPlural('sidebar.deleteChildrenRoots', roots.length)] : [],
    ...related.length ? [t('sidebar.deleteRemovedRelated', { tags: tags(related) })] : [],
    ...notes ? [tPlural('sidebar.deleteNotesKeep', notes, { tag })] : [],
  ];
}

/** A save that did not go through leaves the form open with the draft for another try. */
export function savedOutcome(result: SaveResult, dictionaryFile: string): { close: boolean; notice?: string } {
  if (result.ok) return { close: true };
  switch (result.reason) {
    case 'conflict': return { close: false, notice: t('notice.conflict') };
    case 'invalid': return { close: false, notice: t('notice.saveFailed', { error: result.message }) };
    case 'missing': return { close: false, notice: t('notice.dictionaryNotFound', { path: dictionaryFile }) };
  }
}
