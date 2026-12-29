import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Event as NostrEvent } from 'nostr-tools';
import { fakeBridge } from '@tests/support/fake-bridge';
import { bridgeWrapper } from '@tests/support/render-with-bridge';
import { _resetEngagement, recordRepost } from '@/services/social/engagement';
import { noteScope } from '@/services/social/note-preview';

const mocks = vi.hoisted(() => ({
  publishReaction: vi.fn(),
  publishRepost: vi.fn(),
  pushToast: vi.fn(),
}));

vi.mock('@/services/social/publish', () => ({
  publishReaction: mocks.publishReaction,
  publishRepost: mocks.publishRepost,
}));

vi.mock('@/store/feedback/toast', () => ({
  useToastStore: { getState: () => ({ pushToast: mocks.pushToast }) },
}));

import { useNoteEngagement } from '@/hooks/social/note/useNoteEngagement';

const NOTE = { id: 'a'.repeat(64), pubkey: 'b'.repeat(64), kind: 1, content: 'hi', tags: [], created_at: 1, sig: '' } as NostrEvent;
const READER = noteScope('c'.repeat(64), ['wss://feed.example'], 1);

const wrapper = bridgeWrapper(fakeBridge({ myPubkey: READER.account }));

beforeEach(() => {
  mocks.publishReaction.mockReset().mockResolvedValue({});
  mocks.publishRepost.mockReset().mockResolvedValue({});
  mocks.pushToast.mockReset();
  _resetEngagement();
});

afterEach(() => vi.unstubAllGlobals());

describe('useNoteEngagement', () => {
  it('starts from the cached counts and follows live updates', () => {
    const scope = READER.key;
    recordRepost(NOTE.id, scope);
    const { result } = renderHook(() => useNoteEngagement(NOTE, READER), { wrapper });
    expect(result.current.counts.repostCount).toBe(1);
    act(() => recordRepost(NOTE.id, scope));
    expect(result.current.counts.repostCount).toBe(2);
  });

  it('likes once and bumps the count', async () => {
    const { result } = renderHook(() => useNoteEngagement(NOTE, READER), { wrapper });
    await act(() => result.current.react());
    await act(() => result.current.react());
    expect(mocks.publishReaction).toHaveBeenCalledTimes(1);
    expect(result.current.counts.reactionCount).toBe(1);
    expect(result.current.reacted).toBe(true);
  });

  it('reposts once and bumps the count', async () => {
    const { result } = renderHook(() => useNoteEngagement(NOTE, READER), { wrapper });
    await act(() => result.current.repost());
    await act(() => result.current.repost());
    expect(mocks.publishRepost).toHaveBeenCalledTimes(1);
    expect(result.current.counts.repostCount).toBe(1);
    expect(result.current.reposted).toBe(true);
  });

  it('does nothing for a signed-out reader', async () => {
    const { result } = renderHook(() => useNoteEngagement(NOTE, noteScope(null, [], 0)), { wrapper });
    await act(() => result.current.react());
    await act(() => result.current.repost());
    expect(mocks.publishReaction).not.toHaveBeenCalled();
    expect(mocks.publishRepost).not.toHaveBeenCalled();
  });

  it('toasts a failed publish and leaves the action available', async () => {
    mocks.publishReaction.mockRejectedValueOnce(new Error('relay said no'));
    const { result } = renderHook(() => useNoteEngagement(NOTE, READER), { wrapper });
    await act(() => result.current.react());
    expect(mocks.pushToast).toHaveBeenCalledTimes(1);
    expect(result.current.reacted).toBe(false);
    expect(result.current.counts.like).toBeUndefined();
    expect(result.current.counts.reactionCount).toBe(0);
    await act(() => result.current.react());
    expect(result.current.counts.reactionCount).toBe(1);
    expect(mocks.publishReaction).toHaveBeenCalledTimes(2);
  });

  it('shares the pending heart, prevents synchronous double taps and keeps the accepted heart on remount', async () => {
    let resolve!: () => void;
    const published = new Promise<void>(done => { resolve = done; });
    mocks.publishReaction.mockReturnValueOnce(published);
    const a = renderHook(() => useNoteEngagement(NOTE, READER), { wrapper });
    const b = renderHook(() => useNoteEngagement(NOTE, READER), { wrapper });
    const other = renderHook(() => useNoteEngagement({ ...NOTE, id: 'e'.repeat(64) }, READER), { wrapper });
    act(() => { void a.result.current.react(); void b.result.current.react(); });
    expect(mocks.publishReaction).toHaveBeenCalledTimes(1);
    expect(b.result.current).toMatchObject({ reacted: true, reposting: false, counts: { reactionCount: 1, like: 'pending' } });
    expect(other.result.current.reacted).toBe(false);
    a.unmount();
    await act(async () => { resolve(); await published; });
    expect(b.result.current).toMatchObject({ reacted: true, counts: { reactionCount: 1, like: 'sent' } });
    b.unmount();
    const remount = renderHook(() => useNoteEngagement(NOTE, READER), { wrapper });
    expect(remount.result.current.reacted).toBe(true);
    expect(mocks.pushToast).not.toHaveBeenCalled();
  });

  it('copies an Obelisk link when there is no share sheet', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    const { result } = renderHook(() => useNoteEngagement(NOTE, READER), { wrapper });
    await act(() => result.current.share());
    expect(writeText).toHaveBeenCalledTimes(1);
    expect(String(writeText.mock.calls[0][0])).toContain('/notes/');
    expect(mocks.pushToast).toHaveBeenCalledTimes(1);
  });
});
