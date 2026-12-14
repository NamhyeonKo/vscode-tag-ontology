import {
  DEFAULT_VIEW_SETTINGS,
  FOCUS_MODES,
  FORCES,
  LABEL_SIZE,
  LINK_THICKNESS,
  NODE_SIZE,
  TAG_SIZE_BASES,
  TAG_SIZE_MODES,
  TEXT_FADE,
  t,
  type FocusMode,
  type Forces,
  type StringMessageKey,
  type TagSizeBasis,
  type TagSizeMode,
  type ViewSettings,
} from 'tag-ontology/view';
import type { GraphSettingsPatch, GraphState, GraphStatePatch } from '../messages.ts';
import { el } from './dom.ts';
import { iconButton, setButtonIcon } from './icons.ts';

export interface GraphControlsCallbacks {
  onPatch(patch: GraphStatePatch): void;
  onSettingsPatch(patch: GraphSettingsPatch): void;
}

type SectionKey = 'filters' | 'display' | 'forces';
type DisplaySettingsState = Pick<ViewSettings, 'tagSizeMode' | 'tagSizeBasis' | 'noteLinkSize' | 'focusMode'>;

const FORCE_LABELS: Record<keyof Forces, StringMessageKey> = {
  center: 'controls3d.centerForce',
  repel: 'controls3d.repelForce',
  link: 'controls3d.linkForce',
  distance: 'controls3d.linkDistance',
};

const TAG_SIZE_MODE_LABELS: Record<TagSizeMode, StringMessageKey> = {
  visible: 'settings.graph.tagSizeMode.visible',
  cumulative: 'settings.graph.tagSizeMode.cumulative',
  expanded: 'settings.graph.tagSizeMode.expanded',
};

const TAG_SIZE_BASIS_LABELS: Record<TagSizeBasis, StringMessageKey> = {
  tag: 'settings.graph.tagSizeBasis.tag',
  link: 'settings.graph.tagSizeBasis.link',
  'tag+link': 'settings.graph.tagSizeBasis.tagLink',
};

const FOCUS_MODE_LABELS: Record<FocusMode, StringMessageKey> = {
  off: 'settings.focus.mode.off',
  neighbors: 'settings.focus.mode.neighbors',
  'direct+notes': 'settings.focus.mode.directNotes',
  branch: 'settings.focus.mode.branch',
  'branch+direct-notes': 'settings.focus.mode.branchDirectNotes',
  'branch+notes': 'settings.focus.mode.branchNotes',
};

const defaultFilters = () => ({ search: '', orphans: DEFAULT_VIEW_SETTINGS.filters3d.orphans });
const defaultDisplay = () => ({
  ...DEFAULT_VIEW_SETTINGS.display3d,
  perspectiveLabels: DEFAULT_VIEW_SETTINGS.perspectiveLabels,
  labelSize: DEFAULT_VIEW_SETTINGS.labelSize,
});
const defaultDisplaySettings = (): DisplaySettingsState => ({
  tagSizeMode: DEFAULT_VIEW_SETTINGS.tagSizeMode,
  tagSizeBasis: DEFAULT_VIEW_SETTINGS.tagSizeBasis,
  noteLinkSize: DEFAULT_VIEW_SETTINGS.noteLinkSize,
  focusMode: DEFAULT_VIEW_SETTINGS.focusMode,
});
const defaultForces = () => ({ ...DEFAULT_VIEW_SETTINGS.forces3d, dragTension: DEFAULT_VIEW_SETTINGS.dragTension3d });

/** Collapsible 2D/3D graph gear settings panel (Filters, Display, Forces). */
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
  private viewSettings: DisplaySettingsState = defaultDisplaySettings();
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

  syncSettings(settings: ViewSettings): void {
    this.viewSettings = {
      tagSizeMode: settings.tagSizeMode,
      tagSizeBasis: settings.tagSizeBasis,
      noteLinkSize: settings.noteLinkSize,
      focusMode: settings.focusMode,
    };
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
    const settingsPatch: GraphSettingsPatch | undefined =
      section === 'display' || section === 'all' ? defaultDisplaySettings() : undefined;
    this.state = {
      ...this.state,
      ...(patch.filters && { filters: { ...this.state.filters, ...patch.filters } }),
      ...(patch.display && { display: { ...this.state.display, ...patch.display } }),
      ...(patch.forces && { forces: { ...this.state.forces, ...patch.forces } }),
    };
    if (settingsPatch) {
      this.viewSettings = { ...this.viewSettings, ...settingsPatch };
    }
    this.sync(this.state);
    this.callbacks.onPatch(patch);
    if (settingsPatch) {
      this.callbacks.onSettingsPatch(settingsPatch);
    }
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

    const addSelect = <T extends string>(
      parent: HTMLElement,
      nameKey: StringMessageKey,
      tooltipKey: StringMessageKey,
      choices: readonly T[],
      labelFor: (choice: T) => StringMessageKey,
      get: () => T,
      set: (value: T) => void,
    ) => {
      const wrap = el(parent, 'label', {
        cls: 'tag-ontology-control-select',
        attrs: { title: t(tooltipKey) },
      });
      el(wrap, 'span', { text: t(nameKey) });
      const select = el(wrap, 'select');
      for (const choice of choices) {
        el(select, 'option', { text: t(labelFor(choice)), attrs: { value: choice } });
      }
      select.value = get();
      select.addEventListener('change', () => {
        const next = select.value as T;
        if (next !== get()) set(next);
      });
      this.syncs.push(() => {
        select.value = get();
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
    addSelect(
      display,
      'settings.graph.tagSizeMode.name',
      'settings.graph.tagSizeMode.desc',
      TAG_SIZE_MODES,
      choice => TAG_SIZE_MODE_LABELS[choice],
      () => this.viewSettings.tagSizeMode,
      value => {
        this.viewSettings = { ...this.viewSettings, tagSizeMode: value };
        this.callbacks.onSettingsPatch({ tagSizeMode: value });
      },
    );
    addSelect(
      display,
      'settings.graph.tagSizeBasis.name',
      'settings.graph.tagSizeBasis.desc',
      TAG_SIZE_BASES,
      choice => TAG_SIZE_BASIS_LABELS[choice],
      () => this.viewSettings.tagSizeBasis,
      value => {
        this.viewSettings = { ...this.viewSettings, tagSizeBasis: value };
        this.callbacks.onSettingsPatch({ tagSizeBasis: value });
      },
    );
    addToggle(
      display,
      'settings.graph.noteLinkSize.name',
      'settings.graph.noteLinkSize.desc',
      () => this.viewSettings.noteLinkSize,
      value => {
        this.viewSettings = { ...this.viewSettings, noteLinkSize: value };
        this.callbacks.onSettingsPatch({ noteLinkSize: value });
      },
    );
    addSelect(
      display,
      'settings.focus.mode.name',
      'settings.focus.mode.desc',
      FOCUS_MODES,
      choice => FOCUS_MODE_LABELS[choice],
      () => this.viewSettings.focusMode,
      value => {
        this.viewSettings = { ...this.viewSettings, focusMode: value };
        this.callbacks.onSettingsPatch({ focusMode: value });
      },
    );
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
