import {
  DEFAULT_GRAPH_THEME,
  type ContextMenuItem,
  type ContextMenuTrigger,
  type GraphHostAdapter,
  type ResolvedTheme,
  type UiIconName,
} from '@tag-ontology/ui/adapter';
import { cssColorToHex } from 'tag-ontology/view';
import type { PopupMenu, PopupMenuItem } from './context-menu.ts';
import { setButtonIcon, type IconName } from './icons.ts';

/** Create the thin VS Code Webview host adapter for `@tag-ontology/ui`. */
export function createVsCodeGraphAdapter(
  menu: PopupMenu,
  hooks: {
    openNote(path: string): void;
    onOpenCheck?(): void;
  },
): GraphHostAdapter {
  return {
    isMobile: false,
    renderIcon(target: HTMLElement, name: UiIconName): void {
      setButtonIcon(target, name as IconName);
    },
    setTooltip(target: HTMLElement, text: string): void {
      target.title = text;
      if (!target.getAttribute('aria-label')) {
        target.setAttribute('aria-label', text);
      }
    },
    showContextMenu(trigger: ContextMenuTrigger, items: readonly ContextMenuItem[]): void {
      const mapped: PopupMenuItem[] = [];
      for (const entry of items) {
        if (entry.separatorBefore) mapped.push({ separator: true });
        mapped.push({
          label: entry.label,
          ...(entry.icon !== undefined && { icon: entry.icon as IconName }),
          action: () => {
            void entry.action();
          },
        });
      }
      menu.open(trigger.clientX, trigger.clientY, mapped, trigger.anchor);
    },
    readTheme(doc: Document): ResolvedTheme {
      const win = doc.defaultView;
      if (!win || typeof win.getComputedStyle !== 'function') {
        return { colors: { ...DEFAULT_GRAPH_THEME }, font: 'sans-serif' };
      }
      const style = win.getComputedStyle(doc.body);
      const hex = (name: string, fallback: string) => {
        const raw = style.getPropertyValue(name);
        return (raw ? cssColorToHex(raw) : undefined) ?? fallback;
      };
      return {
        colors: {
          background: hex('--graph-bg', DEFAULT_GRAPH_THEME.background),
          note: hex('--graph-node', DEFAULT_GRAPH_THEME.note),
          tag: hex('--graph-node-tag', DEFAULT_GRAPH_THEME.tag),
          line: hex('--graph-line', DEFAULT_GRAPH_THEME.line),
          text: hex('--graph-text', DEFAULT_GRAPH_THEME.text),
          accent: hex('--color-accent', DEFAULT_GRAPH_THEME.accent),
        },
        font: style.fontFamily || 'sans-serif',
      };
    },
    openNote(path: string): void {
      hooks.openNote(path);
    },
    ...(hooks.onOpenCheck && {
      onOpenCheck: () => {
        hooks.onOpenCheck?.();
      },
    }),
  };
}
