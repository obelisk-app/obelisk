import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { LocaleProvider } from '@tests/support/intl';
import { beforeEach, describe, expect, it, vi } from 'vitest';

/** The hook words its defaults through next-intl, so it needs a provider. */
const wrapper = ({ children }: { children: ReactNode }) => <LocaleProvider initialLocale="en">{children}</LocaleProvider>;

const publishMove = vi.hoisted(() => vi.fn());
vi.mock('@/services/games/transport', () => ({ publishMove }));

import { useGameActions } from '@/hooks/games/table/useGameActions';
import type { GameSession } from '@/lib/games/session/session';

const SESSION = { channelId: 'c1', id: 'g1', turnIndex: 3, status: 'in_progress' } as GameSession;

beforeEach(() => publishMove.mockReset());

describe('useGameActions', () => {
  it('only submits one shot for two taps during signing', async () => {
    const { result } = renderHook(() => useGameActions(SESSION), { wrapper });
    const shoot = () => result.current.onAction({ dx: 100, dy: 0, power: 50 }, 'seat-a');
    await act(async () => { await Promise.all([shoot(), shoot()]); });
    expect(publishMove).toHaveBeenCalledTimes(1);
  });
  it('publishes a move for the named seat at the current turn', async () => {
    publishMove.mockResolvedValue(undefined);
    const { result } = renderHook(() => useGameActions(SESSION), { wrapper });
    await act(() => result.current.onAction({ cell: 4 }, 'seat-a'));
    expect(publishMove).toHaveBeenCalledWith('c1', 'g1', 3, { cell: 4 }, 'seat-a');
    expect(result.current.busy).toBe(false);
  });

  it('says the relay refused, in the reader\'s language, and clears it on the next try', async () => {
    publishMove.mockRejectedValueOnce(new Error('blocked: not a member'));
    const { result } = renderHook(() => useGameActions(SESSION), { wrapper });
    await act(() => result.current.onAction({ cell: 0 }, 'seat-a'));
    expect(result.current.error).toBe('Relay rejected that');
    publishMove.mockResolvedValueOnce(undefined);
    await act(() => result.current.onAction({ cell: 1 }, 'seat-a'));
    expect(result.current.error).toBeNull();
  });

  it('falls back to a generic message for a non-Error rejection', async () => {
    const { result } = renderHook(() => useGameActions(SESSION), { wrapper });
    await act(() => result.current.run(() => Promise.reject('nope')));
    expect(result.current.error).toBe('Relay rejected that');
  });

  it('does nothing without a session', async () => {
    const { result } = renderHook(() => useGameActions(null), { wrapper });
    await act(() => result.current.onAction({ cell: 0 }, 'seat-a'));
    expect(publishMove).not.toHaveBeenCalled();
  });
});
