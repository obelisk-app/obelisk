import { beforeEach, describe, expect, it, vi } from 'vitest';
import { invalidateRuntimeCaches } from '@/services/local-data/runtime-caches';
import { followingRoutes } from '@/services/social/following-routes';
import { loadFollowingFeed } from '@/services/social/feed';

const query = vi.hoisted(() => vi.fn());
vi.mock('@/services/social/pool', () => ({ querySocial: query }));
const relays = ['wss://one.example', 'wss://two.example', 'wss://three.example'];
const a = 'a'.repeat(64), b = 'b'.repeat(64);
const list = { pubkey: a, kind: 10002, created_at: 100, id: a, tags: [['r', relays[0], 'write'], ['r', relays[1], 'read'], ['r', 'wss://other.example']] };

beforeEach(() => {
  query.mockReset();
  invalidateRuntimeCaches({ scope: 'account' }, 'account-change');
});

describe('Following relay plan', () => {
  it('groups matching subscriptions and caches results per approved set', async () => {
    query.mockResolvedValue([list]);
    const { signal } = new AbortController();
    const plan = await followingRoutes([a, b, a], relays, signal);
    expect(plan).toEqual([{ authors: [a,b], relays: [relays[0]] }, { authors: [b], relays: relays.slice(1) }]);
    expect(await followingRoutes([a,b], relays, signal)).toEqual(plan);
    expect(query).toHaveBeenCalledTimes(1);
    expect(await followingRoutes([a], relays.slice(1), signal)).toEqual([{ authors: [a], relays: relays.slice(1) }]);
    expect(query).toHaveBeenCalledTimes(2);
  });

  it('falls back on discovery failure and does not publish results after cancellation', async () => {
    const controller = new AbortController();
    query.mockRejectedValue(new Error('offline'));
    expect(await followingRoutes([a,b], relays, controller.signal)).toEqual([{ authors: [a,b], relays }]);
    controller.abort();
    await expect(followingRoutes([a], relays, controller.signal)).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('keeps the responding group when a second group times out', async () => {
    const note = { id: b, pubkey: a, kind: 1, tags: [], created_at: 100, content: 'ok', sig: '' };
    query.mockResolvedValueOnce([list]).mockResolvedValueOnce([note]).mockRejectedValueOnce(new Error('silent'));
    const read = { signal: new AbortController().signal, onBatch: vi.fn() };
    expect(await loadFollowingFeed([a,b], { relays, read })).toEqual([note]);
    expect(read.onBatch).toHaveBeenCalledWith([note]);
    query.mockRejectedValue(new Error('offline'));
    await expect(loadFollowingFeed([a,b], { relays, read })).rejects.toThrow('offline');
  });
});
