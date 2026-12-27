import { afterEach, expect, it, vi } from 'vitest';
import { queryFeedPage } from '@/services/social/feed-query';

function run() {
  vi.useFakeTimers();
  const release = vi.fn();
  const subscribe = vi.fn().mockReturnValue({ release });
  const onBatch = vi.fn();
  const onPartial = vi.fn();
  const controller = new AbortController();
  const page = queryFeedPage({ subscribe }, [{ kinds: [1] }], ['wss://a.example', 'wss://b.example'], { signal: controller.signal, onBatch, onPartial });
  return { page, release, controller, onBatch, onPartial, sub: subscribe.mock.calls[0][0] };
}
afterEach(() => vi.useRealTimers());

it.each(['rate-limited: too many filters', 'auth-required: key', 'restricted: filter', 'invalid: authorization required', 'invalid: unsupported filter', 'invalid: too many authors'])('keeps a partial page and distinguishes %s', async reason => {
  const { page, sub, onPartial, release } = run();
  sub.onEose('wss://a.example/');
  sub.onEose('wss://b.example/');
  sub.onRelayClosed('wss://b.example/', reason);
  sub.onClosed('wss://b.example/', 'hub: terminal');
  expect(await page).toEqual([]);
  expect(onPartial).toHaveBeenCalledExactlyOnceWith(['wss://b.example'], reason === 'invalid: too many authors' ? ['wss://b.example'] : []);
  expect(release).toHaveBeenCalledOnce();
});

it('keeps a fast answer when another relay goes silent', async () => {
  const { page, sub, onPartial } = run();
  sub.onEvent({ kind: 1, id: 'a' });
  sub.onEose('wss://a.example');
  await vi.advanceTimersByTimeAsync(6001);
  expect(await page).toEqual([{ kind: 1, id: 'a' }]);
  expect(onPartial).toHaveBeenCalledWith(['wss://b.example'], []);
});

it('renders matching rows before slow EOSE, dedupes across relays and releases the read', async () => {
  const { page, release, onBatch, sub } = run();
  const event = { id: 'first', kind: 1 };
  sub.onEvent(event);
  sub.onEvent(event);
  sub.onEvent({ id: 'irrelevant', kind: 3 });
  vi.advanceTimersByTime(61);
  expect(onBatch).toHaveBeenCalledWith([event]);
  expect(release).not.toHaveBeenCalled();
  sub.onEose('wss://a.example/');
  sub.onClosed('wss://b.example/');
  expect(await page).toEqual([event]);
  expect(release).toHaveBeenCalledOnce();
});

it('distinguishes silence from a confirmed empty feed', async () => {
  const { page } = run();
  vi.advanceTimersByTime(6000);
  await expect(page).rejects.toThrow(/No feed relay/);
  const empty = run();
  empty.sub.onEose('wss://a.example');
  empty.sub.onEose('wss://b.example');
  expect(await empty.page).toEqual([]);
});

it('drops buffered rows and releases the read on abort', async () => {
  const { page, release, controller, sub, onBatch } = run();
  sub.onEvent({ id: 'old', kind: 1 });
  controller.abort();
  vi.runAllTimers();
  await expect(page).rejects.toMatchObject({ name: 'AbortError' });
  expect(release).toHaveBeenCalledOnce();
  expect(onBatch).not.toHaveBeenCalled();
});
