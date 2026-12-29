import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { finalizeEvent, type Event as NostrEvent } from 'nostr-tools';
import { useModerationStore } from '@/store/moderation';
import { __resetNotePreviewCache } from '@/services/social/note-preview';
import { useRepostCard } from '@/hooks/social/note/useRepostCard';

const query = vi.hoisted(() => vi.fn());
vi.mock('@/services/social/pool', () => ({ querySocial: query }));
const signed = (content: string, kind = 1, tags: string[][] = []) =>
  finalizeEvent({ content, kind, tags, created_at: 1 }, new Uint8Array(32).fill(7));
const original = signed('The original');
const wrapper = (target: NostrEvent, embed = false) => signed(embed ? JSON.stringify(target) : '', 16,
  [['e', target.id, 'wss://unapproved.example'], ['k', String(target.kind)]]);
const click = () => ({ target: document.createElement('div') }) as never;

beforeEach(() => { __resetNotePreviewCache(); query.mockReset().mockResolvedValue([]); });
afterEach(() => { vi.useRealTimers(); });

describe('useRepostCard', () => {
  it('lists the row author first, then the other reposters', () => {
    const note = wrapper(original, true);
    const { result } = renderHook(() => useRepostCard({ note, reposters: ['bob', note.pubkey] }));
    expect(result.current.everyone).toEqual([note.pubkey, 'bob']);
  });

  it('opens a verified embed without an additional request', () => {
    const onOpenNote = vi.fn();
    const note = wrapper(original, true);
    renderHook(() => useRepostCard({ note, onOpenNote })).result.current.openReposted!(click());
    expect(onOpenNote).toHaveBeenCalledWith(original.id);
    expect(query).not.toHaveBeenCalled();
  });

  it('preserves the kind and signature of a recovered generic repost and follows a bounded chain', async () => {
    const article = signed('Full article', 30023, [['d', 'article']]);
    const nested = wrapper(article);
    const note = wrapper(nested);
    query.mockResolvedValueOnce([nested]).mockResolvedValueOnce([article]);
    const { result } = renderHook(() => useRepostCard({ note, onOpenNote: vi.fn() }));
    expect(result.current.openReposted).toBeUndefined();
    await waitFor(() => expect(result.current.inner).toEqual(article));
    expect(query).toHaveBeenCalledTimes(2);
    expect(query.mock.calls[0][1].relays).not.toContain('wss://unapproved.example');
  });

  it('never enables the wrapper for a missing note, then retries in place', async () => {
    vi.useFakeTimers();
    const note = wrapper(original);
    const { result } = renderHook(() => useRepostCard({ note, onOpenNote: vi.fn() }));
    await act(async () => { await vi.advanceTimersByTimeAsync(2000); });
    expect(query).toHaveBeenCalledTimes(3);
    expect(result.current.openReposted).toBeUndefined();
    query.mockResolvedValueOnce([original]);
    await act(async () => { result.current.retry?.(); });
    expect(result.current.inner?.id).toBe(original.id);
    expect(result.current.openReposted).toBeDefined();
  });

  it('has no row click without a destination and hides a muted original', () => {
    const note = wrapper(original, true);
    expect(renderHook(() => useRepostCard({ note })).result.current.openReposted).toBeUndefined();
    const { result } = renderHook(() => useRepostCard({ note, onOpenNote: vi.fn() }));
    act(() => useModerationStore.setState({ mutedPubkeys: [original.pubkey] }));
    expect(result.current.inner).toBeNull();
    expect(result.current.openReposted).toBeUndefined();
    act(() => useModerationStore.setState({ mutedPubkeys: [] }));
  });
});
