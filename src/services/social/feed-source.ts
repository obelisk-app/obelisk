/**
 * What a feed is a feed *of*, and the plain functions `useFeed` keys,
 * caches, pages and tails by. No React here.
 */
import type { Event as NostrEvent, Filter } from 'nostr-tools';
import { loadFollowingFeed, loadGlobalFeed, loadProfileFeed } from './feed';
import { AUTHORS_PER_FILTER, FEED_PAGE_SIZE } from '@/constants/social/feed';
import { chunkItems } from '@/utils/common/arrays';
import type { FeedRead } from './feed-query';
import { profileFeedId, type FeedCacheId } from './cache';
import { FOLLOWING_FEED_ID, GLOBAL_FEED_ID } from '@/constants/social/cache';
import { kindsForFilter, type ContentFilter } from './kinds';

export type FeedSource =
  | { kind: 'following'; authors: readonly string[] }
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
  return `following:${authorsFingerprint(source.authors)}`;
}

export async function fetchPage(
  source: FeedSource,
  relays: readonly string[],
  until?: number,
  filter: ContentFilter = 'all',
  read?: FeedRead,
  onOutboxes?: (authors: readonly string[], relays: readonly string[]) => void,
): Promise<NostrEvent[]> {
  const options = { until, relays, limit: FEED_PAGE_SIZE, filter, read };
  if (source.kind === 'profile') {
    // The filter reaches the REQ here too now: a profile's articles and
    // pictures were invisible while the loader was kind-1 only.
    return loadProfileFeed(source.pubkey, options);
  }
  if (source.kind === 'following') {
    return loadFollowingFeed(source.authors, { ...options, onOutboxes });
  }
  return loadGlobalFeed(options);
}

/** The live-tail REQ for a source: new notes only, from `since` on. */
export function liveTailFilters(source: FeedSource, filter: ContentFilter, since: number): Filter[] {
  const kinds = kindsForFilter(filter);
  if (source.kind === 'profile') return [{ kinds, authors: [source.pubkey], since }];
  if (source.kind === 'following') return chunkItems(source.authors, AUTHORS_PER_FILTER).map(authors => ({ kinds, authors, since }));
  return [{ kinds, since }];
}
