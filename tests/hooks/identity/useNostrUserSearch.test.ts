import { afterEach, describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor, act } from '@testing-library/react';
import { nip19 } from 'nostr-tools';
import { useNostrUserSearch } from '@/hooks/identity/useNostrUserSearch';
import { fakeBridge } from '@tests/support/fake-bridge';
import { bridgeWrapper } from '@tests/support/render-with-bridge';
import { userMetadataFixture } from '@tests/support/mocks/nostr-bridge';

const query = vi.hoisted(() => vi.fn());
vi.mock('@/services/social/pool', () => ({ querySocial: query }));

beforeEach(() => {
  query.mockReset().mockResolvedValue([]);
  vi.stubGlobal('fetch', vi.fn());
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** The hook's SEARCH_DEBOUNCE_MS; the debounce tests fire it explicitly. */
const SEARCH_DEBOUNCE_MS = 250;

describe('useNostrUserSearch', () => {
  it.each(['npub', 'nprofile'] as const)('decodes a %s identity without a name search', (format) => {
    const hex = 'a'.repeat(64);
    const identity = format === 'npub' ? nip19.npubEncode(hex) : nip19.nprofileEncode({ pubkey: hex, relays: [] });
    const { result } = renderHook(() => useNostrUserSearch(identity));
    expect(result.current.directHit?.pubkey).toBe(hex);
    expect(query).not.toHaveBeenCalled();
  });

  it('decodes a 64-hex pubkey as a directHit (no NIP-50 fired)', async () => {
    const hex = 'a'.repeat(64);
    const { result } = renderHook(() => useNostrUserSearch(hex));
    await waitFor(() => expect(result.current.directHit?.pubkey).toBe(hex));
    // When directHit is set, NIP-50 search is disabled.
    expect(query).not.toHaveBeenCalled();
  });

  it('searches only public profile events across the indexes', async () => {
    renderHook(() => useNostrUserSearch('alice'));
    await waitFor(() => {
      const calls = query.mock.calls;
      const last = calls.at(-1);
      expect(last?.[0]).toEqual([{ kinds: [0], search: 'alice', limit: 40 }]);
      expect(last?.[1].relays).toContain('wss://relay.nostr.band');
    });
  });

  it('debounces input changes', async () => {
    // The debounce is a real 250 ms timer; polling for it with a 1 s ceiling
    // lost the race under CPU contention. Own the clock instead.
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const { rerender } = renderHook(({ q }: { q: string }) => useNostrUserSearch(q), {
      initialProps: { q: 'a' },
    });
    rerender({ q: 'al' });
    rerender({ q: 'ali' });
    const hasAli = () => query.mock.calls.some(
      (c) => Array.isArray(c[0]) && (c[0] as Array<{ search?: string }>)[0]?.search === 'ali',
    );
    // Right after typing, debounced query is still the initial value (or empty),
    // so no query has been sent for `ali`.
    expect(hasAli()).toBe(false);
    await act(async () => { await vi.advanceTimersByTimeAsync(SEARCH_DEBOUNCE_MS - 1); });
    expect(hasAli()).toBe(false);
    await act(async () => { await vi.advanceTimersByTimeAsync(1); });
    expect(hasAli()).toBe(true);
  });

  it('deduplicates profile events by pubkey', async () => {
    const ev = (pk: string, name: string) => ({
      id: name,
      pubkey: pk,
      kind: 0,
      created_at: 1,
      tags: [],
      sig: 'sig',
      content: JSON.stringify({ name, picture: 'p' }),
    });
    const events = [
      ev('b'.repeat(64), 'Alice'),
      ev('b'.repeat(64), 'Alice (dup)'),
      ev('c'.repeat(64), 'Alice B'),
      ev('d'.repeat(64), 'Unrelated result from a relay ignoring search'),
    ];
    query.mockResolvedValue(events);
    const { result } = renderHook(() => useNostrUserSearch('alice'));
    await waitFor(() => {
      expect(result.current.nostrResults).toHaveLength(2);
      expect(result.current.nostrResults[0].displayName).toBe('Alice');
      expect(result.current.nostrResults[0].picture).toBe('p');
    });
  });

  it('matches an alias and a name with accents while rejecting unrelated results', async () => {
    const profile = { name: 'maria', display_name: 'María López', nip05: 'mar@example.org' };
    query.mockResolvedValue([profile, { ...profile, display_name: 'Someone else' }, { ...profile, name: 'another' }]
      .map((data, i) => ({ id: String(i), kind: 0, pubkey: String(i).repeat(64), created_at: 1, content: JSON.stringify(data) })));
    const { result } = renderHook(() => useNostrUserSearch('maria lopez'));
    await waitFor(() => expect(result.current.nostrResults.map(row => row.pubkey)).toEqual(['0'.repeat(64), '2'.repeat(64)]));
  });

  it('cancels both transports on account change even if the typed query is the same', async () => {
    query.mockReturnValue(new Promise(() => {}));
    global.fetch = vi.fn().mockReturnValue(new Promise(() => {}));
    const bridge = fakeBridge({ myPubkey: 'a'.repeat(64) });
    const { result } = renderHook(() => useNostrUserSearch('ana@example.org'), { wrapper: bridgeWrapper(bridge) });
    const first = query.mock.calls.at(-1)![1].read;
    const lookup = vi.mocked(global.fetch).mock.calls.at(-1)![1]!.signal!;
    act(() => first.onBatch([{ id: 'u', kind: 0, pubkey: 'c'.repeat(64), content: '{"nip05":"ana@example.org"}' }]));
    expect(result.current.nostrResults).toHaveLength(1);
    act(() => bridge.stores.myPubkey.set('b'.repeat(64)));
    expect(first.signal.aborted).toBe(true);
    expect(lookup.aborted).toBe(true);
    expect(result.current.nostrResults).toEqual([]);
  });

  it('shows local addresses offline and resumes global lookup on reconnection', async () => {
    const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    try {
      const key = 'd'.repeat(64);
      const bridge = fakeBridge({ userMetadata: { [key]: userMetadataFixture({ name: 'Alicia', nip05: 'ali@example.org' }) } });
      const { result } = renderHook(() => useNostrUserSearch('ali@example.org'), { wrapper: bridgeWrapper(bridge) });
      expect(result.current.nostrResults[0]).toMatchObject({ pubkey: key, nip05: 'ali@example.org' });
      expect(result.current.loading).toBe(false);
      expect(global.fetch).not.toHaveBeenCalled();
      expect(query).not.toHaveBeenCalled();
      online.mockReturnValue(true);
      await act(async () => { window.dispatchEvent(new Event('online')); });
      expect(query).toHaveBeenCalledTimes(1);
      expect(global.fetch).toHaveBeenCalledTimes(1);
    } finally { online.mockRestore(); }
  });

  it('streams more than ten matches and cancels a stale search while the next name is being typed', async () => {
    query.mockReturnValue(new Promise(() => {}));
    const { result, rerender } = renderHook((q: string) => useNostrUserSearch(q), { initialProps: 'ana' });
    const { read } = query.mock.calls[0][1];
    const matches = Array.from({ length: 42 }, (_, i) => ({
      id: String(i), pubkey: i.toString(16).padStart(64, '0'), kind: 0, created_at: 1, tags: [],
      content: JSON.stringify({ display_name: `Ana ${i}`, picture: 'https://img.example/a', nip05: `ana${i}@example.com` }),
    }));
    act(() => read.onBatch(matches));
    expect(result.current.nostrResults).toHaveLength(42);
    expect(result.current.nostrResults[41]).toMatchObject({ displayName: 'Ana 41', picture: 'https://img.example/a', nip05: 'ana41@example.com' });
    rerender('bob');
    expect(read.signal.aborted).toBe(true);
    act(() => read.onBatch(matches));
    expect(result.current.nostrResults).toEqual([]);
  });

  it.each(['nsec1do-not-search', 'ncryptsec1do-not-search', 'nostr:npub1partial'])('keeps private and partial identifiers out of search: %s', (text) => {
    renderHook(() => useNostrUserSearch(text));
    expect(query).not.toHaveBeenCalled();
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('resolves NIP-05 identifiers via .well-known/nostr.json', async () => {
    const pk = 'd'.repeat(64);
    query.mockResolvedValue([{ id: 'ana', kind: 0, pubkey: pk, created_at: 1, tags: [],
      content: JSON.stringify({ display_name: 'Alice', picture: 'https://img.example/p', nip05: 'different@example.com' }) }]);
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ names: { alice: pk } }),
    });
    const { result } = renderHook(() => useNostrUserSearch('alice@example.com'));
    await waitFor(() => {
      expect(result.current.nip05Hit?.pubkey).toBe(pk);
      expect(result.current.nip05Hit?.nip05).toBe('alice@example.com');
      expect(result.current.nip05Hit?.picture).toBe('https://img.example/p');
      expect(result.current.nostrResults).toHaveLength(0);
    });
    expect(global.fetch).toHaveBeenCalledWith(
      expect.stringContaining('https://example.com/.well-known/nostr.json?name=alice'),
      expect.objectContaining({ mode: 'cors' }),
    );
  });

  it('never shows the previous NIP-05 hit once the query has moved to another identifier', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const alice = 'd'.repeat(64);
    global.fetch = vi.fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ names: { alice } }) })
      // bob's lookup never answers, so any hit seen while it runs is stale
      .mockReturnValueOnce(new Promise(() => {}));
    const seen: (string | null)[] = [];
    const { result, rerender } = renderHook(({ q }: { q: string }) => {
      const out = useNostrUserSearch(q);
      seen.push(out.nip05Hit?.pubkey ?? null);
      return out;
    }, { initialProps: { q: 'alice@example.com' } });
    await act(async () => { await vi.advanceTimersByTimeAsync(SEARCH_DEBOUNCE_MS + 1); });
    expect(result.current.nip05Hit?.pubkey).toBe(alice);

    rerender({ q: 'bob@example.com' });
    expect(result.current.nip05Hit).toBeNull();
    seen.length = 0;
    await act(async () => { await vi.advanceTimersByTimeAsync(SEARCH_DEBOUNCE_MS + 1); });
    expect(seen.length).toBeGreaterThan(0);
    expect(seen.every((pk) => pk === null)).toBe(true);
    expect(result.current.loading).toBe(true);
  });

  it('returns no results for an empty / too-short query', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const { result } = renderHook(() => useNostrUserSearch(''));
    // Past the debounce, so "no results" is the settled answer and not a
    // snapshot taken before the hook had a chance to produce any.
    await act(async () => { await vi.advanceTimersByTimeAsync(SEARCH_DEBOUNCE_MS + 1); });
    expect(result.current.directHit).toBeNull();
    expect(result.current.nip05Hit).toBeNull();
    expect(result.current.nostrResults).toEqual([]);
  });

  it('does not expose a previous direct hit while the new query is debouncing', () => {
    const { result, rerender } = renderHook(({ q }) => useNostrUserSearch(q), {
      initialProps: { q: 'a'.repeat(64) },
    });
    expect(result.current.directHit?.pubkey).toBe('a'.repeat(64));
    rerender({ q: 'bob' });
    expect(result.current.directHit).toBeNull();
  });

  it('discards non-text profile fields before they reach search rows', async () => {
    query.mockResolvedValue([{
      kind: 0, pubkey: 'a'.repeat(64), created_at: 1,
      content: JSON.stringify({ displayName: { bad: true }, name: 'Alice', picture: [], nip05: 12 }),
    }]);
    const { result } = renderHook(() => useNostrUserSearch('alice'));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.nostrResults).toEqual([{
      pubkey: 'a'.repeat(64), displayName: 'Alice', picture: null, nip05: null,
    }]);
  });

  it('uses the newest profile event for a person regardless of relay delivery order', async () => {
    query.mockResolvedValue([
      { id: 'new', kind: 0, pubkey: 'a'.repeat(64), created_at: 2, content: '{"name":"Current"}' },
      { id: 'old', kind: 0, pubkey: 'a'.repeat(64), created_at: 1, content: '{"name":"Old"}' },
    ]);
    const { result } = renderHook(() => useNostrUserSearch('current'));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.nostrResults).toHaveLength(1);
    expect(result.current.nostrResults[0].displayName).toBe('Current');
  });

});
