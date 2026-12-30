import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { finalizeEvent, type Event as NostrEvent } from 'nostr-tools';
import { useThreadReplies } from '@/hooks/social/note/useThreadReplies';
import { noteScope } from '@/services/social/note-preview';
import { querySocial } from '@/services/social/pool';

vi.mock('@/services/social/pool', () => ({ querySocial: vi.fn() }));
const query = vi.mocked(querySocial);
const signed = (tags: string[][], n: number) => finalizeEvent({ kind: 1, tags, content: `Reply ${n}`, created_at: n }, new Uint8Array(32).fill(13));
const root = signed([], 1);
const tags = [['e', root.id, '', 'root']];
const first = signed(tags, 2);
const child = signed([...tags, ['e', first.id, '', 'reply']], 3);
const relay = 'wss://feed.example';
const scope = noteScope(root.pubkey, [relay], 5);
const visible = new Set<string>();
const render = (online = true) => renderHook(props => useThreadReplies(root, props.scope, props.online, props.hidden),
  { initialProps: { scope, online, hidden: visible } });

beforeEach(() => query.mockReset().mockResolvedValue([]));
afterEach(() => vi.useRealTimers());

describe('useThreadReplies', () => {
  it('does no read offline, then rejoins on reconnect and keeps approved results while disconnected', async () => {
    query.mockResolvedValue([first]);
    const { result, rerender } = render(false);
    expect(query).not.toHaveBeenCalled();
    expect(result.current).toMatchObject({ offline: true, empty: false });
    rerender({ scope, online: true, hidden: visible });
    await waitFor(() => expect(result.current.busy).toBe(false));
    rerender({ scope, online: false, hidden: visible });
    expect(result.current.replies).toEqual([first]);
    expect(result.current.offline).toBe(true);
  });

  it('cancels pending pages and isolates accounts, generations and social relay selections', async () => {
    let release!: (notes: NostrEvent[]) => void;
    query.mockReturnValueOnce(new Promise(resolve => { release = resolve; }));
    const { result, rerender } = render();
    const signal = query.mock.calls[0][1]?.read?.signal;
    const stale = result.current.addReply;
    for (const next of [noteScope('x', [relay], 5), noteScope('x', [relay], 6), noteScope('x', ['wss://other.example'], 6)]) {
      query.mockResolvedValue([child, first]);
      rerender({ scope: next, online: true, hidden: visible });
      expect(result.current.rows).toEqual([]);
      await waitFor(() => expect(result.current.busy).toBe(false));
      expect(result.current.rows).toHaveLength(1);
      act(() => result.current.toggle(first.id));
      expect(result.current.rows).toHaveLength(2);
    }
    expect(signal?.aborted).toBe(true);
    const delayed = signed(tags, 4);
    await act(async () => { release([delayed]); stale(delayed); result.current.addReply(delayed); });
    expect(result.current.replies).toEqual([first]);
  });

  it('retries a single failed selector, ignoring late copies of a removed branch', async () => {
    query.mockImplementationOnce(async (_, options) => {
      options?.read?.onPartial?.([relay], []);
      return [child, first];
    });
    const { result } = render();
    await waitFor(() => expect(result.current.retry).toBe(true));
    expect(result.current.replies).toEqual([first]);
    query.mockResolvedValue([child, first]);
    act(() => { result.current.removeReply(first.id); result.current.retryRead(); });
    await waitFor(() => expect(result.current.busy).toBe(false));
    expect(query).toHaveBeenCalledTimes(3);
    expect(query.mock.calls[2][0][0]['#e']).toEqual([root.id]);
    expect(result.current.rows).toHaveLength(0);
    expect(result.current.empty).toBe(true);
  });

  it('hides muted branches and expands 24 rows at a time without another request', async () => {
    query.mockResolvedValue([child, first, ...Array.from({ length: 29 }, (_, n) => signed(tags, n + 3))]);
    const { result, rerender } = render();
    await waitFor(() => expect(result.current.busy).toBe(false));
    expect(result.current.rows).toHaveLength(24);
    act(() => result.current.loadMore());
    expect(result.current.rows).toHaveLength(30);
    act(() => { result.current.toggle(first.id); result.current.changeOrder('oldest'); });
    expect(result.current.rows.map(row => row.note).slice(0, 2)).toEqual([first, child]);
    rerender({ scope, online: true, hidden: new Set([first.pubkey]) });
    expect(result.current.rows).toHaveLength(0);
    expect(query).toHaveBeenCalledTimes(2);
  });

  it('removes an expiring reply without requiring a gesture or another network read', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(5000);
    const temporary = signed([...tags, ['expiration', '8']], 2);
    query.mockResolvedValue([temporary]);
    const { result } = render();
    await act(async () => {});
    expect(result.current.replies).toEqual([temporary]);
    await act(async () => vi.advanceTimersByTimeAsync(3000));
    expect(result.current.replies).toEqual([]);
  });
});
