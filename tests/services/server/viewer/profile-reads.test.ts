// @vitest-environment node
import { afterEach, expect, it, vi } from 'vitest';
import { profileEvents } from '@/services/server/viewer/profile-reads';
import { GET } from '@/app/api/profile-counts/route';

const mocks = vi.hoisted(() => ({ subscribe: vi.fn(), count: vi.fn(), close: vi.fn() }));
vi.mock('nostr-tools', async orig => ({ ...await orig<object>(), SimplePool: class {
  subscribe = mocks.subscribe;
  async ensureRelay() { return { count: mocks.count }; }
  destroy() {}
} }));
const key = 'a'.repeat(64);
const request = (pk: string) => GET(new Request(`https://example.org/api/profile-counts?pubkey=${pk}`));
afterEach(() => { vi.useRealTimers(); vi.clearAllMocks(); });

it('reuses a verified partial page without waiting for silent relays', async () => {
  vi.useFakeTimers();
  mocks.subscribe.mockReturnValue({ close: mocks.close });
  const filter = { kinds: [1], authors: [key] };
  const page = profileEvents(filter);
  const callbacks = mocks.subscribe.mock.calls[0][2];
  callbacks.onevent({ kind: 1, pubkey: 'other' });
  callbacks.onevent({ kind: 1, pubkey: key });
  await vi.advanceTimersByTimeAsync(251);
  expect(await page).toEqual([{ kind: 1, pubkey: key }]);
  expect(await profileEvents(filter)).toEqual(await page);
  expect(mocks.subscribe).toHaveBeenCalledOnce();
  expect(mocks.close).toHaveBeenCalledOnce();
  expect(mocks.count).not.toHaveBeenCalled();
});

it('counts distinct p tags on the newest contact list and never sums overlapping relay estimates', async () => {
  expect((await request('invalid')).status).toBe(400);
  expect(mocks.subscribe).not.toHaveBeenCalled();
  mocks.subscribe.mockImplementation((_urls, _filter, cb) => {
    cb.onevent({ kind: 3, pubkey: key, created_at: 1, tags: [] });
    cb.onevent({ kind: 3, pubkey: key, created_at: 2, tags: [['p', key], ['p', key.toUpperCase()], ['p', 'invalid'], ['r', key]] });
    cb.oneose();
    return { close: mocks.close };
  });
  mocks.count.mockResolvedValueOnce(136).mockResolvedValueOnce(184);
  const responses = await Promise.all([request(key), request(key)]);
  for (const response of responses) expect(await response.json()).toEqual({ following: 1, followers: 184 });
  expect(mocks.count).toHaveBeenCalledTimes(2);
  expect(mocks.count).toHaveBeenCalledWith([{ kinds: [3], '#p': [key] }], {});
});

it('does not cache an outage as zero followers', async () => {
  mocks.subscribe.mockImplementation((_urls, _filter, cb) => { cb.oneose(); return { close: mocks.close }; });
  mocks.count.mockRejectedValue(new Error('offline'));
  const response = await request('c'.repeat(64));
  expect(await response.json()).toEqual({ following: null, followers: null });
  expect(response.headers.get('cache-control')).toBe('no-store');
});
