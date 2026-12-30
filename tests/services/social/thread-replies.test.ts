import { beforeEach, describe, expect, it, vi } from 'vitest';
import { finalizeEvent, type Event as NostrEvent } from 'nostr-tools';
import { firstReplyPages, readReplyPages } from '@/services/social/thread-replies';
import { querySocial } from '@/services/social/pool';
import { threadAddress, threadRows, threadTarget } from '@/utils/social/thread-replies';

vi.mock('@/services/social/pool', () => ({ querySocial: vi.fn() }));
const query = vi.mocked(querySocial);
const signed = (kind: number, tags: string[][], content = 'reply', created_at = 7) =>
  finalizeEvent({ kind, tags, content, created_at }, new Uint8Array(32).fill(19));
const article = signed(30023, [['d', 'ar:Ñ:🐝']], 'article');
const addr = `30023:${article.pubkey}:ar:Ñ:🐝`;
const first = signed(1111, [['A', addr], ['a', addr], ['K', '30023'], ['k', '30023']]);
const child = signed(1111, [['A', addr], ['e', first.id, 'wss://unselected.example', first.pubkey], ['k', '1111']]);
const root = signed(1, [], 'topic');
const direct = signed(1, [['e', root.id, '', 'root']]);
const a = 'wss://a.example', b = 'wss://b.example';
const signal = new AbortController().signal;
beforeEach(() => query.mockReset().mockResolvedValue([]));

describe('public reply reads', () => {
  it('matches article coordinates exactly, keeps signed comments and joins across selectors without following hints', async () => {
    const pages = firstReplyPages(article, [a, a, b]);
    expect(pages).toHaveLength(6);
    expect(pages.slice(0, 3).map(p => p.filter)).toEqual([
      { kinds: [1, 1111], '#e': [article.id], limit: 120 },
      { kinds: [1111], '#a': [addr], limit: 120 }, { kinds: [1111], '#A': [addr], limit: 120 },
    ]);
    const another = signed(1111, [['A', `${addr}x`], ['a', addr]]);
    query.mockResolvedValue([child, another, first, signed(1111, [['A', addr], ['a', addr], ['i', 'other']])]);
    const found = new Map<string, NostrEvent>();
    const page = await readReplyPages(article, pages, signal, batch => batch.forEach(n => found.set(n.id, n)));
    expect(page).toEqual({ next: [], failed: [], limited: false });
    expect([...found.values()]).toEqual(expect.arrayContaining([first, child]));
    expect(found.size).toBe(2);
    expect(query.mock.calls.map(([, opts]) => opts?.relays)).toEqual([[a], [a], [a], [b], [b], [b]]);
    expect(threadRows(article, found.values(), new Set(), new Set([first.id]), 'recent', 24).rows.map(row => [row.note.kind, row.parent]))
      .toEqual([[1111, article.id], [1111, first.id]]);
  });

  it('does not guess article identifiers or query restricted or malformed roots', () => {
    for (const tags of [[], [['d', 'dup'], ['d', 'x']], [['d', 'a'.repeat(257)]], [['d', 'bad\nvalue']]]) {
      expect(threadAddress({ ...article, tags })).toBeNull();
    }
    expect(firstReplyPages({ ...root, tags: [['h', 'private']] }, [a])).toEqual([]);
    expect(firstReplyPages({ ...root, id: 'prefix' }, [a])).toEqual([]);
    expect(firstReplyPages(root, [])).toEqual([]);
  });

  it('rejects tampering, non-public traffic, unrelated results, expired notes and mentions', async () => {
    const damaged = JSON.parse(JSON.stringify(direct)) as NostrEvent;
    damaged.content += ' changed';
    query.mockResolvedValue([damaged, first, child, signed(1, [['e', root.id], ['expiration', '1']]),
      signed(1, [['e', root.id, '', 'mention']]), signed(1, [['q', root.id]]), signed(1, [['e', root.id], ['h', 'club']]),
      signed(4, [['e', root.id]]), signed(1111, [['e', root.id], ['e', child.id]]), signed(1, [['e', root.id]], 'time', 9e12),
      signed(1, [['e', root.id, '', 'root'], ['e', root.id, '', 'root']]), direct]);
    const receive = vi.fn();
    await readReplyPages(root, firstReplyPages(root, [a]), signal, receive);
    expect(receive.mock.calls).toEqual([[[direct]]]);
  });

  it('discovers descendants by uppercase E and never makes them direct replies', async () => {
    const remark = signed(1111, [['E', root.id], ['e', direct.id, '', direct.pubkey]]);
    const ambiguous = signed(1111, [['E', root.id], ['E', first.id], ['e', direct.id]]);
    query.mockResolvedValue([remark, ambiguous, direct]);
    const found: NostrEvent[] = [];
    await readReplyPages(root, firstReplyPages(root, [a]), signal, batch => found.push(...batch));
    expect(threadTarget(remark)).toBe(direct.id);
    expect(found.map(n => n.id)).not.toContain(ambiguous.id);
    expect(threadRows(root, found, new Set(), new Set(), 'oldest', 24).rows).toMatchObject([{ note: direct, children: 1 }]);
    expect(threadRows(root, [remark], new Set(), new Set(), 'oldest', 24).rows).toEqual([]);
  });

  it('retains a partial result and retries only incomplete pages', async () => {
    query.mockImplementationOnce(async (_, options) => {
      options?.read?.onPartial?.([a], []);
      return [direct];
    }).mockRejectedValueOnce(new Error('unavailable'));
    const pages = firstReplyPages(root, [a, b]);
    const receive = vi.fn();
    const result = await readReplyPages(root, pages, signal, receive);
    expect(receive).toHaveBeenCalledExactlyOnceWith([direct]);
    expect(result.failed).toEqual(pages.slice(0, 2));
    expect(result.next).toEqual([]);
  });

  it('paginates separately with overlap, stopping when the boundary second repeats or the limit is reached', async () => {
    const batch = Array.from({ length: 120 }, (_, n) => signed(1, direct.tags, String(n), 12));
    const secondary = Array.from({ length: 120 }, (_, n) => signed(1, direct.tags, String(n), 51));
    query.mockImplementation(async (_, opts) => opts?.relays?.[0] === a ? batch : secondary);
    const { next } = await readReplyPages(root, firstReplyPages(root, [a, b]), signal, vi.fn());
    expect(next.map(p => [p.relay, p.filter.until, p.round])).toEqual([[a, 12, 1], [b, 51, 1]]);
    expect(await readReplyPages(root, next, signal, vi.fn())).toEqual({ next: [], failed: [], limited: true });
    const last = { ...next[0], round: 8, filter: { ...next[0].filter, until: 60 } };
    expect((await readReplyPages(root, [last], signal, vi.fn())).limited).toBe(true);
  });
});
