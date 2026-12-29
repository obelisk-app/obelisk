/**
 * What a feed is a feed *of*, and the plain functions `useFeed` keys,
 * caches, pages and tails by. No React here.
 */
import type { Event as NostrEvent, Filter } from 'nostr-tools';
import { isReplyNote, loadFollowingFeed, loadGlobalFeed, loadProfileFeed, mergeNotes, nextCursor } from './feed';
import { KIND_LONG_FORM } from '@/constants/nostr/nip-kinds';
import { isRepost } from './repost';
import { AUTHORS_PER_FILTER, FEED_PAGE_SIZE } from '@/constants/social/feed';
import { chunkItems } from '@/utils/common/arrays';
import type { FeedRead } from './feed-query';
import { profileFeedId, type FeedCacheId } from './cache';
import { FOLLOWING_FEED_ID, GLOBAL_FEED_ID } from '@/constants/social/cache';
import { kindsForFilter, type ContentFilter } from './kinds';

export type FeedSource =
  | { kind: 'following'; authors: readonly string[]; waitingForContacts?: boolean }
  | { kind: 'global' }
  | { kind: 'profile'; pubkey: string };

export function cacheIdFor(source: FeedSource, filter: ContentFilter = 'all', account?: string | null): FeedCacheId {
  const base = source.kind === 'profile' ? profileFeedId(source.pubkey)
    : source.kind === 'following' ? FOLLOWING_FEED_ID : GLOBAL_FEED_ID;
  return `${base}:${account || 'guest'}:${filter}`;
}

/**
 * Exact identity for the in-memory visit. Never persisted in a cache key.
 *
 * Keying on `authors.length` alone meant following one person and unfollowing
 * another produced the same key, so the feed never refetched and the live
 * tail kept filtering against the old set. Sampling a pubkey also missed changes.
 */
export function authorsFingerprint(authors: readonly string[]): string {
  return `${authors.length}:${authors.join(',')}`;
}

export function sourceKey(source: FeedSource): string {
  if (source.kind === 'profile') return `profile:${source.pubkey}`;
  if (source.kind === 'global') return 'global';
  return `following:${authorsFingerprint(source.authors)}${source.waitingForContacts ? ':pending' : ''}`;
}

export async function fetchPage(
  source: FeedSource,
  relays: readonly string[],
  until?: number,
  filter: ContentFilter = 'all',
  read?: FeedRead,
): Promise<NostrEvent[]> {
  let partial = false;
  const tracked = read && { ...read, onPartial: (missing: readonly string[], rejected: readonly string[]) => {
    partial = true;
    read.onPartial?.(missing, rejected);
  } };
  const load = (cursor?: number) => {
    const options = { until: cursor, relays, limit: FEED_PAGE_SIZE, filter, read: tracked };
    if (source.kind === 'profile') return loadProfileFeed(source.pubkey, options);
    if (source.kind === 'following') return loadFollowingFeed(source.authors, options);
    return loadGlobalFeed(options);
  };
  let notes = await load(until);
  if (until !== undefined || filter !== 'all') return notes;
  // A page of wrappers may have no readable originals. Keep the wrappers
  // while looking past up to two older boundaries, preserving same-second ties.
  const needsOriginal = (n: NostrEvent) => isRepost(n) || isReplyNote(n) || (source.kind === 'profile' && n.kind === KIND_LONG_FORM);
  for (let depth = 0; depth < 2 && !partial && notes.length && notes.every(needsOriginal); depth++) {
    const boundary = nextCursor(notes);
    if (!boundary) break;
    read?.signal.throwIfAborted();
    read?.onBatch?.(notes);
    let earlier = await load(boundary).catch(() => []);
    read?.signal.throwIfAborted();
    if (!partial && earlier.length && earlier.every(row => notes.some(n => n.id === row.id))) earlier = await load(boundary - 1).catch(() => []);
    read?.signal.throwIfAborted();
    const merged = mergeNotes(notes, earlier);
    if (merged.length === notes.length) break;
    notes = merged;
  }
  return notes;
}

/** The live-tail REQ for a source: new notes only, from `since` on. */
export function liveTailFilters(source: FeedSource, filter: ContentFilter, since: number): Filter[] {
  const kinds = kindsForFilter(filter);
  if (source.kind === 'profile') return [{ kinds, authors: [source.pubkey], since }];
  if (source.kind === 'following') return chunkItems(source.authors, AUTHORS_PER_FILTER).map(authors => ({ kinds, authors, since }));
  return [{ kinds, since }];
}
