import { describe, expect, it } from 'vitest';
import { renderHook } from '@testing-library/react';
import { fakeBridge } from '@tests/support/fake-bridge';
import { bridgeWrapper } from '@tests/support/render-with-bridge';
import { useAddRelay } from '@/hooks/relay/rail/useAddRelay';

describe('useAddRelay', () => {
  it('identifies configured relays', () => {
    const { result } = renderHook(() => useAddRelay(), { wrapper: bridgeWrapper(fakeBridge({ configuredRelays: ['wss://a'] })) });
    expect(result.current.isConfigured('wss://a')).toBe(true);
    expect(result.current.isConfigured('wss://b')).toBe(false);
  });
});
