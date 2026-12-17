import { expect, it, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import { fakeBridge } from '@tests/support/fake-bridge';
import { bridgeWrapper } from '@tests/support/render-with-bridge';
import { useCanInvite, useCanMintOn } from '@/hooks/settings/invite/useCanInvite';

it.each(['nip07', 'nsec', 'bunker'] as const)('opens settings and phone menus without signing (%s)', async (myLoginMethod) => {
  const signEventTemplate = vi.fn();
  const relay = 'wss://a.example';
  const bridge = fakeBridge({ currentRelayUrl: relay, myLoginMethod, myPubkey: 'a'.repeat(64) }, { signEventTemplate });
  const { result } = renderHook(() => [useCanInvite(), useCanMintOn(relay)], { wrapper: bridgeWrapper(bridge) });
  expect(result.current).toEqual([true, false]);
  await Promise.resolve();
  expect(signEventTemplate).not.toHaveBeenCalled();
});
