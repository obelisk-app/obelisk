/**
 * The plain feed-source helpers `useFeed` keys, caches and tails by.
 */
import { describe, expect, it, vi } from 'vitest';
import { fetchPage } from '@/services/social/feed-source';
import { profileFeedId } from '@/services/social/cache';
import { FOLLOWING_FEED_ID, GLOBAL_FEED_ID } from '@/constants/social/cache';
import { kindsForFilter } from '@/services/social/kinds';
import { authorsFingerprint, cacheIdFor, liveTailFilters, sourceKey } from '@/services/social/feed-source';

const pk = (c: string) => c.repeat(64);
const query = vi.hoisted(() => vi.fn());
vi.mock('@/services/social/pool', () => ({ querySocial: query }));

describe('feed source helpers', () => {
  it.each([{ kind: 'global' } as const, { kind: 'following', authors: [pk('a')] } as const])(
    'keeps same-second siblings and pages beyond reposts in $kind', async source => {
      const wrapper = { id: 'wrapper', pubkey: pk('a'), kind: 6, created_at: 100, tags: [['e', pk('e')]], content: '' };
      const other = { ...wrapper, id: 'tie', kind: 16 };
      const original = { ...wrapper, id: 'original', tags: [], content: 'a readable post', kind: 1, created_at: 99 };
      query.mockReset().mockResolvedValueOnce([wrapper]).mockResolvedValueOnce([wrapper, other])
        .mockResolvedValueOnce([wrapper, other]).mockResolvedValueOnce([original]);
      const rows = await fetchPage(source, ['wss://example.org']);
      expect(rows.map(n => n.id)).toEqual(['tie', 'wrapper', 'original']);
      expect(query.mock.calls.map(([[f]]) => f.until)).toEqual([undefined, 100, 100, 99]);
    });
  it('maps each source to its cache slot', () => {
    expect(cacheIdFor({ kind: 'global' })).toBe(`${GLOBAL_FEED_ID}:guest:all`);
    expect(cacheIdFor({ kind: 'following', authors: [pk('b')] }, 'media', pk('a'))).toBe(`${FOLLOWING_FEED_ID}:${pk('a')}:media`);
    expect(cacheIdFor({ kind: 'profile', pubkey: pk('a') })).toBe(`${profileFeedId(pk('a'))}:guest:all`);
  });

  it('keys Following by follow-list content, not just its length', () => {
    const before = sourceKey({ kind: 'following', authors: [pk('a'), pk('b')] });
    const swapped = sourceKey({ kind: 'following', authors: [pk('a'), pk('c')] });
    expect(before).not.toBe(swapped);
    expect(before.startsWith('following:2:')).toBe(true);
    expect(authorsFingerprint([pk('a'), pk('b')])).toBe(authorsFingerprint([pk('a'), pk('b')]));
    expect(sourceKey({ kind: 'global' })).toBe('global');
    expect(sourceKey({ kind: 'profile', pubkey: pk('a') })).toBe(`profile:${pk('a')}`);
  });

  it('tails all follows in filters of up to 300 authors', () => {
    const kinds = kindsForFilter('all');
    expect(liveTailFilters({ kind: 'global' }, 'all', 100)).toEqual([{ kinds, since: 100 }]);
    expect(liveTailFilters({ kind: 'profile', pubkey: pk('a') }, 'all', 100)).toEqual([{ kinds, authors: [pk('a')], since: 100 }]);
    const many = Array.from({ length: 350 }, (_, i) => i.toString(16).padStart(64, '0'));
    const [following, rest] = liveTailFilters({ kind: 'following', authors: many }, 'all', 100);
    expect(rest).toEqual({ kinds, authors: many.slice(300), since: 100 });
    expect(following?.authors).toHaveLength(300);
    expect(following?.since).toBe(100);
  });
});
