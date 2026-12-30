import '@tests/support/game-engines';
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useGameLoad } from '@/hooks/games/table/useGameLoad';
import { useChannelGamesSubscription } from '@/hooks/games/channel/useChannelGames';
import { useGamesStore } from '@/store/games';
import { readTable } from '@/services/games/confirm-table';
import { subscribeChannelGames } from '@/services/games/transport';
import { replayLog } from '@/lib/games/session/session-replay';
import { bridgeWrapper } from '@tests/support/render-with-bridge';
import { fakeBridge } from '@tests/support/fake-bridge';

vi.mock('@/services/games/confirm-table', () => ({ readTable: vi.fn() }));
vi.mock('@/services/games/transport', () => ({ subscribeChannelGames: vi.fn() }));

const me = 'a'.repeat(64), peer = 'b'.repeat(64), id = 'c'.repeat(64), relay = 'wss://one.invalid';
const base = { gameId: id, pubkey: me, channelId: 'plaza', createdAt: 100 };
function session(game: string, turnTimeoutS = 0) {
  return replayLog([
    { ...base, id, op: 'create', game, turnTimeoutS, opts: {} },
    { ...base, id: 'd'.repeat(64), op: 'join', pubkey: peer },
    { ...base, id: 'e'.repeat(64), op: 'start', seats: [{ id: me, by: me }, { id: peer, by: peer }] },
  ])!;
}
afterEach(() => { vi.resetAllMocks(); useGamesStore.getState().reset(); });

describe('opening a table', () => {
  it.each([['stacker', 0], ['chain-reaction', 45]] as const)('does not remount %s or run its clock from an earlier connection', async (game, timeout) => {
    const table = session(game, timeout);
    const b = fakeBridge({ myPubkey: me, currentRelayUrl: relay });
    const read = vi.mocked(readTable).mockResolvedValueOnce(table).mockResolvedValueOnce(null).mockResolvedValueOnce(table);
    const { result } = renderHook(() => useGameLoad(id, table, me), { wrapper: bridgeWrapper(b) });
    expect(result.current.session).toBeNull();
    await waitFor(() => expect(result.current.session).toBe(table));
    act(() => b.stores.connectionState.set('Disconnected'));
    expect(result.current.session).toBeNull();
    expect(read.mock.calls[0][4].aborted).toBe(true);
    act(() => b.stores.connectionState.set('Connected'));
    expect(result.current.session).toBeNull();
    await waitFor(() => expect(result.current.failed).toBe(true));
    act(() => result.current.retry());
    await waitFor(() => expect(result.current.session).toBe(table));
    expect(read).toHaveBeenCalledTimes(3);
  });

  it('keeps a disk preview read-only, even without a clock', async () => {
    const table = session('pool');
    useGamesStore.setState({ cached: { [id]: true } });
    vi.mocked(readTable).mockResolvedValueOnce(null);
    const { result } = renderHook(() => useGameLoad(id, table, me), { wrapper: bridgeWrapper(fakeBridge({ currentRelayUrl: relay })) });
    await waitFor(() => expect(result.current.failed).toBe(true));
    expect(result.current.session).toBeNull();
  });

  it('resubscribes to an identically named room and releases the old lease', async () => {
    const leases: Array<ReturnType<typeof vi.fn>> = [];
    const subscribe = vi.mocked(subscribeChannelGames).mockImplementation(async () => {
      const stop = vi.fn();
      leases.push(stop);
      return stop;
    });
    const b = fakeBridge({ myPubkey: me, currentRelayUrl: relay });
    const { unmount } = renderHook(() => useChannelGamesSubscription('plaza'), { wrapper: bridgeWrapper(b) });
    const before = leases.length;
    expect(before).toBeGreaterThan(0);
    await act(async () => { b.stores.currentRelayUrl.set('wss://two.invalid'); });
    for (const stop of leases.slice(0, before)) expect(stop).toHaveBeenCalledOnce();
    expect(subscribe).toHaveBeenCalledTimes(before + 1);
    expect(leases.at(-1)).not.toHaveBeenCalled();
    unmount();
    expect(leases.at(-1)).toHaveBeenCalledOnce();
  });
});
