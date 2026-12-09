import cytoscape, { type Core } from 'cytoscape';
import type { Suggestion } from 'tag-ontology';
import { t } from 'tag-ontology/view';
import { el } from './dom.ts';
import type { MindMapData, MindMapNode } from './mindmap-model.ts';
import { attachSuggest, isSubmitKey } from './suggest.ts';

const SVG_NS = 'http://www.w3.org/2000/svg';

interface Card {
  el: HTMLElement;
  name: HTMLButtonElement;
  toggle: HTMLButtonElement;
  tag?: string;
}

export interface MindMapCallbacks {
  select(tag: string): void;
  toggle(tag: string): void;
  choose(tag?: string): void;
  suggest(query: string): Suggestion[];
  color(tag: string): string | undefined;
  onMove?(): void;
}

/** Cytoscape pan/zoom canvas with accessible DOM branch cards and SVG Bezier links. */
export class MindMapView {
  readonly el: HTMLElement;
  private cy?: Core | undefined;
  private data?: MindMapData | undefined;
  private bright?: ReadonlySet<string> | undefined;
  private closed = false;
  private pendingFit = true;
  private centering = false;
  private cards = new Map<string, Card>();
  private readonly layer: HTMLElement;
  private readonly lines: SVGSVGElement;
  private readonly resize: ResizeObserver | undefined;
  private settle: ReturnType<typeof setTimeout> | undefined;
  private readonly start: HTMLElement;
  private readonly startHeading: HTMLElement;
  private readonly startHint: HTMLElement;
  private readonly startSearch: HTMLInputElement;
  private readonly continueChoices: HTMLElement;
  private readonly startRoots: HTMLElement;
  private readonly choices: HTMLElement;
  private errorEl?: HTMLElement | undefined;
  private readonly stopElListeners: () => void;

  constructor(parent: HTMLElement, private readonly callbacks: MindMapCallbacks) {
    this.el = el(parent, 'div', { cls: 'tag-ontology-mindmap' });
    const stage = el(this.el, 'div', { cls: 'tag-ontology-mindmap-stage' });
    this.start = el(this.el, 'div', { cls: 'tag-ontology-explorer-start tag-ontology-mindmap-start' });
    this.startHeading = el(this.start, 'h3');
    this.startHint = el(this.start, 'p', { cls: 'tag-ontology-muted' });
    this.startSearch = el(this.start, 'input', { attrs: { type: 'search' } });
    attachSuggest(
      this.startSearch,
      query => this.callbacks.suggest(query),
      tag => {
        this.pendingFit = true;
        this.callbacks.choose(tag);
      },
    );
    this.startSearch.addEventListener('keydown', event => {
      if (!isSubmitKey(event) || !this.startSearch.value.trim()) return;
      const [first] = this.callbacks.suggest(this.startSearch.value);
      if (!first) return;
      this.startSearch.value = '';
      this.pendingFit = true;
      this.callbacks.choose(first.tag);
    });
    this.continueChoices = el(this.start, 'div', { cls: 'tag-ontology-tags' });
    this.startRoots = el(this.start, 'div', { cls: 'tag-ontology-muted' });
    this.choices = el(this.start, 'div', { cls: 'tag-ontology-tags' });
    this.syncLocaleText();

    this.layer = el(this.el, 'div', { cls: 'tag-ontology-mindmap-layer' });
    this.lines = document.createElementNS(SVG_NS, 'svg');
    this.lines.classList.add('tag-ontology-mindmap-lines');
    this.lines.setAttribute('aria-hidden', 'true');
    this.layer.append(this.lines);

    if (typeof ResizeObserver !== 'undefined') {
      this.resize = new ResizeObserver(() => {
        this.cy?.resize();
        this.limitZoom();
        this.fitWhenReady();
        this.transform();
      });
      this.resize.observe(this.el);
    }

    const onInteract = () => {
      this.centering = false;
    };
    for (const type of ['mousedown', 'touchstart', 'wheel'] as const) {
      this.el.addEventListener(type, onInteract, { capture: true, ...(type === 'wheel' || type === 'touchstart' ? { passive: true } : {}) });
    }
    this.stopElListeners = () => {
      for (const type of ['mousedown', 'touchstart', 'wheel'] as const) {
        this.el.removeEventListener(type, onInteract, { capture: true });
      }
    };

    try {
      this.cy = cytoscape({
        container: stage,
        autoungrabify: true,
        minZoom: 0.000001,
        maxZoom: 2.5,
        style: [{ selector: 'node', style: { width: 208, height: 32, opacity: 0 } }],
      });
      stage.append(this.layer);
      this.cy.on('pan zoom', () => {
        this.moving();
        this.transform();
        if (!this.centering) {
          this.callbacks.onMove?.();
        }
      });
      this.cy.on('resize', () => {
        this.transform();
      });
    } catch {
      this.errorEl = el(this.el, 'p', { cls: 'tag-ontology-mindmap-error', text: t('mindmap.loadFailed') });
    }
  }

  refreshLocale(): void {
    this.syncLocaleText();
    this.renderStartChoices();
    for (const node of this.data?.nodes ?? []) {
      const card = this.cards.get(node.id);
      if (card) this.cardLabels(card, node);
    }
  }

  setVisible(visible: boolean): void {
    this.el.hidden = !visible;
  }

  requestFit(): void {
    this.pendingFit = true;
  }

  draw(data: MindMapData, bright?: ReadonlySet<string>): void {
    this.data = data;
    this.bright = bright;
    this.start.hidden = !!data.root;
    this.renderStartChoices();

    const cy = this.cy;
    if (!cy || this.closed) return;

    const ids = new Set(data.nodes.map(n => n.id));
    const anchorId = data.anchor ?? data.selectedId;
    const selected = anchorId ? cy.getElementById(anchorId) : undefined;
    const anchor = selected?.nonempty() ? selected.renderedPosition() : undefined;

    cy.batch(() => {
      for (const node of cy.nodes()) {
        if (!ids.has(node.id())) node.remove();
      }
      for (const node of data.nodes) {
        const at = { x: node.x, y: node.y };
        const existing = cy.getElementById(node.id);
        if (existing.empty()) {
          cy.add({ data: { id: node.id }, position: at });
        } else {
          existing.position(at);
        }
      }
    });

    for (const [id, card] of this.cards) {
      if (!ids.has(id)) {
        card.el.remove();
        this.cards.delete(id);
      }
    }

    for (const node of data.nodes) {
      let card = this.cards.get(node.id);
      if (!card) {
        const cardEl = el(this.layer, 'div', { cls: 'tag-ontology-mindmap-node' });
        const name = el(cardEl, 'button', { cls: 'tag-ontology-mindmap-name', attrs: { type: 'button' } });
        const toggle = el(cardEl, 'button', { cls: 'tag-ontology-mindmap-toggle', attrs: { type: 'button' } });
        card = { el: cardEl, name, toggle };
        const current = card;
        name.addEventListener('click', () => {
          if (current.tag) this.callbacks.select(current.tag);
        });
        toggle.addEventListener('click', () => {
          if (current.tag) this.callbacks.toggle(current.tag);
        });
        this.cards.set(node.id, card);
      }
      if (node.tag !== undefined) card.tag = node.tag;
      else delete card.tag;
      card.name.textContent = node.name;
      card.name.disabled = !node.tag;
      card.name.setAttribute('title', node.name);
      card.el.style.setProperty('--mindmap-x', `${node.x}px`);
      card.el.style.setProperty('--mindmap-y', `${node.y}px`);
      if (node.color) {
        card.el.style.setProperty('--mindmap-color', node.color);
      } else {
        card.el.style.removeProperty('--mindmap-color');
      }
      card.toggle.hidden = !node.expandable;
      card.toggle.textContent = node.expanded ? '‹' : '›';
      card.toggle.setAttribute('aria-expanded', String(node.expanded));
      this.cardLabels(card, node);
    }

    this.lines.replaceChildren();
    const byId = new Map(data.nodes.map(node => [node.id, node]));
    for (const edge of data.edges) {
      const a = byId.get(edge.source);
      const b = byId.get(edge.target);
      if (!a || !b) continue;
      const path = document.createElementNS(SVG_NS, 'path');
      const start = a.x + 104;
      const end = b.x - 104;
      const middle = (start + end) / 2;
      path.setAttribute(
        'd',
        edge.related
          ? `M${a.x},${a.y} L${b.x},${b.y}`
          : `M${start},${a.y} C${middle},${a.y} ${middle},${b.y} ${end},${b.y}`,
      );
      path.classList.toggle('is-related', edge.related);
      path.classList.toggle('is-faded', !!bright && (!bright.has(a.id) || !bright.has(b.id)));
      this.lines.append(path);
    }

    this.paint(data.selectedId, bright);
    cy.resize();
    this.limitZoom();
    if (this.pendingFit) {
      this.fitWhenReady();
    } else if (anchor && anchorId && ids.has(anchorId)) {
      const at = cy.getElementById(anchorId).position();
      const zoom = cy.zoom();
      const hold = anchorId === data.selectedId;
      if (hold) this.centering = true;
      try {
        cy.pan({ x: anchor.x - at.x * zoom, y: anchor.y - at.y * zoom });
      } finally {
        if (hold) this.centering = false;
      }
    }
    this.transform();
  }

  paint(selectedId?: string, bright?: ReadonlySet<string>): void {
    this.bright = bright;
    if (this.data) {
      if (selectedId !== undefined) this.data.selectedId = selectedId;
      else delete this.data.selectedId;
    }
    for (const [id, card] of this.cards) {
      card.el.classList.toggle('is-selected', id === selectedId);
      card.el.classList.toggle('is-faded', !!bright && !bright.has(id));
      card.name.setAttribute('aria-pressed', String(id === selectedId));
    }
    const edges = this.data?.edges ?? [];
    Array.from(this.lines.children).forEach((path, i) => {
      const edge = edges[i];
      path.classList.toggle('is-faded', !!bright && !!edge && (!bright.has(edge.source) || !bright.has(edge.target)));
    });
  }

  updateStartSelection(startFrom?: string): void {
    if (!this.data) return;
    if (startFrom !== undefined) this.data.startFrom = startFrom;
    else delete this.data.startFrom;
    if (!this.data.root) {
      this.renderStartChoices();
    }
  }

  fit(): void {
    this.centering = false;
    this.pendingFit = true;
    this.fitWhenReady();
    this.callbacks.onMove?.();
  }

  focusOn(id: string): void {
    const node = this.cy?.getElementById(id);
    if (!node?.nonempty()) return;
    this.centering = true;
    this.cy?.animate(
      { center: { eles: node } },
      {
        duration: 200,
        complete: () => {
          this.centering = false;
        },
      },
    );
  }

  destroy(): void {
    if (this.settle !== undefined) {
      clearTimeout(this.settle);
      this.settle = undefined;
    }
    this.closed = true;
    this.stopElListeners();
    this.resize?.disconnect();
    this.cy?.destroy();
    this.cy = undefined;
    this.cards.clear();
    this.el.remove();
  }

  private syncLocaleText(): void {
    this.startHeading.textContent = t('graph.startHeading');
    this.startHint.textContent = t('graph.startHint');
    this.startSearch.placeholder = t('sidebar.searchPlaceholder');
    this.startSearch.setAttribute('aria-label', t('mindmap.searchLabel'));
    this.startRoots.textContent = t('graph.startRoots');
    if (this.errorEl) {
      this.errorEl.textContent = t('mindmap.loadFailed');
    }
  }

  private renderStartChoices(): void {
    this.continueChoices.replaceChildren();
    this.choices.replaceChildren();
    if (!this.data) return;
    if (this.data.startFrom) {
      this.choiceChip(this.continueChoices, this.data.startFrom, t('graph.continueFrom', { tag: this.data.startFrom }));
    }
    for (const tag of this.data.roots) {
      this.choiceChip(this.choices, tag, `#${tag}`);
    }
  }

  private choiceChip(parent: HTMLElement, tag: string, label: string): void {
    const chip = el(parent, 'a', { cls: 'tag', text: label, attrs: { href: '#' } });
    const color = this.callbacks.color(tag);
    if (color) {
      chip.style.setProperty('--tag-ontology-tags', color);
    }
    chip.addEventListener('click', event => {
      event.preventDefault();
      this.pendingFit = true;
      this.callbacks.choose(tag);
    });
  }

  private cardLabels(card: Card, node: MindMapNode): void {
    card.name.setAttribute('aria-label', node.tag ? t('mindmap.showDetails', { tag: node.tag }) : node.name);
    card.toggle.setAttribute(
      'aria-label',
      t(node.expanded ? 'mindmap.collapseTag' : 'mindmap.expandTag', { label: node.tag ?? node.name }),
    );
  }

  private ready(): boolean {
    return !!this.cy?.width() && !!this.cy.height() && !!this.data?.nodes.length;
  }

  private fitArea() {
    const cy = this.cy!;
    const pad = 64;
    const box = cy.elements().boundingBox();
    const width = Math.max(1, cy.width());
    const height = Math.max(1, cy.height());
    const zoom = Math.min(
      Math.max(1, width - 2 * pad) / Math.max(1, box.w),
      Math.max(1, height - 2 * pad) / Math.max(1, box.h),
    );
    return { width, height, box, zoom };
  }

  private limitZoom(): void {
    if (!this.ready()) return;
    this.cy!.minZoom(Math.min(this.cy!.zoom(), Math.min(1, this.fitArea().zoom) / 2));
  }

  private fitWhenReady(): void {
    if (!this.pendingFit || !this.ready()) return;
    const cy = this.cy!;
    const { width, height, box, zoom: fits } = this.fitArea();
    let zoom = Math.min(cy.maxZoom(), fits);
    if (this.data!.nodes.length === 1) zoom = Math.min(zoom, 1);
    cy.minZoom(Math.min(cy.minZoom(), zoom));
    cy.viewport({
      zoom,
      pan: { x: width / 2 - (box.x1 + box.w / 2) * zoom, y: height / 2 - (box.y1 + box.h / 2) * zoom },
    });
    this.pendingFit = false;
    this.limitZoom();
  }

  private moving(): void {
    this.layer.classList.add('is-moving');
    if (this.settle !== undefined) clearTimeout(this.settle);
    this.settle = setTimeout(() => {
      this.settle = undefined;
      this.layer.classList.remove('is-moving');
    }, 150);
  }

  private transform(): void {
    if (!this.cy) return;
    const pan = this.cy.pan();
    this.layer.style.transform = `translate(${pan.x}px, ${pan.y}px) scale(${this.cy.zoom()})`;
  }
}
