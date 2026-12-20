import { useEffect, type RefObject } from 'react';

/** Keyboard navigation and focus return for a menu portalled away from its trigger. */
export function useMenuFocus(open: boolean, panelRef: RefObject<HTMLElement | null>, triggerRef: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const panel = panelRef.current;
    const trigger = triggerRef.current;
    if (!open || !panel) return;
    const controls = () => Array.from(panel.querySelectorAll<HTMLElement>('button:not(:disabled), [role="menuitem"]:not(:disabled):not([aria-disabled="true"])'));
    const first = controls()[0];
    first?.focus();
    // A newly mounted popover can still be hidden until its position is measured.
    const frame = first && document.activeElement !== first ? requestAnimationFrame(() => first.focus()) : null;
    const onKey = (event: KeyboardEvent) => {
      const items = controls();
      const index = items.indexOf(document.activeElement as HTMLElement);
      let next: number;
      if (event.key === 'ArrowDown') next = (index + 1) % items.length;
      else if (event.key === 'ArrowUp') next = (index - 1 + items.length) % items.length;
      else if (event.key === 'Home') next = 0;
      else if (event.key === 'End') next = items.length - 1;
      else return;
      event.preventDefault();
      items[next]?.focus();
    };
    panel.addEventListener('keydown', onKey);
    return () => {
      if (frame !== null) cancelAnimationFrame(frame);
      panel.removeEventListener('keydown', onKey);
      if (document.activeElement === document.body || panel.contains(document.activeElement)) trigger?.focus();
    };
  }, [open, panelRef, triggerRef]);
}
