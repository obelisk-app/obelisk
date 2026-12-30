import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { finalizeEvent, type Event as NostrEvent } from 'nostr-tools';
import { invalidateRuntimeCaches } from '@/services/local-data/runtime-caches';
import { NOTE_PREVIEW_CACHE_LIMIT } from '@/constants/social/cache';
import { flushFeedCacheWrites, writeFeedCache } from '@/services/social/cache';
import { getCachedNotePreview, loadNotePreview, noteScope, openedSnapshot, rememberReference, rememberVisibleNote, watchNotePreview } from '@/services/social/note-preview';

const query = vi.hoisted(() => vi.fn());
vi.mock('@/services/social/pool', () => ({ querySocial: query }));
const sign = (content: string, tags: string[][] = [], kind = 1, created_at = 1) =>
  finalizeEvent({ content, tags, kind, created_at }, new Uint8Array(32).fill(3));
const scope = noteScope('alice', ['wss://a.example', 'wss://b.example'], 1);
const clear = () => invalidateRuntimeCaches({ scope: 'account' });
const note = sign('one'), other = sign('two');

beforeEach(() => {
  vi.useFakeTimers(); clear(); localStorage.clear();
  query.mockReset().mockResolvedValue([]);
});
afterEach(() => { clear(); vi.useRealTimers(); vi.restoreAllMocks(); });

it('retires work on account invalidation without erasing a newer request', async () => {
  let release!: (events: NostrEvent[]) => void;
  query.mockReturnValueOnce(new Promise<NostrEvent[]>(resolve => { release = resolve; })).mockResolvedValueOnce([note]);
  const first = loadNotePreview(note.id, scope);
  await Promise.resolve();
  clear();
  expect(query.mock.calls[0][1].read.signal.aborted).toBe(true);
  const second = loadNotePreview(note.id, scope);
  expect(loadNotePreview(note.id, scope)).toBe(second);
  release([note]);
  expect(await first).toBeNull();
  expect(await second).toEqual(note);
  expect(query).toHaveBeenCalledTimes(2);
  expect(getCachedNotePreview(note.id, scope)).toEqual(note);
});

it('batches by scope, then retries only missing ids after empty, partial and failed reads', async () => {
  query.mockResolvedValueOnce([note, sign('unrequested')]).mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce([other]);
  const first = loadNotePreview(note.id, scope), next = loadNotePreview(other.id, scope);
  expect(await first).toEqual(note);
  await vi.advanceTimersByTimeAsync(1850);
  expect(await next).toEqual(other);
  expect(query.mock.calls.map(([[filter]]) => filter.ids)).toEqual([[note.id, other.id], [other.id], [other.id]]);
  expect(query.mock.calls.every(([, options]) => options.relays === scope.relays)).toBe(true);
});

it('stops after three reads, remembers a miss briefly and accepts a later visible copy', async () => {
  const lookup = loadNotePreview(note.id, scope);
  await vi.advanceTimersByTimeAsync(2000);
  expect(await lookup).toBeNull();
  expect(await loadNotePreview(note.id, scope)).toBeNull();
  expect(query).toHaveBeenCalledTimes(3);
  await vi.advanceTimersByTimeAsync(30_000);
  expect(getCachedNotePreview(note.id, scope)).toBeUndefined();
  const retry = loadNotePreview(note.id, scope);
  rememberVisibleNote(note, scope);
  expect(await retry).toEqual(note);
  expect(query).toHaveBeenCalledTimes(3);
});

it('stops retrying when the last card goes away', async () => {
  const release = watchNotePreview(note.id, scope, vi.fn());
  const lookup = loadNotePreview(note.id, scope);
  await vi.advanceTimersByTimeAsync(50);
  release();
  await vi.advanceTimersByTimeAsync(5000);
  expect(await lookup).toBeNull();
  expect(query).toHaveBeenCalledOnce();
  expect(getCachedNotePreview(note.id, scope)).toBeUndefined();
});

it('reverifies saved originals offline and isolates accounts and social relay sets', async () => {
  query.mockResolvedValueOnce([note]);
  await loadNotePreview(note.id, scope);
  flushFeedCacheWrites(); clear();
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
  expect(await loadNotePreview(note.id, noteScope('bob', scope.relays, 2))).toBeNull();
  expect(await loadNotePreview(note.id, noteScope('alice', ['wss://c.example'], 2))).toBeNull();
  expect(await loadNotePreview(note.id, noteScope('alice', [...scope.relays].reverse(), 2))).toMatchObject({ sig: note.sig });
  writeFeedCache(scope.relays, scope.page!, [{ ...note, content: 'forged' }]);
  flushFeedCacheWrites(); clear();
  expect(await loadNotePreview(note.id, scope)).toBeNull();
  expect(query).toHaveBeenCalledOnce();
});

it('keeps signed parents found in the feed itself for the next offline visit', async () => {
  rememberVisibleNote(note, scope);
  rememberReference(note, scope);
  rememberReference({ ...other, sig: '' }, scope);
  flushFeedCacheWrites(); clear();
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
  // Only Nostr wire fields survive JSON storage, including the signature.
  const restored = await loadNotePreview(note.id, scope);
  expect(JSON.parse(JSON.stringify(restored))).toEqual(JSON.parse(JSON.stringify(note)));
  expect(await loadNotePreview(other.id, scope)).toBeNull();
  expect(query).not.toHaveBeenCalled();
});

it('reopens recently bookmarked display copies only in their current reader scope', async () => {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
  for (const row of [note, other]) rememberVisibleNote({ ...row, sig: '' }, scope, true);
  expect(openedSnapshot(note.id, scope)?.content).toBe(note.content);
  expect(openedSnapshot(other.id, scope)?.content).toBe(other.content);
  expect(openedSnapshot(note.id, noteScope('bob', scope.relays, 1))).toBeNull();
  expect(openedSnapshot(note.id, noteScope('alice', scope.relays, 2))).toBeNull();
  expect(await loadNotePreview(note.id, scope)).toBeNull();
  rememberReference(note, scope);
  expect(openedSnapshot(note.id, scope)).toBeNull();
  expect(await loadNotePreview(note.id, scope)).toBe(note);
  clear();
  expect(openedSnapshot(other.id, scope)).toBeNull();
});

it('requires signed, nonempty public originals and never accepts a display-only event as an embed', async () => {
  const rows = [sign(''), sign('private', [], 4), sign('group', [['h', 'room']]), { ...note, sig: '' },
    JSON.parse(JSON.stringify({ ...other, content: 'forged' }))];
  query.mockResolvedValue(rows);
  const lookups = rows.map(n => loadNotePreview(n.id, scope));
  await vi.advanceTimersByTimeAsync(2000);
  expect(await Promise.all(lookups)).toEqual(rows.map(() => null));
});

it('selects the newest exact article coordinate and reuses the full event by id', async () => {
  const article = sign('new', [['d', 'trip:1']], 30023, 3);
  const address = `30023:${article.pubkey}:trip:1`;
  query.mockResolvedValueOnce([sign('wrong', [['d', 'trip:2']], 30023, 4), sign('old', [['d', 'trip:1']], 30023), article]);
  expect(await loadNotePreview(address, scope)).toEqual(article);
  expect(await loadNotePreview(article.id, scope)).toEqual(article);
  expect(query).toHaveBeenCalledOnce();
  expect(query.mock.calls[0][0]).toEqual([{ kinds: [30023], authors: [article.pubkey], '#d': ['trip:1'], limit: 1 }]);
});

it('bounds both batches and negative cache entries, retaining recent hits', async () => {
  const id = (n: number) => n.toString(16).padStart(64, '0');
  const pending = Array.from({ length: NOTE_PREVIEW_CACHE_LIMIT }, (_, i) => loadNotePreview(id(i), scope));
  await vi.advanceTimersByTimeAsync(2000); await Promise.all(pending);
  const sizes = query.mock.calls.map(([[f]]) => f.ids.length);
  expect([...new Set(sizes)]).toEqual([40, 20, 10, 4, 2]);
  expect(query.mock.calls.every(([, options]) => options.timeoutMs === 3600)).toBe(true);
  expect(getCachedNotePreview(id(0), scope)).toBeNull();
  rememberVisibleNote(note, scope);
  expect(getCachedNotePreview(id(1), scope)).toBeUndefined();
  expect(getCachedNotePreview(id(0), scope)).toBeNull();
  invalidateRuntimeCaches({ categories: ['channels'] });
  expect(getCachedNotePreview(id(0), scope)).toBeUndefined();
});

it('limits concurrent reads and drops queued batches on account change', async () => {
  query.mockImplementation(() => new Promise(() => {}));
  const jobs = Array.from({ length: 300 }, (_, i) => loadNotePreview(i.toString(16).padStart(64, '0'), scope));
  await Promise.resolve();
  expect(query).toHaveBeenCalledTimes(6);
  clear();
  expect(query.mock.calls.every(([, opts]) => opts.read.signal.aborted)).toBe(true);
  expect((await Promise.all(jobs)).every(row => row === null)).toBe(true);
});
