// G2 (behavior-and-motion.md §5): menus open on click, arrow keys move, Enter selects, Esc closes.
// Enter selects through the focused k-menu__item button's native click. No open animation (fade is unspecified, §6).
import { useEffect, useMemo, useRef, type KeyboardEvent, type RefObject } from 'react';
import { useDismiss } from '../../ui/useDismiss';

const items = (menu: HTMLElement): HTMLElement[] => Array.from(menu.querySelectorAll<HTMLElement>('[role="menuitem"]'));

export function useMenuKeys(open: boolean, close: () => void, opener: RefObject<HTMLElement | null>) {
  const menu = useRef<HTMLDivElement>(null);
  const also = useMemo(() => [opener], [opener]); // the opener toggles the menu itself
  useDismiss(menu, open, close, { also });

  useEffect(() => {
    const el = menu.current;
    if (!open || el === null) return;
    const list = items(el);
    (list.find((i) => i.classList.contains('k-menu__item--on')) ?? list[0])?.focus();
  }, [open]);

  const onKeyDown = (e: KeyboardEvent): void => {
    const el = menu.current;
    if (el === null) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      close();
      opener.current?.focus();
      return;
    }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const list = items(el);
    const at = list.indexOf(document.activeElement as HTMLElement);
    const step = e.key === 'ArrowDown' ? 1 : -1;
    list[(at + step + list.length) % list.length]?.focus();
  };

  return { menu, onKeyDown };
}
