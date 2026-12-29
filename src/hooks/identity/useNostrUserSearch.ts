'use client';

/**
 * Standards-only Nostr user search.
 *
 * Resolves a free-text query to user candidates using three orthogonal paths:
 *   - Direct identity decode: 64-char hex / `npub1…` / `nprofile1…` (NIP-19).
 *   - NIP-05 lookup: `name@host.tld` via `.well-known/nostr.json`.
 *   - NIP-50 free-text search against indexer relays for kind:0 metadata.
 *
 * No proprietary endpoints, no server route. Dedupe / ranking happens on the
 * client.
 */

import { useEffect, useMemo, useState } from 'react';
import { npubToHex } from '@nostr-wot/data';
import type { Event as NostrEvent } from 'nostr-tools';
import { NIP05_RE, NIP50_RELAYS, QUERY_TIMEOUT_MS, SEARCH_DEBOUNCE_MS, SEARCH_RESULTS_PER_RELAY, type UserHit } from '@/constants/identity/user-search';
import { KIND_METADATA } from '@/constants/nostr/nip-kinds';
import { resolveNip05 } from '@/services/identity/user-search';
import { matchesPerson, userSearchHits } from '@/utils/identity/user-search';
import { querySocial } from '@/services/social/pool';
import { useModerationStore } from '@/store/moderation';
import { useBridge } from '@/services/nostr-bridge';
import { useMyPubkey, useSessionGeneration } from '@/hooks/session/useSession';
import { useBrowserOnline } from '@/hooks/common/useBrowserOnline';

function useDebounced<T>(value: T, delayMs: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(t);
  }, [value, delayMs]);
  return debounced;
}

export interface NostrUserSearchResult {
  /** Direct hit when the query decodes as hex / npub / nprofile (NIP-19). */
  directHit: UserHit | null;
  /** Resolved NIP-05 hit when the query matches `name@host.tld`. */
  nip05Hit: UserHit | null;
  /** NIP-50 kind:0 `search` results from indexer relays. */
  nostrResults: UserHit[];
  loading: boolean;
}

export function useNostrUserSearch(rawQuery: string): NostrUserSearchResult {
  const trimmed = rawQuery.trim().replace(/^@/, '').replace(/^nostr:(?=npub1|nprofile1)/i, '');
  const debounced = useDebounced(trimmed, SEARCH_DEBOUNCE_MS);
  const bridge = useBridge();
  const blocked = useModerationStore(s => s.blockedPubkeys);
  const scope = `${useMyPubkey()}:${useSessionGeneration()}:${debounced}`;
  const online = useBrowserOnline();

  const directHex = useMemo(() => (debounced ? npubToHex(debounced) : null), [debounced]);
  const directHit: UserHit | null = directHex
    ? { pubkey: directHex, displayName: null, picture: null, nip05: null }
    : null;

  const enabled = debounced.length >= 2 && debounced.length <= 128 && !directHex && trimmed === debounced && !/\p{Cc}/u.test(debounced)
    && !/(?:nsec|ncryptsec|npub|nprofile)1|nostr:|:\/\/|^[a-f0-9]{16,}$/i.test(debounced);

  // The NIP-05 answer is stored with the query it answers, so a new query
  // never shows the previous one's hit, not even for the render before the
  // lookup starts (the old reset ran in the effect, after that render).
  const [nip05, setNip05] = useState<{ query: string; hit: UserHit | null } | null>(null);
  const wantsNip05 = enabled && online && NIP05_RE.test(debounced);
  const address = enabled && nip05?.query === scope ? nip05.hit : null;
  const nip05Loading = wantsNip05 && nip05?.query !== scope;

  useEffect(() => {
    if (!wantsNip05 || navigator.onLine === false) return;
    const ac = new AbortController();
    const timer = setTimeout(() => { ac.abort(); setNip05({ query: scope, hit: null }); }, QUERY_TIMEOUT_MS);
    resolveNip05(debounced, ac.signal).then((hit) => {
      clearTimeout(timer);
      if (!ac.signal.aborted) setNip05({ query: scope, hit });
    });
    return () => { clearTimeout(timer); ac.abort(); };
  }, [debounced, scope, wantsNip05]);

  const [page, setPage] = useState<{ query: string; events: NostrEvent[]; done: boolean }>();
  useEffect(() => {
    if (!enabled || !online || navigator.onLine === false) return;
    const controller = new AbortController();
    const { signal } = controller;
    const found = new Map<string, NostrEvent>();
    const accept = (events: NostrEvent[], done: boolean) => {
      if (signal.aborted) return;
      for (const event of events) found.set(event.id, event);
      setPage({ query: scope, events: [...found.values()], done });
    };
    void querySocial([{ kinds: [KIND_METADATA], search: debounced, limit: SEARCH_RESULTS_PER_RELAY }], {
      relays: NIP50_RELAYS, timeoutMs: QUERY_TIMEOUT_MS, read: { signal, onBatch: batch => accept(batch, false) },
    }).then(events => accept(events, true), () => accept([], true));
    return () => controller.abort();
  }, [debounced, enabled, scope, online]);
  const queryLoading = online && (page?.query !== scope || !page.done);
  const hits = useMemo(() => {
    if (!enabled) return [];
    const results = userSearchHits(page?.query === scope ? page.events : [], debounced, address?.pubkey);
    const seen = new Set(results.map(hit => hit.pubkey));
    // Known names also work offline. The only text sent is the people query.
    for (const [pubkey, p] of Object.entries(bridge?.userMetadata.get() ?? {})) {
      if (seen.has(pubkey) || !matchesPerson(debounced, [p.displayName, p.name, p.nip05])) continue;
      results.push({ pubkey, displayName: p.displayName || p.name || null, picture: p.picture || null, nip05: p.nip05 || null });
      if (results.length >= SEARCH_RESULTS_PER_RELAY * (NIP50_RELAYS.length + 1)) break;
    }
    return results.filter(hit => !blocked.includes(hit.pubkey));
  }, [page, scope, address, debounced, enabled, bridge, blocked]);
  const nip05Hit = useMemo(() => {
    if (!address || blocked.includes(address.pubkey)) return null;
    const match = hits.find(hit => hit.pubkey === address.pubkey);
    return match ? { ...match, nip05: address.nip05 } : address;
  }, [address, hits, blocked]);
  const nostrResults = useMemo(() => hits.filter(hit => hit.pubkey !== nip05Hit?.pubkey), [hits, nip05Hit]);

  // While the debounce window is open, `debounced` still holds the PREVIOUS
  // query, so `nostrResults` describes text the user has already moved on
  // from. Reporting `loading` here keeps the caller from rendering those
  // stale hits (and a "no matches" flash) as a settled answer for the new
  // query.
  const debouncing = trimmed !== debounced;

  return {
    directHit: debouncing || (directHit && blocked.includes(directHit.pubkey)) ? null : directHit,
    nip05Hit: debouncing ? null : nip05Hit,
    nostrResults: debouncing ? [] : nostrResults,
    loading: debouncing || (enabled && (queryLoading || nip05Loading)),
  };
}
