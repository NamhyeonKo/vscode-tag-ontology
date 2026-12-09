import {
  DEFAULT_VIEW_SETTINGS,
  FORCES,
  LABEL_SIZE,
  LINK_THICKNESS,
  NODE_SIZE,
  TEXT_FADE,
  t,
  type Forces,
  type StringMessageKey,
} from 'tag-ontology/view';
import type { GraphState, GraphStatePatch } from '../messages.ts';
import { el } from './dom.ts';
import { iconButton, setButtonIcon } from './icons.ts';

export interface GraphControlsCallbacks {
  onPatch(patch: GraphStatePatch): void;
}

type SectionKey = 'filters' | 'display' | 'forces';

const FORCE_LABELS: Record<keyof Forces, StringMessageKey> = {
  center: 'controls3d.centerForce',
  repel: 'controls3d.repelForce',
  link: 'controls3d.linkForce',
  distance: 'controls3d.linkDistance',
};

const defaultFilters = () => ({ search: '', orphans: DEFAULT_VIEW_SETTINGS.filters3d.orphans });
const defaultDisplay = () => ({
  ...DEFAULT_VIEW_SETTINGS.display3d,
  perspectiveLabels: DEFAULT_VIEW_SETTINGS.perspectiveLabels,
  labelSize: DEFAULT_VIEW_SETTINGS.labelSize,
});
const defaultForces = () => ({ ...DEFAULT_VIEW_SETTINGS.forces3d, dragTension: DEFAULT_VIEW_SETTINGS.dragTension3d });

/** Collapsible 2D graph gear settings panel (Filters, Display, Forces). */
export class GraphControls {
  private readonly panel: HTMLElement;
  private readonly collapsed = new Set<SectionKey>();
  private state: GraphState = {
    layout: 'force',
    expanded: [],
    showNotes: DEFAULT_VIEW_SETTINGS.showNotes,
    showRelated: DEFAULT_VIEW_SETTINGS.showRelated,
    filters: defaultFilters(),
    display: defaultDisplay(),
    forces: defaultForces(),
  };
  private searchTimer: ReturnType<typeof setTimeout> | undefined;
  private sliderTimer: ReturnType<typeof setTimeout> | undefined;
  private syncs: (() => void)[] = [];
  private isOpen = false;

  constructor(root: HTMLElement, private readonly callbacks: GraphControlsCallbacks) {
    this.panel = el(root, 'div', { cls: 'tag-ontology-graph-controls is-close' });
    this.render();
  }

  sync(state: GraphState): void {
    this.state = state;
    for (const fn of this.syncs) {
      fn();
    }
  }

  refreshLocale(): void {
    this.render();
  }

  setHidden(hidden: boolean): void {
    this.panel.hidden = hidden;
  }

  destroy(): void {
    if (this.searchTimer !== undefined) {
      clearTimeout(this.searchTimer);
      this.searchTimer = undefined;
    }
    if (this.sliderTimer !== undefined) {
      clearTimeout(this.sliderTimer);
      this.sliderTimer = undefined;
    }
  }

  private emitDebouncedSlider(patch: GraphStatePatch): void {
    if (this.sliderTimer !== undefined) clearTimeout(this.sliderTimer);
    this.sliderTimer = setTimeout(() => {
      this.sliderTimer = undefined;
      this.callbacks.onPatch(patch);
    }, 80);
  }

  private flushSlider(patch: GraphStatePatch): void {
    if (this.sliderTimer !== undefined) {
      clearTimeout(this.sliderTimer);
      this.sliderTimer = undefined;
    }
    this.callbacks.onPatch(patch);
  }

  private resetDefaults(section: SectionKey | 'all'): void {
    if (section === 'filters' || section === 'all') {
      if (this.searchTimer !== undefined) {
        clearTimeout(this.searchTimer);
        this.searchTimer = undefined;
      }
    }
    if (this.sliderTimer !== undefined && (section === 'display' || section === 'forces' || section === 'all')) {
      clearTimeout(this.sliderTimer);
      this.sliderTimer = undefined;
    }
    const patch: GraphStatePatch = {};
    if (section === 'filters' || section === 'all') patch.filters = defaultFilters();
    if (section === 'display' || section === 'all') patch.display = defaultDisplay();
    if (section === 'forces' || section === 'all') patch.forces = defaultForces();
    this.state = {
      ...this.state,
      ...(patch.filters && { filters: { ...this.state.filters, ...patch.filters } }),
      ...(patch.display && { display: { ...this.state.display, ...patch.display } }),
      ...(patch.forces && { forces: { ...this.state.forces, ...patch.forces } }),
    };
    this.sync(this.state);
    this.callbacks.onPatch(patch);
  }

  private render(): void {
    this.panel.replaceChildren();
    this.panel.classList.toggle('is-close', !this.isOpen);
    this.syncs = [];

    const top = el(this.panel, 'div', { cls: 'tag-ontology-graph-controls-top' });
    const resetAll = iconButton(top, 'rotate-ccw', t('controls3d.restoreAll'), () => {
      this.resetDefaults('all');
    });
    resetAll.classList.add('tag-ontology-graph-controls-reset');
    const closeBtn = iconButton(top, 'x', t('controls3d.close'), () => {
      this.isOpen = false;
      this.panel.classList.add('is-close');
    });
    closeBtn.classList.add('tag-ontology-graph-controls-close');
    const openBtn = iconButton(top, 'settings', t('controls3d.openSettings'), () => {
      this.isOpen = true;
      this.sync(this.state);
      this.panel.classList.remove('is-close');
    });
    openBtn.classList.add('tag-ontology-graph-controls-open');

    const sections = el(this.panel, 'div', { cls: 'tag-ontology-graph-controls-sections' });

    const section = (key: SectionKey, title: string): HTMLElement => {
      const box = el(sections, 'div', { cls: 'tag-ontology-control-section' });
      const heading = el(box, 'button', {
        cls: 'tag-ontology-control-heading',
        attrs: { type: 'button', 'aria-expanded': String(!this.collapsed.has(key)) },
      });
      const chevron = el(heading, 'span', { cls: 'tag-ontology-control-chevron' });
      setButtonIcon(chevron, 'chevron-right');
      el(heading, 'span', { text: title });
      const body = el(box, 'div', { cls: 'tag-ontology-control-body' });
      const apply = (collapsed: boolean) => {
        box.classList.toggle('is-collapsed', collapsed);
        heading.setAttribute('aria-expanded', String(!collapsed));
      };
      apply(this.collapsed.has(key));
      heading.addEventListener('click', () => {
        const next = !this.collapsed.has(key);
        if (next) this.collapsed.add(key);
        else this.collapsed.delete(key);
        apply(next);
      });
      return body;
    };

    const addToggle = (
      parent: HTMLElement,
      nameKey: StringMessageKey,
      tooltipKey: StringMessageKey,
      get: () => boolean,
      set: (value: boolean) => void,
    ): HTMLLabelElement => {
      const label = el(parent, 'label', {
        cls: 'tag-ontology-control-toggle',
        attrs: { title: t(tooltipKey) },
      });
      el(label, 'span', { text: t(nameKey) });
      const input = el(label, 'input', { attrs: { type: 'checkbox' } });
      input.checked = get();
      input.addEventListener('change', () => {
        if (input.checked !== get()) set(input.checked);
      });
      this.syncs.push(() => {
        input.checked = get();
      });
      return label;
    };

    const addSlider = (
      parent: HTMLElement,
      nameKey: StringMessageKey,
      range: { min: number; max: number; step: number },
      get: () => number,
      onInput: (value: number) => void,
      onCommit: (value: number) => void,
    ) => {
      const wrap = el(parent, 'label', { cls: 'tag-ontology-control-slider' });
      const head = el(wrap, 'div', { cls: 'tag-ontology-control-slider-head' });
      el(head, 'span', { text: t(nameKey) });
      const readout = el(head, 'span', { text: String(get()) });
      const input = el(wrap, 'input', {
        attrs: {
          type: 'range',
          min: String(range.min),
          max: String(range.max),
          step: String(range.step),
        },
      });
      input.value = String(get());
      input.addEventListener('input', () => {
        const value = Number(input.value);
        readout.textContent = String(value);
        onInput(value);
      });
      input.addEventListener('change', () => {
        const value = Number(input.value);
        readout.textContent = String(value);
        onCommit(value);
      });
      this.syncs.push(() => {
        const value = get();
        input.value = String(value);
        readout.textContent = String(value);
      });
    };

    const addReset = (parent: HTMLElement, action: () => void) => {
      const btn = el(parent, 'button', {
        cls: 'tag-ontology-control-reset-section',
        text: t('common.restoreDefaults'),
        attrs: { type: 'button' },
      });
      btn.addEventListener('click', action);
    };

    // Filters section
    const filters = section('filters', t('controls3d.filtersSection'));
    const searchInput = el(filters, 'input', {
      cls: 'tag-ontology-control-search',
      attrs: {
        type: 'search',
        placeholder: t('controls3d.searchPlaceholder'),
        'aria-label': t('controls3d.searchPlaceholder'),
      },
    });
    searchInput.value = this.state.filters.search;
    searchInput.addEventListener('input', () => {
      const next = searchInput.value.slice(0, 500);
      if (next === this.state.filters.search) return;
      this.state = { ...this.state, filters: { ...this.state.filters, search: next } };
      if (this.searchTimer !== undefined) clearTimeout(this.searchTimer);
      this.searchTimer = setTimeout(() => {
        this.searchTimer = undefined;
        this.callbacks.onPatch({ filters: { search: next } });
      }, 150);
    });
    this.syncs.push(() => {
      if (searchInput.value !== this.state.filters.search) {
        searchInput.value = this.state.filters.search;
      }
    });
    addToggle(
      filters,
      'controls3d.orphans',
      'controls3d.orphansTooltip',
      () => this.state.filters.orphans,
      value => {
        this.state = { ...this.state, filters: { ...this.state.filters, orphans: value } };
        this.callbacks.onPatch({ filters: { orphans: value } });
      },
    );
    addReset(filters, () => {
      this.resetDefaults('filters');
    });

    // Display section
    const display = section('display', t('controls3d.displaySection'));
    addToggle(
      display,
      'controls3d.arrows',
      'controls3d.arrowsTooltip',
      () => this.state.display.arrows,
      value => {
        this.state = { ...this.state, display: { ...this.state.display, arrows: value } };
        this.callbacks.onPatch({ display: { arrows: value } });
      },
    );
    const bindDisplaySlider = (
      key: 'textFadeThreshold' | 'nodeSize' | 'linkThickness' | 'labelSize',
      nameKey: StringMessageKey,
      range: { min: number; max: number; step: number },
    ) => {
      addSlider(
        display,
        nameKey,
        range,
        () => this.state.display[key],
        value => {
          this.state = { ...this.state, display: { ...this.state.display, [key]: value } };
          this.emitDebouncedSlider({ display: { [key]: value } });
        },
        value => {
          this.state = { ...this.state, display: { ...this.state.display, [key]: value } };
          this.flushSlider({ display: { [key]: value } });
        },
      );
    };
    bindDisplaySlider('textFadeThreshold', 'controls3d.textFadeThreshold', TEXT_FADE);
    bindDisplaySlider('nodeSize', 'controls3d.nodeSize', NODE_SIZE);
    bindDisplaySlider('linkThickness', 'controls3d.linkThickness', LINK_THICKNESS);
    const perspectiveRow = addToggle(
      display,
      'controls3d.perspectiveLabels',
      'controls3d.perspectiveLabelsTooltip',
      () => this.state.display.perspectiveLabels,
      value => {
        this.state = { ...this.state, display: { ...this.state.display, perspectiveLabels: value } };
        this.callbacks.onPatch({ display: { perspectiveLabels: value } });
      },
    );
    perspectiveRow.hidden = this.state.layout !== '3d';
    this.syncs.push(() => {
      perspectiveRow.hidden = this.state.layout !== '3d';
    });
    bindDisplaySlider('labelSize', 'controls3d.labelSize', LABEL_SIZE);
    addReset(display, () => {
      this.resetDefaults('display');
    });

    // Forces section
    const forces = section('forces', t('controls3d.forcesSection'));
    addToggle(
      forces,
      'controls3d.dragTension',
      'controls3d.dragTensionTooltip',
      () => this.state.forces.dragTension,
      value => {
        this.state = { ...this.state, forces: { ...this.state.forces, dragTension: value } };
        this.callbacks.onPatch({ forces: { dragTension: value } });
      },
    );
    for (const key of Object.keys(FORCES) as (keyof Forces)[]) {
      addSlider(
        forces,
        FORCE_LABELS[key],
        FORCES[key],
        () => this.state.forces[key],
        value => {
          this.state = { ...this.state, forces: { ...this.state.forces, [key]: value } };
          this.emitDebouncedSlider({ forces: { [key]: value } });
        },
        value => {
          this.state = { ...this.state, forces: { ...this.state.forces, [key]: value } };
          this.flushSlider({ forces: { [key]: value } });
        },
      );
    }
    addReset(forces, () => {
      this.resetDefaults('forces');
    });
  }
}
