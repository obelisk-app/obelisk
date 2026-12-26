import { useEffect, useRef, useState, type PointerEvent, type MouseEvent, type KeyboardEvent } from 'react';
import { useRelayDeckPicker } from '@/hooks/relay/rail/useRelayDeckPicker';
import { RELAY_TILE_LONG_PRESS_MS } from '@/constants/shell/mobile';
import { nostrActions, useConfiguredRelays, useCurrentRelayUrl } from '@/services/nostr-bridge';
import { normalizeRelayUrl } from '@/utils/relay-url/normalize';

/** The banner can be unmounted on another tab. Keep the shortcut's deck
 * here so cancelling it never changes screens or starts a relay switch. */
export function useServerShortcut(visit: () => void) {
  const relays = useConfiguredRelays();
  const activeRelay = useCurrentRelayUrl();
  const [adding, setAdding] = useState(false);
  const picker = useRelayDeckPicker(url => {
    if (normalizeRelayUrl(url) !== normalizeRelayUrl(activeRelay ?? '')) void nostrActions.switchRelay(url);
    visit();
  }, () => setAdding(true));
  const press = useRef<{ id: number; x: number; y: number; timer: number } | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const consumed = useRef(false);
  const cancel = () => {
    if (press.current) window.clearTimeout(press.current.timer);
    press.current = null;
  };
  useEffect(() => {
    // Chrome hit-tests the compatibility click again after touchend, even
    // with pointer capture. It can hit the newly opened deck or its backdrop.
    // React's delegated touch listeners are passive; cancel on this tab only.
    const tab = button.current;
    const finishTouch = (event: TouchEvent) => {
      if (consumed.current && event.cancelable) event.preventDefault();
    };
    tab?.addEventListener('touchend', finishTouch, { passive: false });
    window.addEventListener('blur', cancel);
    return () => {
      tab?.removeEventListener('touchend', finishTouch);
      window.removeEventListener('blur', cancel);
      cancel();
    };
  }, []);
  const open = () => {
    cancel();
    consumed.current = true;
    if (!picker.open) picker.show();
  };
  return {
    picker, relays, activeRelay, adding, closeAdd: () => setAdding(false),
    handlers: {
      ref: button,
      onPointerDown(e: PointerEvent<HTMLButtonElement>) {
        cancel();
        if (e.button !== 0 || e.isPrimary === false) return;
        consumed.current = false;
        e.currentTarget.setPointerCapture?.(e.pointerId);
        press.current = { id: e.pointerId, x: e.clientX, y: e.clientY, timer: window.setTimeout(open, RELAY_TILE_LONG_PRESS_MS) };
      },
      onPointerMove(e: PointerEvent) {
        const start = press.current;
        if (start && (e.pointerId !== start.id || Math.hypot(e.clientX - start.x, e.clientY - start.y) > 10)) {
          consumed.current = true;
          cancel();
        }
      },
      onPointerUp: cancel, onPointerCancel: cancel, onLostPointerCapture: cancel,
      onContextMenu(e: MouseEvent) { e.preventDefault(); if (!consumed.current) open(); },
      onKeyDown(e: KeyboardEvent) {
        if (e.key === 'ArrowUp') { e.preventDefault(); open(); }
        else consumed.current = false;
      },
      onClick() {
        if (!consumed.current && !picker.open) visit();
        consumed.current = false;
      },
    },
  };
}
