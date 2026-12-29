import { invalidateRuntimeCaches } from '@/services/local-data/runtime-caches';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Event as NostrEvent } from 'nostr-tools';
import {
  discardFeedCache,
  flushFeedCacheWrites,
  profileFeedId,
  readFeedCache,
  seedFromCache,
  writeFeedCache,
} from '@/services/social/cache';
import { FEED_CACHE_LIMIT, FOLLOWING_FEED_ID, GLOBAL_FEED_ID } from '@/constants/social/cache';
import { cacheIdFor } from '@/services/social/feed-source';
import { hasSavedFeed } from '@/services/nostr-bridge/cache/seed';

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
  it('keeps older posts when the new page contains only reposts', () => {
    const id = cacheIdFor({ kind: 'global' }, 'all', 'alice');
    const wrappers = Array.from({ length: 100 }, (_, i) => ({ ...note(`r${i}`, 200 - i), kind: i % 2 ? 16 : 6 }));
    writeFeedCache(RELAYS, id, [...wrappers, note('post', 10)]);
    flushFeedCacheWrites();
    expect(readFeedCache(RELAYS, id).at(-1)?.id).toBe('post');
  });
  it('retires pending and stored rows only in the affected account, tab and relay set', () => {
    const following = (owner: string) => cacheIdFor({ kind: 'following', authors: [] }, 'all', owner);
    writeFeedCache(RELAYS, following('a'), [note('disk', 1)]);
    flushFeedCacheWrites();
    writeFeedCache(RELAYS, following('a'), [note('queued', 2)]);
    writeFeedCache(RELAYS, following('b'), [note('b', 1)]);
    writeFeedCache(RELAYS.slice(1), following('a'), [note('other', 1)]);
    writeFeedCache(RELAYS, GLOBAL_FEED_ID, [note('world', 1)]);
    discardFeedCache(RELAYS, following('a'));
    flushFeedCacheWrites();
    expect(readFeedCache(RELAYS, following('a'))).toEqual([]);
    expect(readFeedCache(RELAYS, following('b'))[0].id).toBe('b');
    expect(readFeedCache(RELAYS.slice(1), following('a'))[0].id).toBe('other');
    expect(readFeedCache(RELAYS, GLOBAL_FEED_ID)[0].id).toBe('world');
  });

  it('keeps posts on the first profile screen across backgrounding, empty responses and many replies', () => {
    const id = cacheIdFor({ kind: 'profile', pubkey: 'pk' }, 'all', 'pk');
    const replies = Array.from({ length: 100 }, (_, i) => ({ ...note(`r${i}`, 200 - i), tags: [['e', 'a'.repeat(64), '', 'reply']] }));
    writeFeedCache(RELAYS, id, [...replies, note('post', 10)]);
    writeFeedCache(RELAYS, id, []);
    window.dispatchEvent(new Event('pagehide'));
    const rows = readFeedCache(RELAYS, id);
    expect(rows).toHaveLength(FEED_CACHE_LIMIT);
    expect(rows.at(-1)?.content).toBe('note post');
    expect(hasSavedFeed('pk', RELAYS)).toBe(true);
    expect(hasSavedFeed('pk', ['wss://else.example'])).toBe(false);
    expect(hasSavedFeed('else', RELAYS)).toBe(false);
  });

  it('keeps recovered originals in both mixed feeds after a page of replies and reposts', () => {
    const wrappers = Array.from({ length: 90 }, (_, i) => ({ ...note(`r${i}`, 200 - i), kind: i % 2 ? 1 : 6,
      tags: i % 2 ? [['e', 'a'.repeat(64), '', 'reply']] : [['e', 'b'.repeat(64)]] }));
    const posts = Array.from({ length: 13 }, (_, i) => note(`p${i}`, 90 - i));
    for (const kind of ['global', 'following'] as const) {
      const id = cacheIdFor({ kind, authors: ['pk'] }, 'all', 'me');
      writeFeedCache(RELAYS, id, [...wrappers, ...posts]);
      flushFeedCacheWrites();
      const rows = readFeedCache(RELAYS, id);
      expect(rows).toHaveLength(FEED_CACHE_LIMIT);
      expect(rows.slice(-12).map(n => n.id)).toEqual(posts.slice(0, 12).map(n => n.id));
    }
  });

  it('keeps group traffic, private mail, malformed tags and oversized posts out of the public cache', () => {
    const id = cacheIdFor({ kind: 'global' }, 'all', 'pk');
    writeFeedCache(RELAYS, id, [
      { ...note('group', 5), tags: [['h', 'private']] }, { ...note('dm', 4), kind: 1059 },
      { ...note('bad', 3), tags: [null as never] }, { ...note('too big', 2), content: 'x'.repeat(200000) }, note('ok', 1),
    ]);
    flushFeedCacheWrites();
    expect(readFeedCache(RELAYS, id).map(n => n.id)).toEqual(['ok']);
    expect(hasSavedFeed('pk', RELAYS)).toBe(true);
  });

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
