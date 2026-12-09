import { el } from './dom.ts';
import { buildIconSvg, type IconName } from './icons.ts';

export type PopupMenuItem =
  | { label: string; icon?: IconName; action: () => void }
  | { separator: true };

/** Lightweight CSP-safe floating context menu anchored to viewport coordinates. */
export class PopupMenu {
  private menu: HTMLElement | undefined;
  private stopListeners: (() => void) | undefined;

  open(x: number, y: number, items: readonly PopupMenuItem[], returnFocus?: HTMLElement | null): void {
    this.close();
    const visibleItems = trimSeparators(items);
    if (!visibleItems.length) return;

    const menu = el(document.body, 'div', { cls: 'tag-ontology-menu', attrs: { role: 'menu', tabindex: '-1' } });
    const buttons: HTMLButtonElement[] = [];

    for (const entry of visibleItems) {
      if ('separator' in entry) {
        el(menu, 'div', { cls: 'tag-ontology-menu-sep', attrs: { role: 'separator' } });
        continue;
      }
      const btn = el(menu, 'button', {
        cls: 'tag-ontology-menu-item',
        attrs: { type: 'button', role: 'menuitem' },
      });
      if (entry.icon) {
        const iconWrap = el(btn, 'span', { cls: 'tag-ontology-menu-icon' });
        iconWrap.append(buildIconSvg(entry.icon));
      }
      el(btn, 'span', { text: entry.label });
      btn.addEventListener('click', () => {
        this.close();
        entry.action();
      });
      buttons.push(btn);
    }

    menu.style.left = `${Math.max(8, x)}px`;
    menu.style.top = `${Math.max(8, y)}px`;
    this.menu = menu;

    const width = menu.offsetWidth;
    const height = menu.offsetHeight;
    if (width > 0 && height > 0) {
      const clampedX = Math.max(8, Math.min(x, window.innerWidth - width - 8));
      const clampedY = Math.max(8, Math.min(y, window.innerHeight - height - 8));
      menu.style.left = `${clampedX}px`;
      menu.style.top = `${clampedY}px`;
    }

    const focusAt = (index: number) => {
      if (!buttons.length) return;
      const target = buttons[(index + buttons.length) % buttons.length]!;
      target.focus();
    };

    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (target && menu.contains(target)) return;
      this.close();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      const activeIndex = buttons.indexOf(document.activeElement as HTMLButtonElement);
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        this.close();
        returnFocus?.focus();
      } else if (event.key === 'ArrowDown') {
        event.preventDefault();
        focusAt(activeIndex < 0 ? 0 : activeIndex + 1);
      } else if (event.key === 'ArrowUp') {
        event.preventDefault();
        focusAt(activeIndex < 0 ? buttons.length - 1 : activeIndex - 1);
      } else if (event.key === 'Home') {
        event.preventDefault();
        focusAt(0);
      } else if (event.key === 'End') {
        event.preventDefault();
        focusAt(buttons.length - 1);
      }
    };
    const onBlur = () => {
      this.close();
    };

    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('blur', onBlur);
    this.stopListeners = () => {
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('blur', onBlur);
    };

    if (buttons[0]) buttons[0].focus();
    else menu.focus();
  }

  close(): void {
    this.stopListeners?.();
    this.stopListeners = undefined;
    this.menu?.remove();
    this.menu = undefined;
  }

  destroy(): void {
    this.close();
  }
}

function trimSeparators(items: readonly PopupMenuItem[]): PopupMenuItem[] {
  const result: PopupMenuItem[] = [];
  for (const item of items) {
    if ('separator' in item) {
      if (result.length > 0 && !('separator' in result[result.length - 1]!)) {
        result.push(item);
      }
    } else {
      result.push(item);
    }
  }
  if (result.length > 0 && 'separator' in result[result.length - 1]!) {
    result.pop();
  }
  return result;
}
