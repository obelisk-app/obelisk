import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { finalizeEvent } from 'nostr-tools';
import { __resetNotePreviewCache } from '@/services/social/note-preview';
import { useNotePreview } from '@/hooks/social/note/useNotePreview';

const query = vi.hoisted(() => vi.fn());
vi.mock('@/services/social/pool', () => ({ querySocial: query }));
const sign = (content: string) => finalizeEvent({ content, tags: [], kind: 1, created_at: 1 }, new Uint8Array(32).fill(8));
const a = sign('first note'), b = sign('second note');

beforeEach(() => { __resetNotePreviewCache(); query.mockReset().mockResolvedValue([]); });
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

it("never shows the previous note's preview for the next id, including the first render", async () => {
  query.mockResolvedValueOnce([a]).mockResolvedValueOnce([b]);
  const seen: [string | null, string | undefined][] = [];
  const { result, rerender } = renderHook(({ id }) => {
    const view = useNotePreview(id);
    seen.push([id, view.note?.content]);
    return view;
  }, { initialProps: { id: a.id as string | null } });
  expect(result.current.loading).toBe(true);
  await waitFor(() => expect(result.current.note).toEqual(a));
  rerender({ id: b.id });
  expect(result.current.loading).toBe(true);
  await waitFor(() => expect(result.current.note).toEqual(b));
  rerender({ id: null });
  expect(result.current.note).toBeNull();
  expect(seen.filter(([id]) => id !== a.id).map(([, text]) => text)).not.toContain(a.content);
  rerender({ id: a.id });
  expect(result.current.note).toEqual(a);
  expect(query).toHaveBeenCalledTimes(2);
});

it('retries a failed lookup on reconnection and updates every subscriber', async () => {
  vi.useFakeTimers();
  const network = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
  const one = renderHook(() => useNotePreview(a.id)), two = renderHook(() => useNotePreview(a.id));
  await act(async () => { await vi.advanceTimersByTimeAsync(2000); });
  expect(one.result.current.retry).toBeDefined();
  act(() => { network.mockReturnValue(false); window.dispatchEvent(new Event('offline')); });
  expect(two.result.current.retry).toBeUndefined();
  query.mockResolvedValueOnce([a]);
  await act(async () => { network.mockReturnValue(true); window.dispatchEvent(new Event('online')); });
  expect(one.result.current.note).toEqual(a);
  expect(two.result.current.note).toEqual(a);
  expect(query).toHaveBeenCalledTimes(4);
});
