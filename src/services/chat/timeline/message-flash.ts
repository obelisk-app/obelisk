/**
 * Bringing one message into view and flashing a ring on it, the way a
 * mention jump, a reply jump and a shared message link all land.
 *
 * The mention navigator and the message row each had their own copy (one
 * scoped to the scroller, one to the document, with different durations);
 * both go through `scrollToId` now.
 */

import { rememberChannelScrollPosition } from '@/utils/chat/timeline/channel-scroll-position';
import { FLASH_MS } from '@/constants/chat/timeline';

const flashes = new WeakMap<Element, number>();

/** A brief `ring-1 ring-lc-green` flash on the focused row. */
export function flashElement(el: Element, ms: number = FLASH_MS, mobile = false): void {
  const classes = mobile ? ['msg-flash'] : ['ring-1', 'ring-lc-green'];
  window.clearTimeout(flashes.get(el));
  el.classList.remove('msg-flash', 'ring-1', 'ring-lc-green');
  el.classList.add(...classes);
  flashes.set(el, window.setTimeout(() => {
    el.classList.remove(...classes);
    flashes.delete(el);
  }, ms));
}

/**
 * Scroll the message with `data-msg-id="<id>"` under `scrollRoot` into the
 * middle of the view and flash it for `ms`. False when the root or the
 * message is not there.
 */
export function scrollToId(scrollRoot: HTMLElement | null, id: string, ms: number = FLASH_MS, behavior: ScrollBehavior = 'smooth', mobile = false): boolean {
  if (!scrollRoot) return false;
  const el = scrollRoot.querySelector(`[data-msg-id="${CSS.escape(id)}"]`);
  if (!el) return false;
  // scrollIntoView can also scroll overflow:hidden ancestors and the document,
  // lifting the entire shell. Measure and move only the originating timeline.
  const row = el.getBoundingClientRect();
  const offset = row.top - scrollRoot.getBoundingClientRect().top - scrollRoot.clientTop;
  const center = Math.max(0, (scrollRoot.clientHeight - row.height) / 2);
  const limit = scrollRoot.scrollHeight - scrollRoot.clientHeight;
  const top = Math.max(0, Math.min(limit, scrollRoot.scrollTop + offset - center));
  if (behavior === 'smooth' && scrollRoot.scrollTo && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
    scrollRoot.scrollTo({ top, behavior });
  } else scrollRoot.scrollTop = top;
  flashElement(el, ms, mobile);
  return true;
}

/** Save the landing before restoring observers resume, so they cannot pull it to the bottom. */
export function landOnMessage(root: HTMLElement | null, id: string, scrollKey: string | null, nearBottomPx: number): boolean {
  if (!root || !scrollKey || !scrollToId(root, id, FLASH_MS, 'instant')) return false;
  rememberChannelScrollPosition(scrollKey, root, nearBottomPx);
  return true;
}

/** A reply belongs to the timeline enclosing the quote, even during a screen transition. */
export function flashMessage(quote: Element, messageId: string, ms: number, mobile = false): boolean {
  return scrollToId(quote.closest<HTMLElement>('[data-channel-scroll]'), messageId, ms, 'smooth', mobile);
}

/** True when a key press came from somewhere the user is typing. */
export function isTypingTarget(target: EventTarget | null): boolean {
  const t = target as HTMLElement | null;
  const tag = t?.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || (t?.isContentEditable ?? false);
}
