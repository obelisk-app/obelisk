/**
 * The feed's scroll plumbing: the paging sentinel, the "at the top" report
 * and the pull-to-refresh gesture. Each `watch*` attaches its listeners and
 * returns the function that detaches them, so a hook's effect can return it
 * as its cleanup.
 */

import {
  PREFETCH_MARGIN,
  AT_TOP_PX,
  PULL_REFRESH_COOLDOWN_MS,
  PULL_THRESHOLD_PX,
} from '@/constants/social/feed-scroll';

/**
 * Call `onReach` whenever `node` comes within `PREFETCH_MARGIN` of the
 * viewport. Nothing happens (and nothing is returned) without a node or
 * without `IntersectionObserver` (jsdom, very old browsers); the host keeps
 * a manual fallback for that.
 */
export function watchSentinel(node: Element | null, onReach: () => void): (() => void) | undefined {
  if (!node || typeof IntersectionObserver === 'undefined') return undefined;
  const observer = new IntersectionObserver((entries) => {
    if (entries.some((entry) => entry.isIntersecting)) onReach();
  }, { rootMargin: PREFETCH_MARGIN });
  observer.observe(node);
  return () => observer.disconnect();
}

/**
 * The element the feed scrolls in: the host's explicit scroller, else the
 * nearest ancestor of `from` that scrolls vertically, else the window.
 */
export function findFeedScroller(explicit: HTMLElement | null | undefined, from: HTMLElement | null): HTMLElement | Window | null {
  if (explicit) return explicit;
  let node: HTMLElement | null = from?.parentElement ?? null;
  while (node) {
    const overflowY = getComputedStyle(node).overflowY;
    if (overflowY === 'auto' || overflowY === 'scroll') return node;
    node = node.parentElement;
  }
  return typeof window === 'undefined' ? null : window;
}

/**
 * Report, now and on every scroll, whether the scroller is within
 * `AT_TOP_PX` of the top.
 *
 * Deliberately does NOT refresh. Scrolling back to the top used to fire a
 * full `refresh()`, which replaces the list and re-sorts it. Scrolling up is
 * how you re-read something, so the reliable way to lose the note you were
 * going back for was to go back for it. New notes arrive through the pending
 * pill, which says how many there are and moves nothing until asked.
 */
export function watchAtTop(scroller: HTMLElement | Window, onAtTopChange?: (atTop: boolean) => void): () => void {
  const read = () => {
    const top = scroller instanceof Window ? scroller.scrollY : scroller.scrollTop;
    onAtTopChange?.(top <= AT_TOP_PX);
  };
  read();
  scroller.addEventListener('scroll', read, { passive: true });
  return () => scroller.removeEventListener('scroll', read);
}

/**
 * Pull-to-refresh, for mouse wheels and touch alike: at the top of a feed,
 * pulling further up means "show me what's new". `lastRefresh` holds the
 * time of the last refresh across re-attachments, for the cooldown.
 */
export function watchPullToRefresh(
  scroller: HTMLElement,
  refresh: () => void,
  lastRefresh: { current: number },
): () => void {
  let pulled = 0;

  // `<= 2`, not `=== 0`: iOS rubber-banding and sub-pixel scroll offsets
  // mean a feed the reader sees as "at the top" rarely reports exactly 0,
  // and the strict check made the gesture do nothing on a phone.
  const atVeryTop = () => scroller.scrollTop <= 2;
  const maybeRefresh = () => {
    const now = Date.now();
    if (pulled < PULL_THRESHOLD_PX) return;
    if (now - lastRefresh.current < PULL_REFRESH_COOLDOWN_MS) return;
    lastRefresh.current = now;
    pulled = 0;
    refresh();
  };

  const onWheel = (event: WheelEvent) => {
    if (!atVeryTop() || event.ctrlKey || Math.abs(event.deltaX) > Math.abs(event.deltaY) || event.deltaY >= 0) {
      pulled = 0;
      return;
    }
    pulled += -event.deltaY;
    maybeRefresh();
  };

  let touchStart: { x: number; y: number } | null = null;
  const onTouchStart = (event: TouchEvent) => {
    const point = event.touches[0];
    touchStart = event.touches.length === 1 && point
      ? { x: point.clientX, y: point.clientY + Math.max(0, scroller.scrollTop) } : null;
    pulled = 0;
  };
  const cancel = () => { touchStart = null; pulled = 0; };
  const onTouchMove = (event: TouchEvent) => {
    if (touchStart === null) return;
    if (event.touches.length !== 1) return cancel();
    const { clientX, clientY } = event.touches[0];
    const dx = Math.abs(clientX - touchStart.x);
    // Discount the distance spent scrolling back to the first row. Negative
    // offsets during iOS overscroll still count as the top.
    pulled = clientY - touchStart.y;
    if (dx > PULL_THRESHOLD_PX / 2 && dx > pulled) return cancel();
    if (!atVeryTop() || pulled < Math.max(PULL_THRESHOLD_PX, dx * 1.5)) return;
    touchStart = null;
    maybeRefresh();
  };

  scroller.addEventListener('wheel', onWheel, { passive: true });
  scroller.addEventListener('touchstart', onTouchStart, { passive: true });
  scroller.addEventListener('touchmove', onTouchMove, { passive: true });
  scroller.addEventListener('touchend', cancel);
  scroller.addEventListener('touchcancel', cancel);
  return () => {
    scroller.removeEventListener('wheel', onWheel);
    scroller.removeEventListener('touchstart', onTouchStart);
    scroller.removeEventListener('touchmove', onTouchMove);
    scroller.removeEventListener('touchend', cancel);
    scroller.removeEventListener('touchcancel', cancel);
  };
}
