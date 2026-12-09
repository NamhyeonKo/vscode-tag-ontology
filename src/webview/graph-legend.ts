import { getLocale, paletteGroups, paletteSelection, t, type ViewSettings } from 'tag-ontology/view';
import { el } from './dom.ts';
import { iconButton } from './icons.ts';

export interface LegendCallbacks {
  choosePalette(key: string): void;
  setColor(depth: number, color: string): void;
  savePalette(): void;
}

const MIN_VISIBLE_LEVELS = 8;

/** Depth color legend overlay: palette selector menu, color pickers per level, and Save-as trigger. */
export class GraphLegend {
  private renderedKey = '';
  private ro: ResizeObserver | undefined;
  private menu: HTMLElement | undefined;
  private menuButton: HTMLButtonElement | undefined;
  private stopMenu: (() => void) | undefined;

  constructor(private readonly elRoot: HTMLElement, private readonly callbacks: LegendCallbacks) {}

  render(settings: ViewSettings): void {
    const key = JSON.stringify([
      settings.customColors,
      settings.hierarchyColors,
      settings.hierarchyPalette,
      settings.hierarchyPalettePreset,
      settings.customHierarchyPalette,
      settings.workingPaletteSource,
      settings.savedHierarchyPalettes,
      getLocale(),
    ]);
    if (this.renderedKey === key) {
      this.syncOverlay();
      return;
    }
    this.closeMenu();
    this.renderedKey = key;
    this.elRoot.replaceChildren();
    this.elRoot.hidden = !settings.customColors || !settings.hierarchyColors;
    if (this.elRoot.hidden) {
      this.syncOverlay();
      return;
    }

    const legendLabel = t('legend.ariaLabel');
    this.elRoot.setAttribute('role', 'region');
    this.elRoot.setAttribute('aria-label', legendLabel);
    this.elRoot.setAttribute('aria-description', t('legend.ariaDescription', { last: settings.hierarchyPalette.length - 1 }));

    const groups = paletteGroups(settings);
    const selected = paletteSelection(settings);
    const name = groups.flatMap(group => group.options).find(opt => opt.value === selected)?.label ?? t('palettes.defaultName');
    const paletteTip = selected === 'custom'
      ? t('legend.paletteTooltipUnsaved', { name })
      : t('legend.paletteTooltip', { name });

    const paletteBtn = iconButton(this.elRoot, 'palette', paletteTip, () => {
      if (this.menu) {
        this.closeMenu();
      } else {
        this.openMenu(paletteBtn, groups, selected);
      }
    });
    paletteBtn.classList.add('tag-ontology-legend-action', 'tag-ontology-legend-palette');
    paletteBtn.setAttribute('aria-haspopup', 'menu');
    paletteBtn.setAttribute('aria-expanded', 'false');
    this.menuButton = paletteBtn;

    const list = el(this.elRoot, 'ul', { cls: 'tag-ontology-legend-levels' });
    settings.hierarchyPalette.forEach((color, depth) => {
      const last = depth === settings.hierarchyPalette.length - 1;
      const label = depth === 0 ? t('legend.rootLevel') : t('legend.depthLevel', { depth });
      const title = depth === 0 ? t('legend.changeRootColor') : t('legend.changeDepthColor', { depth });
      const row = el(list, 'li');
      const swatch = el(row, 'label', { cls: 'tag-ontology-legend-swatch' });
      swatch.style.setProperty('--legend-color', color);
      const picker = el(swatch, 'input', {
        cls: 'tag-ontology-legend-picker',
        attrs: { type: 'color', title, 'aria-label': title },
      });
      picker.value = color;
      picker.addEventListener('change', () => {
        this.callbacks.setColor(depth, picker.value);
      });
      const badge = el(row, 'span', { text: `${depth}${last ? '+' : ''}` });
      badge.setAttribute('aria-hidden', 'true');
      el(row, 'span', { cls: 'tag-ontology-sr', text: last ? t('legend.andDeeper', { label }) : label });
    });

    if (selected === 'custom') {
      const saveBtn = iconButton(this.elRoot, 'bookmark-plus', t('legend.saveAs'), () => {
        this.callbacks.savePalette();
      });
      saveBtn.classList.add('tag-ontology-legend-action', 'tag-ontology-legend-save');
    }
    this.syncOverlay();
  }

  destroy(): void {
    this.closeMenu();
    this.ro?.disconnect();
    this.ro = undefined;
  }

  private openMenu(
    anchor: HTMLButtonElement,
    groups: ReturnType<typeof paletteGroups>,
    selected: string,
  ): void {
    this.closeMenu();
    const menu = el(document.body, 'div', { cls: 'tag-ontology-menu', attrs: { role: 'menu' } });
    const rect = anchor.getBoundingClientRect();
    menu.style.setProperty('left', `${Math.max(8, rect.left)}px`);
    menu.style.setProperty('bottom', `${Math.max(8, window.innerHeight - rect.top + 6)}px`);

    for (const group of groups) {
      if (!group.options.length) continue;
      el(menu, 'div', { cls: 'tag-ontology-menu-group', text: group.label });
      for (const option of group.options) {
        const item = el(menu, 'button', {
          cls: 'tag-ontology-menu-item',
          attrs: { type: 'button', role: 'menuitemradio', 'aria-checked': String(option.value === selected) },
        });
        el(item, 'span', { cls: 'tag-ontology-menu-check', text: option.value === selected ? '✓' : '' });
        el(item, 'span', { text: option.label });
        item.addEventListener('click', () => {
          this.closeMenu();
          this.callbacks.choosePalette(option.value);
        });
      }
    }
    el(menu, 'div', { cls: 'tag-ontology-menu-sep' });
    const saveItem = el(menu, 'button', {
      cls: 'tag-ontology-menu-item',
      attrs: { type: 'button', role: 'menuitem' },
    });
    el(saveItem, 'span', { cls: 'tag-ontology-menu-check', text: '' });
    el(saveItem, 'span', { text: t('legend.saveCopy') });
    saveItem.addEventListener('click', () => {
      this.closeMenu();
      this.callbacks.savePalette();
    });

    anchor.setAttribute('aria-expanded', 'true');
    this.menu = menu;

    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (target && (menu.contains(target) || anchor.contains(target))) return;
      this.closeMenu();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        this.closeMenu();
        anchor.focus();
      }
    };
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('keydown', onKeyDown, true);
    this.stopMenu = () => {
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }

  private closeMenu(): void {
    this.stopMenu?.();
    this.stopMenu = undefined;
    this.menu?.remove();
    this.menu = undefined;
    this.menuButton?.setAttribute('aria-expanded', 'false');
  }

  private syncOverlay(): void {
    const overlay = this.elRoot.parentElement;
    if (!overlay) return;
    this.fitOverlay(overlay);
    if (!this.ro && typeof ResizeObserver !== 'undefined') {
      this.ro = new ResizeObserver(() => {
        if (overlay.isConnected) {
          this.fitOverlay(overlay);
        }
      });
      this.ro.observe(overlay);
      for (const child of Array.from(overlay.querySelectorAll('.tag-ontology-tools, .tag-ontology-layouts, .tag-ontology-status'))) {
        this.ro.observe(child);
      }
    }
  }

  private fitOverlay(overlay: HTMLElement): void {
    if (typeof getComputedStyle !== 'function' || !overlay.clientHeight) return;
    const tools = overlay.querySelector<HTMLElement>('.tag-ontology-tools');
    if (!tools) return;
    const gap = parseFloat(getComputedStyle(overlay).rowGap) || 0;
    const toolGap = parseFloat(getComputedStyle(tools).rowGap) || 0;
    const items = Array.from(tools.querySelectorAll<HTMLElement>('.tag-ontology-icon, .tag-ontology-separator')).filter(item => !item.hidden);
    const toolsNeed =
      items.reduce((sum, item) => sum + Math.min(item.offsetWidth, item.offsetHeight), 0) +
      Math.max(0, items.length - 1) * toolGap;
    if (!toolsNeed) return;
    const actions = overlay.querySelector<HTMLElement>('.tag-ontology-actions');
    const status = overlay.querySelector<HTMLElement>('.tag-ontology-status');
    let legendNeed = 0;
    if (!this.elRoot.hidden) {
      const list = this.elRoot.querySelector<HTMLElement>('.tag-ontology-legend-levels');
      const rows = list?.children.length ?? 0;
      const chrome = this.elRoot.scrollHeight - (list?.clientHeight ?? 0) + (this.elRoot.offsetHeight - this.elRoot.clientHeight);
      legendNeed = chrome + (list && rows ? (list.scrollHeight * Math.min(rows, MIN_VISIBLE_LEVELS)) / rows : 0);
    }
    const bottomNeed = Math.max(actions?.offsetHeight ?? 0, legendNeed);
    overlay.classList.toggle('is-compact', overlay.clientHeight < toolsNeed + bottomNeed + (status?.offsetHeight ?? 0) + gap * 2);
  }
}
