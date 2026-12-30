import type { Event as NostrEvent } from 'nostr-tools';
import type { FeedKind } from './feed';
import type { ContentFilter } from './kinds';
import type { FeedSort } from './rank';
import { registerRuntimeCache } from '@/services/local-data/runtime-caches';

export type FeedSelection = { tab: FeedKind; filter: ContentFilter; sort: FeedSort; highlights: boolean };
export type ReadingPage = { notes: NostrEvent[]; pending: NostrEvent[]; cursor?: number };
type Place = { id: string; inset: number };
type SavedFeed = { page: ReadingPage; places: Map<string, Place> };

// The disk snapshot is deliberately short. Hold references to the already loaded
// events on deep visits, with their inclusive page boundary, only in this tab.
const windows = new Map<string, SavedFeed>();
const MAX_WINDOWS = 4;
let last: { scope: string; selection: FeedSelection } | undefined;
let generation = 0;

export function lastFeedSelection(scope: string) {
  return last?.scope === scope ? last.selection : undefined;
}

export function selectFeed(scope: string, selection: FeedSelection) {
  last = { scope, selection };
}

export function readingPage(key: string) {
  const entry = windows.get(key);
  if (!entry) return;
  windows.delete(key);
  windows.set(key, entry);
  return entry.page;
}

function visibleRow(scroller: HTMLElement): Place | undefined {
  const list = scroller.querySelector('[data-feed-rows]');
  if (!list || scroller.scrollTop <= 0) return;
  const edge = scroller.getBoundingClientRect().top;
  // Grid cells can span two rows. Their tops are ordered; their bottoms are not.
  const rows = list.children;
  let lo = 0, hi = rows.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (rows[mid].getBoundingClientRect().top <= edge) lo = mid + 1;
    else hi = mid;
  }
  const row = rows[Math.max(0, lo - 1)] as HTMLElement | undefined;
  if (!row?.dataset.feedRow) return;
  const rect = row.getBoundingClientRect();
  return { id: row.dataset.feedRow, inset: edge - rect.top };
}

/** A mounted feed owns one scroll listener. Revalidation and paging replace
 * the underlying page without remounting the listener or resetting scrollTop. */
export function trackFeedReading(scroller: HTMLElement, key: string, view: string, page: () => ReadingPage) {
  const token = generation;
  let anchor = windows.get(key)?.places.get(view);
  let current: HTMLElement | undefined;
  let y = 0;
  let stopped = false;
  const restore = () => {
    if (stopped || !anchor || generation !== token || scroller.scrollTop !== y) return;
    if (!current || current.dataset.feedRow !== anchor.id || !scroller.contains(current)) {
      const rows = scroller.querySelector('[data-feed-rows]')?.children;
      if (!rows) return;
      current = Array.from(rows).find(node => (node as HTMLElement).dataset.feedRow === anchor?.id) as HTMLElement | undefined;
    }
    if (!current) return;
    const rect = current.getBoundingClientRect();
    if (!rect.height) return;
    const delta = rect.top - scroller.getBoundingClientRect().top + Math.min(anchor.inset, rect.height - 1);
    if (Math.abs(delta) > 0.5) scroller.scrollTop += delta;
    y = scroller.scrollTop;
  };
  const capture = () => {
    if (stopped || generation !== token || y === scroller.scrollTop || !scroller.clientHeight) return;
    y = scroller.scrollTop;
    anchor = visibleRow(scroller);
    const places = windows.get(key)?.places ?? new Map<string, Place>();
    if (anchor) places.set(view, anchor);
    else places.delete(view);
    windows.delete(key);
    if (places.size) windows.set(key, { places, page: page() });
    if (windows.size > MAX_WINDOWS) windows.delete(windows.keys().next().value!);
  };
  scroller.scrollTop = 0;
  restore();
  scroller.addEventListener('scroll', capture, { passive: true });
  const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(restore);
  if (scroller.firstElementChild) observer?.observe(scroller.firstElementChild);
  return {
    update() {
      if (stopped || token !== generation) return;
      const entry = windows.get(key);
      if (entry) entry.page = page();
      restore();
    },
    stop() {
      stopped = true;
      scroller.removeEventListener('scroll', capture);
      observer?.disconnect();
    },
  };
}

registerRuntimeCache({
  id: 'social-feed-reading', category: 'channels', scope: 'account', sensitive: true,
  inspect: () => ({ entries: windows.size }),
  invalidate: () => { generation++; windows.clear(); last = undefined; },
});
