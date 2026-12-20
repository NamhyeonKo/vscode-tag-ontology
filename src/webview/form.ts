import { normalizeName, type Ontology } from 'tag-ontology';
import { t, tPlural, type ViewSettings } from 'tag-ontology/view';
import { el } from './dom.ts';
import { formStatus, type Mode } from './draft.ts';
import { iconButton } from './icons.ts';
import { nameSuggestions, pickerSuggestions, tagColor, type ListKey } from './model.ts';
import { attachSuggest, isSubmitKey } from '@tag-ontology/ui/controls';

export interface FormContext {
  mode: Mode;
  model: Ontology;
  settings: ViewSettings;
  saving: boolean;
  // Why the last save did not go through.
  notice?: string;
  focusInput: boolean;
  redraw(focusInput?: boolean): void;
  save(): void;
  cancel(): void;
  askDelete(): void;
}

/** Turns a button off for pointers and for screen readers alike. */
function disable(button: HTMLButtonElement, off: boolean) {
  button.disabled = off;
  if (off) button.setAttribute('aria-disabled', 'true');
  else button.removeAttribute('aria-disabled');
}

/** A question with a few answers at the top of the panel, in place of the plugin's ChoiceModal. */
export function drawConfirm(panel: HTMLElement, title: string, lines: string[], buttons: { text: string; cls?: string; action: () => void }[]): void {
  panel.querySelector(':scope > .tag-ontology-confirm')?.remove();
  const box = el(null, 'div', { cls: 'tag-ontology-confirm', attrs: { role: 'alertdialog', 'aria-label': title } });
  panel.prepend(box);
  el(box, 'h4', { text: title });
  if (lines.length) { const list = el(box, 'ul'); for (const line of lines) el(list, 'li', { text: line }); }
  const row = el(box, 'div', { cls: 'tag-ontology-footer' });
  for (const { text, cls, action } of buttons) {
    el(row, 'button', { text, attrs: { type: 'button' }, ...cls !== undefined && { cls } })
      .addEventListener('click', () => { box.remove(); action(); });
  }
  (row.firstElementChild as HTMLButtonElement | null)?.focus();
  panel.scrollTop = 0;
}

/** The add and edit form: native.ts drawForm, chips, opener and picker. */
export function drawForm(panel: HTMLElement, ctx: FormContext): void {
  const { mode, model, settings, focusInput } = ctx, { base, draft } = mode, tag = mode.kind === 'edit' ? mode.tag : undefined;
  const form = el(panel, 'div', { cls: 'tag-ontology-form' });
  if (tag === undefined) el(form, 'h3', { text: t('sidebar.newTagTitle') });
  const nameLabel = t('sidebar.name');
  el(form, 'label', { text: nameLabel });
  const name = el(form, 'input', { attrs: { type: 'text', 'aria-label': nameLabel } });
  name.value = draft.name;
  name.addEventListener('input', () => { draft.name = normalizeName(name.value); sync(); });
  if (tag === undefined) {
    // Tags already used in notes come first, the most used at the top.
    attachSuggest(name, query => nameSuggestions(model, query), chosen => { name.value = draft.name = chosen; sync(); });
    name.addEventListener('focus', () => { if (!name.value) name.dispatchEvent(new Event('input')); });
  }
  const note = el(form, 'div');
  const notes = tag === undefined ? 0 : model.counts(tag).direct;
  let updateRow: HTMLLabelElement | undefined;
  if (tag !== undefined && notes > 0) {
    updateRow = el(form, 'label', { cls: 'tag-ontology-check-row' });
    const toggle = el(updateRow, 'input', { attrs: { type: 'checkbox' } });
    toggle.checked = !!mode.updateNotes;
    el(updateRow, 'span', { text: tPlural('sidebar.renameUpdateNotes', notes, { tag }) });
    toggle.addEventListener('change', () => { mode.updateNotes = toggle.checked; sync(); });
    updateRow.hidden = true;
  }

  // Tags use the tag style, which tells them apart from aliases.
  const chips = (items: string[], text: (item: string) => string, remove: (item: string) => void, asTag = false) => {
    const list = el(form, 'div', { cls: 'tag-ontology-tags' });
    for (const item of items) {
      const chip = el(list, asTag ? 'a' : 'span', { cls: asTag ? 'tag tag-ontology-chip' : 'tag-ontology-chip', text: text(item) });
      if (asTag && settings.customColors) chip.style.setProperty('--tag-ontology-tags', tagColor(settings, model, item));
      iconButton(chip, 'x', t('sidebar.removeItem', { item: text(item) }), () => { remove(item); ctx.redraw(); })
        .classList.add('tag-ontology-remove');
    }
    return list;
  };
  // A field's input stays out of the way until the + after its last item is pressed, and stays open while items are added one after another.
  const opener = (list: HTMLElement, key: 'aliases' | ListKey, placeholder: string) => {
    const open = mode.open === key;
    const add = iconButton(list, 'plus', placeholder, () => {
      if (open) delete mode.open;
      else mode.open = key;
      // A closed alias input leaves nothing half typed behind to count as a change.
      if (mode.open !== 'aliases') mode.alias = '';
      mode.query = '';
      ctx.redraw();
    });
    add.classList.add('tag-ontology-add');
    add.classList.toggle('is-active', open);
    return open;
  };
  // Only dictionary tags can be linked, and never one that would make a cycle.
  const picker = (kind: ListKey, label: string, placeholder: string) => {
    el(form, 'label', { text: label });
    const list = chips(mode.draft[kind], item => '#' + item, item => { mode.draft[kind] = mode.draft[kind].filter(other => other !== item); }, true);
    if (!opener(list, kind, placeholder)) return;
    const input = el(form, 'input', { attrs: { type: 'text', placeholder } });
    input.value = mode.query ?? '';
    input.addEventListener('input', () => { mode.query = input.value; });
    attachSuggest(input, query => pickerSuggestions(model, base, tag, mode.draft, kind, query),
      chosen => { mode.draft[kind] = [...mode.draft[kind], chosen]; mode.query = ''; ctx.redraw(); });
    if (focusInput) input.focus();
  };
  const describe = () => {
    const descLabel = t('sidebar.description');
    el(form, 'label', { text: descLabel });
    const description = el(form, 'textarea', { attrs: { 'aria-label': descLabel, rows: '3', ...tag === undefined && { placeholder: t('common.optional') } } });
    description.value = draft.description;
    description.addEventListener('input', () => { draft.description = description.value; sync(); });
  };
  const aliases = () => {
    el(form, 'label', { text: t('sidebar.aliases') });
    const list = chips(draft.aliases, item => item, item => { draft.aliases = draft.aliases.filter(other => other !== item); });
    const aliasPlaceholder = t('sidebar.addAlias');
    if (!opener(list, 'aliases', aliasPlaceholder)) return;
    const alias = el(form, 'input', { attrs: { type: 'text', placeholder: aliasPlaceholder } });
    alias.value = mode.alias ?? '';
    alias.addEventListener('input', () => { mode.alias = alias.value; sync(); });
    alias.addEventListener('keydown', event => {
      const value = alias.value.trim();
      if (!isSubmitKey(event) || !value) return;
      if (!draft.aliases.includes(value)) draft.aliases = [...draft.aliases, value];
      mode.alias = '';
      ctx.redraw();
    });
    if (focusInput) alias.focus();
  };
  const facet = () => {
    const facetLabel = t('sidebar.facet');
    el(form, 'label', { text: facetLabel });
    const input = el(form, 'input', { attrs: { type: 'text', 'aria-label': facetLabel, placeholder: t('sidebar.facetPlaceholder') } });
    input.value = draft.facet ?? '';
    input.addEventListener('input', () => {
      const value = input.value.trim();
      if (value) draft.facet = value;
      else if (tag !== undefined && typeof base[tag]?.facet === 'string') draft.facet = null;
      else delete draft.facet;
      sync();
    });
  };
  const lists = () => {
    picker('parents', t('sidebar.parentsLabel'), t('sidebar.addParent'));
    if (tag === undefined && !draft.parents.length) el(form, 'div', { cls: 'tag-ontology-hint', text: t('sidebar.noParentHint') });
    picker('children', t('sidebar.childrenLabel'), t('sidebar.addChild'));
    picker('related', t('sidebar.relatedLabel'), t('sidebar.addRelated'));
  };
  if (tag === undefined) { lists(); describe(); aliases(); facet(); }
  else { describe(); aliases(); facet(); lists(); }

  if (ctx.notice) el(panel, 'p', { cls: 'tag-ontology-error', text: ctx.notice });
  const status = el(panel, 'div', { cls: 'tag-ontology-count' }), footer = el(panel, 'div', { cls: 'tag-ontology-footer' });
  const button = (text: string, action: () => void, cls?: string) => {
    const made = el(footer, 'button', { text, attrs: { type: 'button' }, ...cls !== undefined && { cls } });
    made.addEventListener('click', action);
    return made;
  };
  const remove = tag === undefined ? undefined : button(t('common.delete'), () => { ctx.askDelete(); }, 'mod-warning');
  el(footer, 'div', { cls: 'tag-ontology-spacer' });
  const cancel = button(t('common.cancel'), () => { ctx.cancel(); });
  const save = button(t(tag === undefined ? 'common.add' : 'common.save'), () => { ctx.save(); }, 'mod-cta');
  function sync() {
    const state = formStatus(mode, notes, settings.kebabNames, ctx.saving);
    if (updateRow) updateRow.hidden = !(tag !== undefined && draft.name.toLowerCase() !== tag.toLowerCase() && notes > 0) || state.isError;
    note.className = state.isError ? 'tag-ontology-error' : 'tag-ontology-hint';
    note.textContent = state.message;
    status.textContent = tPlural('sidebar.unsavedChanges', state.changes);
    status.hidden = !state.changes;
    disable(save, !state.canSave);
    // Neither can run while a save is writing, so their buttons say so instead of opening a prompt that does nothing.
    disable(cancel, ctx.saving);
    if (remove) disable(remove, ctx.saving);
  }
  sync();
}
