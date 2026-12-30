'use client';

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react';
import type { Event as NostrEvent } from 'nostr-tools';
import { FEED_MAX_NOTES, FEED_PAGE_SIZE } from '@/constants/social/feed';
import { useMyPubkey } from '@/hooks/session/useSession';
import { useKeyedValue } from '@/hooks/common/useKeyedValue';
import { filterForSource, noteMatchesSource, mergeNotes, nextCursor } from '@/services/social/feed';
import { widenedRelays } from '@/utils/social/relays';
import { discardFeedCache, readFeedCache, writeFeedCache } from '@/services/social/cache';
import type { ContentFilter } from '@/services/social/kinds';
import type { FeedSort } from '@/services/social/rank';
import { subscribeSocial } from '@/services/social/pool';
import { cacheIdFor, fetchPage, liveTailFilters, sourceKey, type FeedSource } from '@/services/social/feed-source';
import { useFeedSignals, useRankedFeed } from './useFeedRanking';
import { readingPage } from '@/services/social/feed-reading';
import { useFeedReading } from './useFeedReading';

export type { FeedSource } from '@/services/social/feed-source';

export type FeedState = {
  notes: NostrEvent[];
  repostersByTarget: Map<string, string[]>;
  loading: boolean;
  loadingMore: boolean;
  error: boolean;
  partial?: boolean;
  pageError?: boolean;
  refreshing?: boolean;
  offline?: boolean;
  canPage?: boolean;
  capped?: boolean;
  exhausted: boolean;
  pendingCount: number;
  refresh: () => void;
  loadMore: () => void;
  showPending: () => void;
};

function startVisit(key: string, notes: NostrEvent[]) {
  return { key, notes, pending: [] as NostrEvent[], refreshing: true, loadingMore: false,
    error: false, partial: false, pageError: false, exhausted: false, widened: false, cursor: undefined as number | undefined };
}
type Visit = ReturnType<typeof startVisit>;

/** Keep raw wrappers until presentation: an original can arrive after its reposts. */
function ingest(visit: Visit, events: NostrEvent[]): Visit {
  if (!events.length) return visit;
  const notes = mergeNotes(visit.notes, events);
  const ids = new Set(notes.map(n => n.id));
  return { ...visit, notes, pending: visit.pending.filter(n => !ids.has(n.id)) };
}

export function useFeed(source: FeedSource, relays: readonly string[], filter: ContentFilter = 'all',
  sort: FeedSort = 'recent', showHighlights = false, initialNotes?: NostrEvent[], reading = false,
  scroll?: RefObject<HTMLElement | null>): FeedState {
  const account = useMyPubkey();
  const relayKey = JSON.stringify(relays);
  const relayList = useKeyedValue(relays, relayKey);
  const identity = useMemo(() => sourceKey(source), [source]);
  const feed = useKeyedValue(source, identity);
  const cacheId = cacheIdFor(feed, filter, account);
  const key = `${identity}|${relayKey}|${cacheId}`;
  const empty = feed.kind === 'following' && !feed.authors.length;
  const snapshotOnly = !!account && feed.kind === 'following' && empty && !!feed.waitingForContacts;
  const allowed = useMemo(() => feed.kind === 'following' ? new Set(feed.authors) : undefined, [feed]);
  const guard = useCallback((events: readonly NostrEvent[]) => filterForSource(events, feed, allowed, filter), [feed, allowed, filter]);
  const [visit, setVisit] = useState(() => startVisit(scroll ? '' : key, mergeNotes([], guard(initialNotes ?? []))));
  const [nonce, setNonce] = useState(0);
  const [offline, setOffline] = useState(() => typeof navigator !== 'undefined' && navigator.onLine === false);
  const page = useRef<AbortController | null>(null);
  const seed = useKeyedValue(initialNotes, key);
  const seededKey = useRef<string | null>(null);
  const isReading = useRef(reading);
  useLayoutEffect(() => { isReading.current = reading; }, [reading]);

  // While contacts are unresolved, only this account's previously filtered
  // Following page can paint. It cannot seed live queries or grant follow status.
  useLayoutEffect(() => {
    if (seededKey.current === key) return;
    seededKey.current = key;
    const saved = readFeedCache(relayList, cacheId);
    const cached = snapshotOnly ? filterForSource(saved, { kind: 'global' }, undefined, filter) : guard(saved);
    if (account && feed.kind === 'following' && !feed.waitingForContacts && saved.length && !cached.length) {
      discardFeedCache(relayList, cacheId);
    }
    const previous = scroll && !empty ? readingPage(key) : undefined;
    const next = startVisit(key, mergeNotes(previous ? guard(previous.notes) : cached, guard(seed ?? [])));
    if (previous) {
      next.cursor = previous.cursor;
      next.pending = guard(previous.pending);
    }
    setVisit(next);
  }, [key, account, feed, snapshotOnly, guard, relayList, cacheId, seed, filter, scroll, empty]);

  useFeedReading(scroll, visit.key === key ? key : null, `${sort}:${showHighlights}`, visit);

  useLayoutEffect(() => () => { page.current?.abort(); page.current = null; }, [key]);

  useEffect(() => {
    if (!empty && visit.key === key && visit.notes.length) writeFeedCache(relayList, cacheId, visit.notes);
  }, [visit.notes, visit.key, key, relayList, cacheId, empty]);

  useEffect(() => {
    if (empty || offline) return;
    const controller = new AbortController();
    const { signal } = controller;
    let partial = false;
    const accept = (events: NostrEvent[], complete: boolean) => {
      if (signal.aborted) return;
      const incoming = mergeNotes([], guard(events), complete || feed.kind === 'profile' ? FEED_PAGE_SIZE * 3 : FEED_PAGE_SIZE);
      const buffer = isReading.current || (scroll?.current?.scrollTop ?? 0) > 0;
      setVisit(current => {
        if (current.key !== key) return current;
        const top = buffer ? current.notes[0]?.created_at : undefined;
        const next = ingest(current, top === undefined ? incoming : incoming.filter(n => n.created_at <= top));
        if (top !== undefined) {
          const newer = incoming.filter(n => n.created_at > top);
          if (newer.length) return { ...next, pending: mergeNotes(next.pending, newer, FEED_PAGE_SIZE), refreshing: !complete, partial };
        }
        if (!complete) return next;
        // A slow relay can return a very different time range. Page from the
        // final merged page boundary, never from a stray early or cached row.
        return { ...next, refreshing: false, partial, exhausted: !partial && !next.notes.length,
          cursor: current.cursor ?? nextCursor(incoming) ?? nextCursor(next.notes) };
      });
    };
    void fetchPage(feed, relayList, undefined, filter, { signal, account, onBatch: events => accept(events, false),
      onPartial: () => { partial = true; } })
      .then(events => accept(events, true))
      .catch(() => {
        if (!signal.aborted) setVisit(v => v.key === key ? { ...v, refreshing: false, error: true } : v);
      });
    return () => controller.abort();
  }, [key, nonce, empty, offline, guard, feed, relayList, filter, account, scroll]);

  useEffect(() => {
    if (empty || offline) return;
    let live = true;
    const since = Math.floor(Date.now() / 1000);
    const stop = subscribeSocial(liveTailFilters(feed, filter, since), event => {
      if (!live || event.created_at < since || !noteMatchesSource(event, feed, allowed, filter)) return;
      setVisit(v => {
        if (v.key !== key || v.notes.some(n => n.id === event.id) || v.pending.some(n => n.id === event.id)) return v;
        if (!v.notes.length && !v.refreshing) return { ...ingest(v, [event]), error: false, exhausted: false };
        return { ...v, pending: mergeNotes(v.pending, [event], FEED_PAGE_SIZE) };
      });
    }, { relays: relayList });
    return () => { live = false; stop(); };
  }, [key, empty, offline, feed, filter, allowed, relayList]);

  const { notes, cursor, exhausted, refreshing, widened } = visit;
  const capped = notes.length >= FEED_MAX_NOTES;
  const loadMore = useCallback(() => {
    if (empty || offline || page.current || exhausted || refreshing || capped) return;
    const until = cursor ?? nextCursor(notes);
    if (until === undefined) return;
    const controller = new AbortController();
    page.current = controller;
    const { signal } = controller;
    setVisit(v => ({ ...v, loadingMore: true, pageError: false }));
    const older = async () => {
      const known = new Set(notes.map(n => n.id));
      let partial = false;
      let targets = widened ? widenedRelays(relayList) : relayList;
      const read = async (boundary: number) => {
        const events = await fetchPage(feed, targets, boundary, filter, { signal, account, onPartial: () => { partial = true; } });
        signal.throwIfAborted();
        return guard(events).filter(n => n.created_at <= boundary);
      };
      const progress = (events: NostrEvent[]) => events.some(n => !known.has(n.id));
      let events = await read(until);
      // Keep same-second siblings. Only step past a repeated boundary after
      // giving that second a chance; an empty success can widen immediately.
      if (!partial && events.length && !progress(events) && until > 0) events = await read(until - 1);
      if (!partial && !progress(events) && !widened && feed.kind === 'profile') {
        const wider = widenedRelays(relayList);
        if (wider.length > targets.length) {
          targets = wider;
          events = await read(until);
          if (!partial && events.length && !progress(events) && until > 0) events = await read(until - 1);
        }
      }
      signal.throwIfAborted();
      setVisit(v => v.key !== key ? v : ({ ...ingest(v, events), loadingMore: false, pageError: partial,
        exhausted: !partial && !progress(events), widened: targets !== relayList, cursor: partial ? until : nextCursor(events) ?? until }));
    };
    void older().catch(() => {
      if (!signal.aborted) setVisit(v => v.key === key ? { ...v, loadingMore: false, pageError: true } : v);
    }).finally(() => { if (page.current === controller) page.current = null; });
  }, [notes, cursor, exhausted, refreshing, capped, widened, feed, relayList, filter, guard, empty, offline, key, account]);

  const showPending = useCallback(() => {
    setVisit(v => v.pending.length ? { ...ingest(v, v.pending), pending: [], exhausted: false } : v);
  }, []);
  const refresh = useCallback(() => {
    if (offline || empty) return;
    page.current?.abort();
    page.current = null;
    showPending();
    setVisit(v => ({ ...v, refreshing: true, loadingMore: false, error: false, partial: false, pageError: false, exhausted: false }));
    setNonce(n => n + 1);
  }, [showPending, offline, empty]);
  useEffect(() => {
    const disconnect = () => {
      page.current?.abort();
      page.current = null;
      setOffline(true);
    };
    // Reconcile even if an empty EOSE or a partial response beat the outage.
    // Automatic refresh still buffers new rows when the reader has scrolled.
    const reconnect = () => {
      setOffline(false);
      page.current?.abort();
      page.current = null;
      setVisit(v => ({ ...v, refreshing: true, loadingMore: false, error: false, partial: false, pageError: false, exhausted: false }));
      setNonce(n => n + 1);
    };
    window.addEventListener('offline', disconnect);
    window.addEventListener('online', reconnect);
    return () => {
      window.removeEventListener('offline', disconnect);
      window.removeEventListener('online', reconnect);
    };
  }, []);

  const { ordered, repostersByTarget, pendingCount } = useRankedFeed(notes, sort, key, showHighlights, visit.pending, reading);
  useFeedSignals(ordered, sort, offline);
  return {
    notes: ordered, repostersByTarget, offline, partial: !offline && !refreshing && visit.partial, loading: !offline && !empty && refreshing && !ordered.length,
    refreshing: !offline && !empty && refreshing, loadingMore: !offline && visit.loadingMore, error: !offline && visit.error, pageError: !offline && visit.pageError,
    exhausted: offline || empty || exhausted || capped, capped, canPage: !offline && !empty && !!notes.length && !exhausted && !capped,
    pendingCount: pendingCount ?? visit.pending.length, refresh, loadMore, showPending,
  };
}
