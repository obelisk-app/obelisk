import { describe, expect, it } from 'vitest';
import { renderHook } from '@testing-library/react';
import { fakeBridge } from '@tests/support/fake-bridge';
import { bridgeWrapper } from '@tests/support/render-with-bridge';
import { useAddRelay } from '@/hooks/relay/rail/useAddRelay';
import { DEFAULT_RELAYS } from '@/constants/nostr-bridge/relay';

describe('useAddRelay', () => {
  it('falls back to deployment defaults and puts normalized existing memberships last', () => {
    const configuredRelays = [DEFAULT_RELAYS[0].toUpperCase() + '/'];
    const { result } = renderHook(() => useAddRelay(), { wrapper: bridgeWrapper(fakeBridge({ configuredRelays })) });
    expect(result.current.isConfigured(DEFAULT_RELAYS[0])).toBe(true);
    expect(result.current.communities.map(item => item.url)).toEqual([...DEFAULT_RELAYS.slice(1), DEFAULT_RELAYS[0]]);
  });

  it('identifies configured relays', () => {
    const { result } = renderHook(() => useAddRelay(), { wrapper: bridgeWrapper(fakeBridge({ configuredRelays: ['wss://a'] })) });
    expect(result.current.isConfigured('wss://a')).toBe(true);
    expect(result.current.isConfigured('wss://b')).toBe(false);
  });
});
