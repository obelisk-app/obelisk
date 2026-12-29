import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Event as NostrEvent } from 'nostr-tools';

const mocks = vi.hoisted(() => ({
  searchNotes: vi.fn(),
  searchHashtag: vi.fn(),
  ensureSocialProfiles: vi.fn(),
}));

vi.mock('@/services/social/search', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/services/social/search')>()),
  searchNotes: mocks.searchNotes,
  searchHashtag: mocks.searchHashtag,
}));
vi.mock('@/services/social/profiles', () => ({ ensureSocialProfiles: mocks.ensureSocialProfiles }));
vi.mock('@/hooks/identity/useNostrUserSearch', () => ({
  useNostrUserSearch: () => ({ directHit: null, nip05Hit: null, nostrResults: [], loading: false }),
}));

import { useFeedSearch } from '@/hooks/social/feed/useFeedSearch';

const note = (id: string): NostrEvent => ({ id, pubkey: 'p'.repeat(64), kind: 1, content: `#tag ${id}`, tags: [['t', 'tag']], created_at: 1, sig: '' });

beforeEach(() => {
  vi.useFakeTimers();
  mocks.searchNotes.mockReset().mockResolvedValue([note('n1')]);
  mocks.searchHashtag.mockReset().mockResolvedValue([note('h1')]);
  mocks.ensureSocialProfiles.mockReset();
});
afterEach(() => vi.useRealTimers());

describe('useFeedSearch', () => {
  it('is idle for an empty box', () => {
    const { result } = renderHook(() => useFeedSearch(''));
    expect(result.current.notes).toEqual([]);
    expect(result.current.busy).toBe(false);
    expect(result.current.empty).toBe(false);
  });

  it('searches the seeded query at once and names the authors', async () => {
    const { result } = renderHook(() => useFeedSearch('#nostr'));
    await act(async () => { await Promise.resolve(); });
    expect(mocks.searchHashtag).toHaveBeenCalledWith('nostr', { signal: expect.any(AbortSignal) });
    expect(result.current.notes.map((n) => n.id)).toEqual(['h1']);
    expect(mocks.ensureSocialProfiles).toHaveBeenCalled();
  });

  it('waits for the typing to settle before searching', async () => {
    const { result } = renderHook(() => useFeedSearch(''));
    act(() => result.current.setRaw('bitcoin'));
    expect(mocks.searchNotes).not.toHaveBeenCalled();
    await act(async () => { vi.advanceTimersByTime(300); await Promise.resolve(); });
    expect(mocks.searchNotes).toHaveBeenCalledWith('bitcoin', { signal: expect.any(AbortSignal) });
  });

  it('stops in-flight reads offline, then searches only the current term on reconnect', async () => {
    const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
    try {
      const { result } = renderHook(() => useFeedSearch('#nostr'));
      await act(async () => {});
      const { signal } = mocks.searchHashtag.mock.calls[0][1];
      online.mockReturnValue(false);
      act(() => { window.dispatchEvent(new Event('offline')); });
      expect(signal.aborted).toBe(true);
      expect(result.current.notes[0].id).toBe('h1');
      act(() => result.current.setRaw('bitcoin'));
      await act(async () => { vi.advanceTimersByTime(300); });
      expect(result.current.busy).toBe(false);
      expect(result.current.notes).toEqual([]);
      expect(mocks.searchNotes).not.toHaveBeenCalled();
      online.mockReturnValue(true);
      await act(async () => { window.dispatchEvent(new Event('online')); });
      expect(mocks.searchNotes).toHaveBeenCalledTimes(1);
      expect(result.current.notes[0].id).toBe('n1');
    } finally { online.mockRestore(); }
  });

  it('hands profile opens to the host through one stable handler', () => {
    const onOpenProfile = vi.fn();
    const { result, rerender } = renderHook(() => useFeedSearch('', onOpenProfile));
    const first = result.current.openProfile;
    rerender();
    expect(result.current.openProfile).toBe(first);
    first('p'.repeat(64));
    expect(onOpenProfile).toHaveBeenCalledWith('p'.repeat(64));
  });

  it('ignores a profile open when the host has nowhere to send it', () => {
    const { result } = renderHook(() => useFeedSearch(''));
    expect(() => result.current.openProfile('x')).not.toThrow();
  });
});
