// Icon paths from Lucide (ISC License), the set Obsidian's setIcon uses.
/*!
 * Lucide icons, https://lucide.dev. ISC License.
 *
 * Copyright (c) for portions of Lucide are held by Cole Bemis 2013-2022 as part of Feather (MIT).
 * All other copyright (c) for Lucide are held by Lucide Contributors 2022.
 *
 * Permission to use, copy, modify, and/or distribute this software for any purpose with or without fee is hereby
 * granted, provided that the above copyright notice and this permission notice appear in all copies.
 *
 * THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES WITH REGARD TO THIS SOFTWARE INCLUDING ALL
 * IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR ANY SPECIAL, DIRECT,
 * INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN
 * AN ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF OR IN CONNECTION WITH THE USE OR
 * PERFORMANCE OF THIS SOFTWARE.
 */
import { el } from './dom.ts';

export type IconName =
  | 'arrow-left'
  | 'arrow-right'
  | 'home'
  | 'plus'
  | 'pencil'
  | 'x'
  | 'list-checks'
  | 'share-2'
  | 'network'
  | 'list-tree'
  | 'file-text'
  | 'link'
  | 'book-open-check'
  | 'chevrons-down-up'
  | 'chevrons-up-down'
  | 'scan'
  | 'locate-fixed'
  | 'palette'
  | 'bookmark-plus'
  | 'settings'
  | 'rotate-ccw'
  | 'chevron-right'
  | 'chevron-down'
  | 'circle-small'
  | 'circle-dot'
  | 'brain-circuit'
  | 'external-link'
  | 'waypoints'
  | 'git-branch'
  | 'arrow-up-circle'
  | 'arrow-down-to-line'
  | 'box';

const PATHS: Record<IconName, string[]> = {
  'arrow-left': ['m12 19-7-7 7-7', 'M19 12H5'],
  'arrow-right': ['M5 12h14', 'm12 5 7 7-7 7'],
  home: [
    'M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8',
    'M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
  ],
  plus: ['M5 12h14', 'M12 5v14'],
  pencil: [
    'M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z',
    'm15 5 4 4',
  ],
  x: ['M18 6 6 18', 'm6 6 12 12'],
  'list-checks': ['m3 17 2 2 4-4', 'm3 7 2 2 4-4', 'M13 6h8', 'M13 12h8', 'M13 18h8'],
  'share-2': [
    'M21 5a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
    'M9 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
    'M21 19a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
    'M8.59 13.51l6.83 3.98',
    'M15.41 6.51l-6.82 3.98',
  ],
  network: [
    'M10 2h4a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1h-4a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1z',
    'M3 16h4a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1v-4a1 1 0 0 1 1-1z',
    'M17 16h4a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1h-4a1 1 0 0 1-1-1v-4a1 1 0 0 1 1-1z',
    'M5 16v-3a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v3',
    'M12 12V8',
  ],
  'list-tree': [
    'M21 12h-8',
    'M21 6H8',
    'M21 18h-8',
    'M3 6v4c0 1.1.9 2 2 2h3',
    'M3 10v6c0 1.1.9 2 2 2h3',
  ],
  'file-text': [
    'M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z',
    'M14 2v4a2 2 0 0 0 2 2h4',
    'M10 9H8',
    'M16 13H8',
    'M16 17H8',
  ],
  link: [
    'M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71',
    'M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71',
  ],
  'book-open-check': [
    'M12 21V7',
    'm16 12 2 2 4-4',
    'M22 6V4a1 1 0 0 0-1-1h-5a4 4 0 0 0-4 4 4 4 0 0 0-4-4H3a1 1 0 0 0-1 1v13a1 1 0 0 0 1 1h6a3 3 0 0 1 3 3 3 3 0 0 1 3-3h6a1 1 0 0 0 1-1v-1.3',
  ],
  'chevrons-down-up': ['m7 20 5-5 5 5', 'm7 4 5 5 5-5'],
  'chevrons-up-down': ['m7 15 5 5 5-5', 'm7 9 5-5 5 5'],
  scan: [
    'M3 7V5a2 2 0 0 1 2-2h2',
    'M17 3h2a2 2 0 0 1 2 2v2',
    'M21 17v2a2 2 0 0 1-2 2h-2',
    'M7 21H5a2 2 0 0 1-2-2v-2',
  ],
  'locate-fixed': [
    'M2 12h3',
    'M19 12h3',
    'M12 2v3',
    'M12 19v3',
    'M19 12a7 7 0 1 1-14 0 7 7 0 0 1 14 0',
    'M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
  ],
  palette: [
    'M12 22a1 1 0 0 1 0-20 10 9 0 0 1 10 9 5 5 0 0 1-5 5h-2.25a1.75 1.75 0 0 0-1.4 2.8l.3.4a1.75 1.75 0 0 1-1.4 2.8z',
    'M14.5 6.5a.5.5 0 1 1-1 0 .5.5 0 0 1 1 0',
    'M18.5 10.5a.5.5 0 1 1-1 0 .5.5 0 0 1 1 0',
    'M7.5 12.5a.5.5 0 1 1-1 0 .5.5 0 0 1 1 0',
    'M9.5 7.5a.5.5 0 1 1-1 0 .5.5 0 0 1 1 0',
  ],
  'bookmark-plus': ['m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z', 'M12 7v6', 'M9 10h6'],
  settings: [
    'M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z',
    'M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
  ],
  'rotate-ccw': ['M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8', 'M3 3v5h5'],
  'chevron-right': ['m9 18 6-6-6-6'],
  'chevron-down': ['m6 9 6 6 6-6'],
  'circle-small': ['M18 12a6 6 0 1 1-12 0 6 6 0 0 1 12 0'],
  'circle-dot': ['M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0', 'M13 12a1 1 0 1 1-2 0 1 1 0 0 1 2 0'],
  'brain-circuit': [
    'M12 13h4',
    'M12 18h6a2 2 0 0 1 2 2v1',
    'M12 8h8',
    'M12 9a4.17 4.17 0 0 1-3 4',
    'M16 8V5a2 2 0 0 1 2-2',
    'M6 18a4 4 0 0 1-2-7.465',
    'M6.004 5.125a4 4 0 0 0-2.526 5.77',
    'M6.294 6.294A3 3 0 1 1 12 5v13a4 4 0 1 1-7.967-.518',
    'M16.5 13a.5.5 0 1 1-1 0 .5.5 0 0 1 1 0',
    'M18.5 3a.5.5 0 1 1-1 0 .5.5 0 0 1 1 0',
    'M20.5 21a.5.5 0 1 1-1 0 .5.5 0 0 1 1 0',
    'M20.5 8a.5.5 0 1 1-1 0 .5.5 0 0 1 1 0',
  ],
  'external-link': [
    'M15 3h6v6',
    'M10 14 21 3',
    'M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6',
  ],
  waypoints: [
    'm10.586 5.414-5.172 5.172',
    'm18.586 13.414-5.172 5.172',
    'M6 12h12',
    'M14 20a2 2 0 1 1-4 0 2 2 0 0 1 4 0',
    'M14 4a2 2 0 1 1-4 0 2 2 0 0 1 4 0',
    'M22 12a2 2 0 1 1-4 0 2 2 0 0 1 4 0',
    'M6 12a2 2 0 1 1-4 0 2 2 0 0 1 4 0',
  ],
  'git-branch': [
    'M6 3v12',
    'M21 6a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
    'M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
    'M18 9a9 9 0 0 1-9 9',
  ],
  'arrow-up-circle': [
    'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0',
    'm16 12-4-4-4 4',
    'M12 16V8',
  ],
  'arrow-down-to-line': [
    'M12 17V3',
    'M19 21H5',
    'm6 11 6 6 6-6',
  ],
  box: [
    'M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z',
    'm3.3 7 8.7 5 8.7-5',
    'M12 22V12',
  ],
};

const SVG_NS = 'http://www.w3.org/2000/svg';

/** Build an SVG icon element from Lucide path data. */
export function buildIconSvg(name: IconName): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  for (const [attr, value] of Object.entries({
    width: '16',
    height: '16',
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': '2',
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    'aria-hidden': 'true',
  })) {
    svg.setAttribute(attr, value);
  }
  for (const d of PATHS[name]) {
    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', d);
    svg.append(path);
  }
  return svg;
}

/** Swap the SVG icon inside an existing button or icon container cleanly. */
export function setButtonIcon(container: Element, name: IconName): void {
  container.replaceChildren(buildIconSvg(name));
}

/** A `button.clickable-icon` that draws the Lucide icon `name`, named for assistive tech and the tooltip by `label`. */
export function iconButton(parent: Element, name: IconName, label: string, action: () => void): HTMLButtonElement {
  const button = el(parent, 'button', {
    cls: 'clickable-icon',
    attrs: { type: 'button', 'aria-label': label, title: label },
  });
  button.append(buildIconSvg(name));
  button.addEventListener('click', action);
  return button;
}
