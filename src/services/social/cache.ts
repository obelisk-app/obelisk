/**
 * Feed caching: the thing the profile feed has never had.
 *
 * Until now every feed mount started from an empty array and refetched from
 * the relays, and `NostrProfile` was keyed `${pubkey}:${relays}` so even
 * navigating away and back threw the notes away. The shipped i18n string said
 * as much: "feed events are not cached".
 *
 * This is the standard bridgeCache stale-while-revalidate contract from
 * CLAUDE.md: seed synchronously before first paint, write through on ingest
 * with a debounce, cap the stored slice. Entries live under
 * `obelisk-cache-v4/<socialRelayKey>/1/<feedId>`, so the existing
 * "Clear cache" prefix sweep already covers them.
 */

import { registerRuntimeCache } from '@/services/local-data/runtime-caches';
import type { Event as NostrEvent } from 'nostr-tools';
import { cacheDelete, cacheGet, cacheSet } from '@/services/nostr-bridge';
import { KIND_GENERIC_REPOST, KIND_LONG_FORM, KIND_REPOST, KIND_TEXT_NOTE } from '@/constants/nostr/nip-kinds';
import { isReplyNote, mergeNotes } from './feed';
import { isCachedNote, isPublicReference, type CachedNote } from '@/schemas/social/feed-cache';
import { socialRelayKey } from '@/utils/social/relays';
import { FEED_CACHE_VERSION, FEED_CACHE_LIMIT } from '@/constants/social/cache';

const WRITE_DEBOUNCE_MS = 200;

export type FeedCacheId = `feed:${string}` | `profile:${string}`;

export function profileFeedId(pubkey: string): FeedCacheId {
  return `profile:${FEED_CACHE_VERSION}:${pubkey}` as FeedCacheId;
}

/** Display pages omit signatures. References are reverified before use. */
function toCached(note: NostrEvent, keepSignature = false): CachedNote {
  return {
    ...(keepSignature ? { sig: note.sig } : {}),
    id: note.id,
    pubkey: note.pubkey,
    content: note.content,
    created_at: note.created_at,
    tags: note.tags,
    kind: note.kind,
  };
}

function cacheWindow(id: FeedCacheId, notes: readonly NostrEvent[]) {
  const references = id.startsWith('feed:references:');
  const valid = notes.filter(references ? isPublicReference : isCachedNote);
  // Keep the originals recovered on earlier pages even after a burst of
  // replies and reposts. Articles have their own tab on a profile.
  const posts = id.endsWith(':all')
    ? valid.filter(n => n.kind !== KIND_REPOST && n.kind !== KIND_GENERIC_REPOST && !isReplyNote(n) &&
        (!id.startsWith('profile:') || n.kind !== KIND_LONG_FORM)).slice(0, 12) : [];
  const selected = new Set<NostrEvent>();
  const encoder = new TextEncoder();
  let remaining = 192 * 1024 - 2;
  for (const note of [...posts, ...valid]) {
    if (selected.has(note) || note.content.length > remaining) continue;
    const size = encoder.encode(JSON.stringify(toCached(note, references))).length + (selected.size ? 1 : 0);
    if (size > remaining) continue;
    selected.add(note);
    remaining -= size;
    if (selected.size === FEED_CACHE_LIMIT) break;
  }
  return valid.filter(note => selected.has(note)).slice(0, FEED_CACHE_LIMIT);
}

/** Synchronous seed: call from a layout effect, before first paint. */
export function readFeedCache(
  relays: readonly string[],
  id: FeedCacheId,
): NostrEvent[] {
  const relayKey = socialRelayKey(relays);
  const queued = pending.get(`${relayKey}|${id}`);
  if (queued) return cacheWindow(id, queued);
  const entry = cacheGet<CachedNote[]>(relayKey, KIND_TEXT_NOTE, id);
  if (!entry || !Array.isArray(entry.value)) return [];
  const references = id.startsWith('feed:references:');
  return entry.value.filter(references ? isPublicReference : isCachedNote).slice(0, FEED_CACHE_LIMIT).map(note => ({
    ...note, sig: references ? (note as NostrEvent).sig : '',
  }));
}

const timers = new Map<string, ReturnType<typeof setTimeout>>();
const pending = new Map<string, NostrEvent[]>();

/** A confirmed change of follows can invalidate the whole saved page. A
 * queued older write must not restore it after this point. */
export function discardFeedCache(relays: readonly string[], id: FeedCacheId): void {
  const relayKey = socialRelayKey(relays);
  const key = `${relayKey}|${id}`;
  clearTimeout(timers.get(key));
  timers.delete(key);
  pending.delete(key);
  cacheDelete(relayKey, KIND_TEXT_NOTE, id);
}

/**
 * Debounced write-through. A feed streams events one at a time, so writing on
 * every arrival would serialize the whole list dozens of times per second.
 */
export function writeFeedCache(
  relays: readonly string[],
  id: FeedCacheId,
  notes: readonly NostrEvent[],
): void {
  const relayKey = socialRelayKey(relays);
  const key = `${relayKey}|${id}`;
  if (!notes.length) return;
  pending.set(key, notes.slice());
  if (timers.has(key)) return;
  timers.set(key, setTimeout(() => {
    timers.delete(key);
    const latest = pending.get(key);
    pending.delete(key);
    if (latest) persist(relayKey, id, latest);
  }, WRITE_DEBOUNCE_MS));
}

/** Seed + merge in one step, for the common mount path. */
export function seedFromCache(
  relays: readonly string[],
  id: FeedCacheId,
  current: readonly NostrEvent[] = [],
): NostrEvent[] {
  return mergeNotes(current, readFeedCache(relays, id));
}

function persist(relayKey: string, id: FeedCacheId, notes: NostrEvent[]) {
  const rows = cacheWindow(id, notes);
  if (rows.length) cacheSet(relayKey, KIND_TEXT_NOTE, id, rows.map(note => toCached(note, id.startsWith('feed:references:'))));
}

/** Mobile browsers can suspend timers as soon as the application is hidden. */
export function flushFeedCacheWrites(): void {
  for (const [key, timer] of timers) {
    clearTimeout(timer);
    timers.delete(key);
    const latest = pending.get(key);
    pending.delete(key);
    if (!latest) continue;
    const split = key.lastIndexOf('|');
    persist(key.slice(0, split), key.slice(split + 1) as FeedCacheId, latest);
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', flushFeedCacheWrites);
  document.addEventListener('visibilitychange', () => { if (document.hidden) flushFeedCacheWrites(); });
}

/** Cancel queued writes before account replacement or persistent cache deletion. */
function cancelFeedCacheWrites(): void {
  for (const timer of timers.values()) clearTimeout(timer);
  timers.clear();
  pending.clear();
}

registerRuntimeCache({
  id: 'social-feed-writes', category: 'channels', scope: 'account', sensitive: true,
  inspect: () => ({ pending: pending.size }),
  invalidate: cancelFeedCacheWrites,
});
