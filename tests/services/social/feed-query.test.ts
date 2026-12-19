import { afterEach, expect, it, vi } from 'vitest';
import { queryFeedPage } from '@/services/social/feed-query';

function run() {
  vi.useFakeTimers();
  const release = vi.fn();
  const subscribe = vi.fn().mockReturnValue({ release });
  const onBatch = vi.fn();
  const controller = new AbortController();
  const page = queryFeedPage({ subscribe }, [{ kinds: [1] }], ['wss://a.example', 'wss://b.example'], { signal: controller.signal, onBatch });
  return { page, release, controller, onBatch, sub: subscribe.mock.calls[0][0] };
}
afterEach(() => vi.useRealTimers());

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
