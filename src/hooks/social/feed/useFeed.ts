'use client';

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { Event as NostrEvent } from 'nostr-tools';
import { FEED_MAX_NOTES, FEED_PAGE_SIZE } from '@/constants/social/feed';
import { useMyPubkey } from '@/hooks/session/useSession';
import { useKeyedValue } from '@/hooks/common/useKeyedValue';
import { filterForSource, noteMatchesSource, mergeNotes, nextCursor } from '@/services/social/feed';
import { widenedRelays } from '@/utils/social/relays';
import { readFeedCache, writeFeedCache } from '@/services/social/cache';
import type { ContentFilter } from '@/services/social/kinds';
import type { FeedSort } from '@/services/social/rank';
import { subscribeSocial } from '@/services/social/pool';
import { cacheIdFor, fetchPage, liveTailFilters, sourceKey, type FeedSource } from '@/services/social/feed-source';
import { useFeedSignals, useRankedFeed } from './useFeedRanking';

export type { FeedSource } from '@/services/social/feed-source';

export type FeedState = {
  notes: NostrEvent[];
  repostersByTarget: Map<string, string[]>;
  loading: boolean;
  loadingMore: boolean;
  error: boolean;
  pageError?: boolean;
  refreshing?: boolean;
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
    error: false, pageError: false, exhausted: false, widened: false, cursor: undefined as number | undefined };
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
  sort: FeedSort = 'recent', showHighlights = false, initialNotes?: NostrEvent[], reading = false): FeedState {
  const account = useMyPubkey();
  const relayKey = JSON.stringify(relays);
  const relayList = useKeyedValue(relays, relayKey);
  const identity = useMemo(() => sourceKey(source), [source]);
  const feed = useKeyedValue(source, identity);
  const cacheId = cacheIdFor(feed, filter, account);
  const key = `${identity}|${relayKey}|${cacheId}`;
  const empty = feed.kind === 'following' && !feed.authors.length;
  const allowed = useMemo(() => feed.kind === 'following' ? new Set(feed.authors) : undefined, [feed]);
  const guard = useCallback((events: readonly NostrEvent[]) => filterForSource(events, feed, allowed, filter), [feed, allowed, filter]);
  const [visit, setVisit] = useState(() => startVisit(key, mergeNotes([], guard(initialNotes ?? []))));
  const [nonce, setNonce] = useState(0);
  const page = useRef<AbortController | null>(null);
  const seed = useKeyedValue(initialNotes, key);
  const seededKey = useRef<string | null>(null);
  const isReading = useRef(reading);
  useLayoutEffect(() => { isReading.current = reading; }, [reading]);

  // Server rows, the warm cache and the wire all go through the same source
  // checks and moderation. Never seed Following with an unresolved list.
  useLayoutEffect(() => {
    if (seededKey.current === key) return;
    seededKey.current = key;
    const cached = empty ? [] : guard(readFeedCache(relayList, cacheId));
    setVisit(startVisit(key, mergeNotes(cached, guard(seed ?? []))));
  }, [key, empty, guard, relayList, cacheId, seed]);

  useLayoutEffect(() => () => { page.current?.abort(); page.current = null; }, [key]);

  useEffect(() => {
    if (visit.key === key && visit.notes.length) writeFeedCache(relayList, cacheId, visit.notes);
  }, [visit.notes, visit.key, key, relayList, cacheId]);

  useEffect(() => {
    if (empty) return;
    const controller = new AbortController();
    const { signal } = controller;
    const accept = (events: NostrEvent[], complete: boolean) => {
      if (signal.aborted) return;
      const incoming = mergeNotes([], guard(events), FEED_PAGE_SIZE);
      const buffer = isReading.current;
      setVisit(current => {
        if (current.key !== key) return current;
        const top = buffer ? current.notes[0]?.created_at : undefined;
        const next = ingest(current, top === undefined ? incoming : incoming.filter(n => n.created_at <= top));
        if (top !== undefined) {
          const newer = incoming.filter(n => n.created_at > top);
          if (newer.length) return { ...next, pending: mergeNotes(next.pending, newer, FEED_PAGE_SIZE), refreshing: !complete };
        }
        if (!complete) return next;
        // A slow relay can return a very different time range. Page from the
        // final merged page boundary, never from a stray early or cached row.
        return { ...next, refreshing: false, exhausted: !next.notes.length,
          cursor: current.cursor ?? nextCursor(incoming) ?? nextCursor(next.notes) };
      });
    };
    // Capture the lower bound before discovery so events arriving while the
    // relay lists load are covered. The page and live tail use the same plan.
    const since = Math.floor(Date.now() / 1000);
    const stops: Array<() => void> = [];
    const subscribe = (source: FeedSource, targets: readonly string[]) => {
      if (signal.aborted || !targets.length) return;
      const authors = source.kind === 'following' ? new Set(source.authors) : undefined;
      const stop = subscribeSocial(liveTailFilters(source, filter, since), event => {
        if (signal.aborted || event.created_at < since || !noteMatchesSource(event, source, authors, filter)) return;
        setVisit(v => {
          if (v.key !== key || v.notes.some(n => n.id === event.id) || v.pending.some(n => n.id === event.id)) return v;
          if (!v.notes.length && !v.refreshing) return { ...ingest(v, [event]), error: false, exhausted: false };
          return { ...v, pending: mergeNotes(v.pending, [event], FEED_PAGE_SIZE) };
        });
      }, { relays: targets });
      stops.push(stop);
    };
    const grouped = feed.kind === 'following' && relayList.length > 1;
    if (!grouped) subscribe(feed, relayList);
    void fetchPage(feed, relayList, undefined, filter, { signal, onBatch: events => accept(events, false) },
      grouped ? (authors, targets) => subscribe({ kind: 'following', authors }, targets) : undefined)
      .then(events => accept(events, true))
      .catch(() => {
        if (!signal.aborted) setVisit(v => ({ ...v, refreshing: false, error: true }));
      });
    return () => { controller.abort(); stops.forEach(stop => stop()); };
  }, [key, nonce, empty, guard, feed, relayList, filter]);

  const { notes, cursor, exhausted, refreshing, widened } = visit;
  const capped = notes.length >= FEED_MAX_NOTES;
  const loadMore = useCallback(() => {
    if (page.current || exhausted || refreshing || capped) return;
    const until = cursor ?? nextCursor(notes);
    if (until === undefined) return;
    const controller = new AbortController();
    page.current = controller;
    const { signal } = controller;
    setVisit(v => ({ ...v, loadingMore: true, pageError: false }));
    const older = async () => {
      const known = new Set(notes.map(n => n.id));
      let targets = widened ? widenedRelays(relayList) : relayList;
      const read = async (boundary: number) => {
        const events = await fetchPage(feed, targets, boundary, filter, { signal });
        signal.throwIfAborted();
        return guard(events).filter(n => n.created_at <= boundary);
      };
      const progress = (events: NostrEvent[]) => events.some(n => !known.has(n.id));
      let events = await read(until);
      // Keep same-second siblings. Only step past a repeated boundary after
      // giving that second a chance; an empty success can widen immediately.
      if (events.length && !progress(events) && until > 0) events = await read(until - 1);
      if (!progress(events) && !widened && feed.kind !== 'following') {
        const wider = widenedRelays(relayList);
        if (wider.length > targets.length) {
          targets = wider;
          events = await read(until);
          if (events.length && !progress(events) && until > 0) events = await read(until - 1);
        }
      }
      signal.throwIfAborted();
      setVisit(v => ({ ...ingest(v, events), loadingMore: false, exhausted: !progress(events),
        widened: targets !== relayList, cursor: nextCursor(events) ?? until }));
    };
    void older().catch(() => {
      if (!signal.aborted) setVisit(v => ({ ...v, loadingMore: false, pageError: true }));
    }).finally(() => { if (page.current === controller) page.current = null; });
  }, [notes, cursor, exhausted, refreshing, capped, widened, feed, relayList, filter, guard]);

  const showPending = useCallback(() => {
    setVisit(v => v.pending.length ? { ...ingest(v, v.pending), pending: [], exhausted: false } : v);
  }, []);
  const refresh = useCallback(() => {
    page.current?.abort();
    page.current = null;
    showPending();
    setVisit(v => ({ ...v, refreshing: true, loadingMore: false, error: false, pageError: false, exhausted: false }));
    setNonce(n => n + 1);
  }, [showPending]);
  useEffect(() => {
    if (!visit.error || empty) return;
    window.addEventListener('online', refresh);
    return () => window.removeEventListener('online', refresh);
  }, [visit.error, refresh, empty]);

  const { ordered, repostersByTarget, pendingCount } = useRankedFeed(notes, sort, key, showHighlights, visit.pending, reading);
  useFeedSignals(ordered, sort);
  return {
    notes: ordered, repostersByTarget, loading: !empty && refreshing && !ordered.length,
    refreshing: !empty && refreshing, loadingMore: visit.loadingMore, error: visit.error, pageError: visit.pageError,
    exhausted: exhausted || capped, capped, canPage: !!notes.length && !exhausted && !capped,
    pendingCount: pendingCount ?? visit.pending.length, refresh, loadMore, showPending,
  };
}
