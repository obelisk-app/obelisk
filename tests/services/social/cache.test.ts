import { invalidateRuntimeCaches } from '@/services/local-data/runtime-caches';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Event as NostrEvent } from 'nostr-tools';
import {
  flushFeedCacheWrites,
  profileFeedId,
  readFeedCache,
  seedFromCache,
  writeFeedCache,
} from '@/services/social/cache';
import { FEED_CACHE_LIMIT, FOLLOWING_FEED_ID, GLOBAL_FEED_ID } from '@/constants/social/cache';

const RELAYS = ['wss://a.example', 'wss://b.example'];

const note = (id: string, createdAt: number): NostrEvent => ({
  id,
  pubkey: 'pk',
  content: `note ${id}`,
  created_at: createdAt,
  tags: [],
  kind: 1,
  sig: 'sig-should-not-be-stored',
});

beforeEach(() => {
  window.localStorage.clear();
});

describe('feed cache', () => {
  it('cancels pending writes before account or category invalidation', () => {
    vi.useFakeTimers();
    try {
      for (const filter of [{ scope: 'account' as const }, { categories: ['channels' as const] }]) {
        writeFeedCache(RELAYS, GLOBAL_FEED_ID, [note('old-account', 100)]);
        invalidateRuntimeCaches(filter);
        vi.runAllTimers();
        flushFeedCacheWrites();
        expect(readFeedCache(RELAYS, GLOBAL_FEED_ID)).toEqual([]);
      }
      writeFeedCache(RELAYS, GLOBAL_FEED_ID, [note('new-account', 200)]);
      vi.runAllTimers();
      expect(readFeedCache(RELAYS, GLOBAL_FEED_ID).map((n) => n.id)).toEqual(['new-account']);
    } finally {
      vi.useRealTimers();
    }
  });

  it('round-trips notes so a re-opened feed paints instantly', () => {
    // This is the whole point: before this, every mount started empty and
    // refetched from zero.
    writeFeedCache(RELAYS, GLOBAL_FEED_ID, [note('a', 200), note('b', 100)]);
    flushFeedCacheWrites();
    expect(readFeedCache(RELAYS, GLOBAL_FEED_ID).map((n) => n.id)).toEqual(['a', 'b']);
  });

  it('keys by relay set, so switching relays does not serve stale notes', () => {
    writeFeedCache(RELAYS, GLOBAL_FEED_ID, [note('a', 100)]);
    flushFeedCacheWrites();
    expect(readFeedCache(['wss://other.example'], GLOBAL_FEED_ID)).toEqual([]);
  });

  it('is order-independent in the relay key', () => {
    writeFeedCache(RELAYS, GLOBAL_FEED_ID, [note('a', 100)]);
    flushFeedCacheWrites();
    expect(readFeedCache([...RELAYS].reverse(), GLOBAL_FEED_ID)).toHaveLength(1);
  });

  it('keeps following, global and per-profile feeds separate', () => {
    writeFeedCache(RELAYS, GLOBAL_FEED_ID, [note('g', 100)]);
    writeFeedCache(RELAYS, FOLLOWING_FEED_ID, [note('f', 100)]);
    writeFeedCache(RELAYS, profileFeedId('pk1'), [note('p', 100)]);
    flushFeedCacheWrites();
    expect(readFeedCache(RELAYS, GLOBAL_FEED_ID).map((n) => n.id)).toEqual(['g']);
    expect(readFeedCache(RELAYS, FOLLOWING_FEED_ID).map((n) => n.id)).toEqual(['f']);
    expect(readFeedCache(RELAYS, profileFeedId('pk1')).map((n) => n.id)).toEqual(['p']);
  });

  it('caps what it stores', () => {
    const many = Array.from({ length: FEED_CACHE_LIMIT + 25 }, (_, i) => note(`n${i}`, 1000 - i));
    writeFeedCache(RELAYS, GLOBAL_FEED_ID, many);
    flushFeedCacheWrites();
    expect(readFeedCache(RELAYS, GLOBAL_FEED_ID)).toHaveLength(FEED_CACHE_LIMIT);
  });

  it('does not store signatures', () => {
    // Nothing re-verifies a cached note, and sig roughly doubles the payload
    // on a quota-limited origin.
    writeFeedCache(RELAYS, GLOBAL_FEED_ID, [note('a', 100)]);
    flushFeedCacheWrites();
    const raw = JSON.stringify(window.localStorage);
    expect(raw).not.toContain('sig-should-not-be-stored');
  });

  it('a quick return sees pending rows before the debounced storage write', () => {
    writeFeedCache(RELAYS, GLOBAL_FEED_ID, [note('a', 100)]);
    expect(window.localStorage.length).toBe(0);
    expect(readFeedCache(RELAYS, GLOBAL_FEED_ID)).toEqual([note('a', 100)]);
    flushFeedCacheWrites();
    expect(readFeedCache(RELAYS, GLOBAL_FEED_ID)).toHaveLength(1);
  });

  it('seeds and merges with whatever is already in memory', () => {
    writeFeedCache(RELAYS, GLOBAL_FEED_ID, [note('cached', 100)]);
    flushFeedCacheWrites();
    const seeded = seedFromCache(RELAYS, GLOBAL_FEED_ID, [note('live', 200)]);
    expect(seeded.map((n) => n.id)).toEqual(['live', 'cached']);
  });

  it('survives a corrupt entry rather than throwing', () => {
    writeFeedCache(RELAYS, GLOBAL_FEED_ID, [note('a', 100)]);
    flushFeedCacheWrites();
    const key = Object.keys(window.localStorage).find((k) => k.includes('social:'));
    window.localStorage.setItem(key!, '{not json');
    expect(readFeedCache(RELAYS, GLOBAL_FEED_ID)).toEqual([]);
  });
});
