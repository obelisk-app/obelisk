import { act, renderHook, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { useRelayDeckPicker } from '@/hooks/relay/rail/useRelayDeckPicker';

it('closes the picker and switches only after selecting a card', () => {
  const select = vi.fn();
  const { result } = renderHook(() => useRelayDeckPicker(select));
  act(() => result.current.show());
  expect(result.current.open).toBe(true);
  expect(select).not.toHaveBeenCalled();
  act(() => result.current.select('wss://relay.test'));
  expect(result.current.open).toBe(false);
  expect(select).toHaveBeenCalledWith('wss://relay.test');
});

it('consumes phone Back before switching and closes on system Back without selecting', async () => {
  const select = vi.fn();
  window.history.replaceState({ phoneHistory: true }, '', '/app');
  const { result, rerender } = renderHook(() => useRelayDeckPicker(select));
  act(() => result.current.show());
  rerender();
  window.history.back();
  await waitFor(() => expect(result.current.open).toBe(false));
  expect(select).not.toHaveBeenCalled();
  act(() => result.current.show());
  act(() => result.current.select('wss://two.test'));
  await waitFor(() => expect(select).toHaveBeenCalledExactlyOnceWith('wss://two.test'));
  expect(window.history.state).toEqual({ phoneHistory: true });
  window.history.replaceState(null, '', '/');
});
