import { beforeEach, describe, expect, it, vi } from 'vitest';
import { querySocial } from '@/services/social/pool';
import { _resetEngagement, ensureCounts, getCounts, likeNote, subscribeCounts } from '@/services/social/engagement';
import { invalidateRuntimeCaches } from '@/services/local-data/runtime-caches';
import { noteScope } from '@/services/social/note-preview';

vi.mock('@/services/social/pool', () => ({ querySocial: vi.fn(async () => []) }));

const id = 'e'.repeat(64);
const account = 'a'.repeat(64);
const context = noteScope(account, ['wss://feed.example'], 2);
const scope = context.key;
const event = (kind: number, n: number, pubkey = 'b'.repeat(64)) => ({
  kind, id: String(n).padStart(64, '0'), pubkey, tags: [['e', id]], content: '+', sig: '', created_at: n,
});
const stats = [...Array.from({ length: 12 }, (_, i) => event(7, i)), event(6, 13), event(6, 14)];
beforeEach(() => _resetEngagement());

describe('engagement per note and reader', () => {
  it('retains a confirmed heart when an earlier read finishes late, without changing the ranking input', async () => {
    let complete!: () => void;
    vi.mocked(querySocial).mockReturnValueOnce(new Promise(resolve => { complete = () => resolve(stats); }));
    const loading = ensureCounts([id], context);
    const otherRow = vi.fn();
    const off = subscribeCounts('other', scope, otherRow);
    await likeNote(id, scope, async () => {});
    complete();
    await loading;
    expect(getCounts(id, scope)).toMatchObject({ like: 'sent', reactionCount: 12, repostCount: 2 });
    expect(otherRow).not.toHaveBeenCalled();
    off();
  });

  it('keeps concurrent counts on rejection and ignores stale results after invalidation', async () => {
    vi.mocked(querySocial).mockResolvedValueOnce(stats);
    const loading = ensureCounts([id], context);
    await expect(likeNote(id, scope, async () => { await loading; throw Error('denied'); })).rejects.toThrow('denied');
    expect(getCounts(id, scope).like).toBeUndefined();
    expect(getCounts(id, scope).reactionCount).toBe(12);
    await likeNote(id, scope, async () => invalidateRuntimeCaches({ scope: 'account' }));
    expect(getCounts(id, scope).like).toBeUndefined();
    expect(getCounts(id, scope).reactionCount).toBe(0);
  });

  it('recognizes the reader once, using the last e tag and excluding channel traffic and dislikes', async () => {
    const parent = 'd'.repeat(64);
    vi.mocked(querySocial).mockResolvedValueOnce([
      { ...event(7, 1, account), tags: [['e', parent], ['e', id]] }, event(7, 2, account), event(7, 3),
      { ...event(7, 4), tags: [['e', id], ['h', 'channel']] }, { ...event(7, 5), content: '-' },
      { ...event(1, 6), tags: [['e', parent], ['e', id], ['e', id]] },
      { ...event(9735, 7), tags: [['e', id], ['bolt11', 'lnbc30n1example']] }, event(6, 8),
    ]);
    await ensureCounts([id, parent], context);
    expect(querySocial).toHaveBeenCalledWith(expect.any(Array), { relays: context.relays });
    expect(getCounts(id, scope)).toMatchObject({ reactionCount: 2, includesLike: true, repostCount: 1, replyCount: 1, zapTotalSats: 3 });
    expect(getCounts(parent, scope)).toMatchObject({ reactionCount: 0, replyCount: 0 });
    const publish = vi.fn();
    await likeNote(id, scope, publish);
    expect(publish).not.toHaveBeenCalled();
  });

  it('attributes replies to one parent and ignores mentions, expired notes and ambiguous comments', async () => {
    const root = 'c'.repeat(64);
    vi.mocked(querySocial).mockResolvedValueOnce([
      { ...event(1, 1), tags: [['e', root, '', 'root'], ['e', id, '', 'reply']] },
      { ...event(1, 2), tags: [['e', id, '', 'mention']] },
      { ...event(1111, 3), tags: [['E', root], ['e', id, '', account]] },
      { ...event(1111, 4), tags: [['a', 'other'], ['e', id]] },
      { ...event(1111, 5), tags: [['e', id], ['expiration', '1']] },
    ]);
    await ensureCounts([id, root], context);
    expect(getCounts(id, scope).replyCount).toBe(2);
    expect(getCounts(root, scope).replyCount).toBe(0);
  });

  it('requests and counts ordinary and generic reposts together, excluding group messages', async () => {
    vi.mocked(querySocial).mockResolvedValueOnce([
      event(6, 1), { ...event(16, 2), tags: [['e', id], ['k', '30023']] },
      { ...event(16, 3), tags: [['e', id], ['h', 'room']] },
    ]);
    await ensureCounts([id], context);
    expect(querySocial).toHaveBeenLastCalledWith(expect.arrayContaining([{ kinds: [6, 16], '#e': [id] }]), { relays: context.relays });
    expect(getCounts(id, scope).repostCount).toBe(2);
  });

  it('isolates hearts by account, session and approved relays', async () => {
    await likeNote(id, scope, async () => {});
    for (const other of [noteScope('b', ['wss://feed.example'], 2), noteScope(account, ['wss://feed.example'], 3),
      noteScope(account, ['wss://other.example'], 2), noteScope(null, ['wss://feed.example'], 2)]) {
      expect(getCounts(id, other.key).like).toBeUndefined();
    }
  });

  it('still loads the first batch after a failed tap on a saved page, then reuses it', async () => {
    await expect(likeNote(id, scope, async () => { throw Error('offline'); })).rejects.toThrow('offline');
    const query = vi.mocked(querySocial).mockClear().mockResolvedValueOnce(stats);
    await ensureCounts([id], context);
    await ensureCounts([id], context);
    expect(getCounts(id, scope)).toMatchObject({ reactionCount: 12, includesLike: false });
    expect(query).toHaveBeenCalledOnce();
  });
});
