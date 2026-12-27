import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { finalizeEvent, generateSecretKey, getPublicKey, type Event as NostrEvent, type Filter } from 'nostr-tools';
import { KIND_RELAY_LIST, KIND_TEXT_NOTE } from '@/constants/nostr/nip-kinds';
import { invalidateRuntimeCaches } from '@/services/local-data/runtime-caches';
import { loadFollowingFeed } from '@/services/social/feed';
import type { FeedRead } from '@/services/social/feed-query';

const query = vi.hoisted(() => vi.fn());
vi.mock('@/services/social/pool', () => ({ querySocial: query }));

const reader = 'wss://reader.example';
const writer = 'wss://writer.example';
const relays = [reader, writer];
const keys = Array.from({ length: 5 }, () => generateSecretKey());
const authors = keys.map(k => getPublicKey(k));
const large = [...Array.from({ length: 995 }, (_, i) => i.toString(16).padStart(64, '0')), ...authors];
function list(i: number, url: string, marker = 'write', time = 51) {
  return finalizeEvent({ kind: KIND_RELAY_LIST, created_at: time, content: '', tags: [['r', url, marker]] }, keys[i]);
}
function note(i: number) {
  return finalizeEvent({ kind: KIND_TEXT_NOTE, created_at: 50, content: `note ${i}`, tags: [] }, keys[i]);
}
const first = note(0);
const last = note(4);
function options() {
  return { relays, until: 50, read: { signal: new AbortController().signal, account: authors[0], onPartial: vi.fn(), onBatch: vi.fn() } };
}
function rejected(_filters: Filter[], { read }: { read: FeedRead }) {
  read.onPartial?.([writer], [writer]);
  return Promise.resolve([first]);
}
beforeEach(() => { query.mockReset(); invalidateRuntimeCaches({ scope: 'account' }); });
afterEach(() => vi.useRealTimers());

it('batches 1,000 follows on approved sources, and only queries a verified write destination with the original cursor', async () => {
  const opts = options();
  const forged = JSON.parse(JSON.stringify(list(2, writer))) as NostrEvent;
  forged.content = 'changed';
  const lookup = [list(0, writer, 'read'), list(1, 'wss://other.example'), forged, list(3, writer), list(3, reader, 'write', 52), list(4, writer + '/', '')];
  query.mockImplementationOnce(rejected).mockImplementation(async ([filter], { relays: sources }) => {
    if (filter.kinds.includes(KIND_RELAY_LIST)) {
      expect(opts.read.onBatch).toHaveBeenCalledWith([first]);
      expect(sources).toEqual([reader]);
      expect(filter.authors).toHaveLength(250);
      return lookup;
    }
    return [last, first, last, note(1)];
  });
  const page = await loadFollowingFeed(large, opts);
  expect(query).toHaveBeenCalledTimes(6);
  expect(query.mock.calls[5][0][0]).toMatchObject({ authors: [authors[4]], until: 50 });
  expect(query.mock.calls[5][1].relays).toEqual([writer]);
  expect(page.map(n => n.id)).toEqual([...new Set(page.map(n => n.id))].sort());
  expect(page).toContainEqual(last);
  expect(opts.read.onPartial).toHaveBeenCalledOnce();
});

it('expires hints independently of negative results, and isolates accounts, changed relay sets and cache clears', async () => {
  vi.useFakeTimers();
  let discoveries = 0;
  const opts = options();
  query.mockImplementation(async (filters, config) => {
    if (filters[0].kinds.includes(KIND_RELAY_LIST)) {
      discoveries++;
      return filters[0].authors.map((pk: string) => list(authors.indexOf(pk), pk === authors[4] ? writer : reader));
    }
    return config.relays.length > 1 ? rejected(filters, config) : [last];
  });
  const run = () => loadFollowingFeed(authors, opts);
  await run(); await run(); expect(discoveries).toBe(1);
  vi.advanceTimersByTime(900_000); await run(); expect(discoveries).toBe(2);
  opts.read.account = authors[1]; await run(); expect(discoveries).toBe(3);
  opts.relays = ['wss://next.example', writer]; await run(); expect(discoveries).toBe(4);
  invalidateRuntimeCaches({ scope: 'account' }); await run(); expect(discoveries).toBe(5);
});

it('rechecks a missing list after a minute while retaining verified hints', async () => {
  vi.useFakeTimers();
  const opts = options();
  const lookups: string[][] = [];
  const retries: string[][] = [];
  query.mockImplementation(async ([filter], config) => {
    if (filter.kinds.includes(KIND_RELAY_LIST)) {
      lookups.push(filter.authors);
      return lookups.length === 1 ? [list(0, reader), list(1, writer)] : [list(2, writer)];
    }
    if (config.relays.length > 1) return rejected([filter], config);
    retries.push(filter.authors);
    return [];
  });
  const run = () => loadFollowingFeed(authors.slice(0, 3), opts);
  await run();
  vi.advanceTimersByTime(59_999);
  await run();
  expect(lookups).toEqual([authors.slice(0, 3)]);
  vi.advanceTimersByTime(1);
  await run();
  expect(lookups[1]).toEqual([authors[2]]);
  expect(retries).toEqual([[authors[1]], [authors[1]], [authors[1], authors[2]]]);
});

it('does no extra reads on full success, quotas, timeouts or denied access', async () => {
  query.mockResolvedValueOnce([first]).mockImplementationOnce((_f, { read }) => { read.onPartial([writer], []); return Promise.resolve([first]); });
  await loadFollowingFeed(authors, options());
  await loadFollowingFeed(authors, options());
  expect(query).toHaveBeenCalledTimes(2);
});

it('drops late discovery on abort and never sends a follow-up to a previous account', async () => {
  const abort = new AbortController();
  query.mockImplementationOnce(rejected).mockImplementationOnce(async () => { abort.abort(); return [list(4, writer)]; });
  const opts = options(); opts.read.signal = abort.signal;
  await expect(loadFollowingFeed(authors, opts)).rejects.toMatchObject({ name: 'AbortError' });
  expect(query).toHaveBeenCalledTimes(2);
});
