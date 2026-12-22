import { renderHook, act } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useRelayInviteLanding } from '@/hooks/relay/invite/useRelayInviteLanding';
import { readStoredInvite, forgetInvite } from '@/services/relay/relay-invite-storage';

const replace = vi.fn();
vi.mock('@/i18n/navigation', async () => (await import('@tests/support/mocks/i18n-navigation')).navigationMock({
  useRouter: () => ({ push: vi.fn(), replace, prefetch: vi.fn() }),
}));

afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); replace.mockClear(); forgetInvite(); });

describe('Android invitation landing', () => {
  const code = 'DemoInvite1234567890';
  const relay = 'wss://lacrypta-relay.obelisk.ar';
  function onAndroid() {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Android 15');
    const assign = vi.fn();
    vi.stubGlobal('location', { origin: 'https://obelisk.ar', assign });
    return assign;
  }
  it('does not store or redeem a web invitation while the user opens Android', () => {
    const assign = onAndroid();
    const { result } = renderHook(() => useRelayInviteLanding(code, relay));
    expect(result.current.androidHost).toBe('lacrypta-relay.obelisk.ar');
    expect(assign).not.toHaveBeenCalled();
    act(() => result.current.openAndroid());
    expect(assign).toHaveBeenCalledWith(expect.stringContaining(`invite/${code}?relay=lacrypta-relay.obelisk.ar#Intent;scheme=obelisk;package=ar.obelisk.communities;`));
    expect(replace).not.toHaveBeenCalled();
    expect(readStoredInvite()).toBeNull();
  });
  it('keeps the current browser flow when explicitly chosen', () => {
    onAndroid();
    const { result } = renderHook(() => useRelayInviteLanding(code, relay));
    act(() => result.current.continueWeb());
    expect(readStoredInvite()).toMatchObject({ code, relay });
    expect(replace).toHaveBeenCalledWith('/app?relay=lacrypta-relay.obelisk.ar');
  });
  it('preserves existing desktop navigation and rejects an invalid code', () => {
    renderHook(() => useRelayInviteLanding('!', relay));
    expect(replace).not.toHaveBeenCalled();
    renderHook(() => useRelayInviteLanding(code, relay));
    expect(readStoredInvite()).toMatchObject({ code, relay });
    expect(replace).toHaveBeenCalledWith('/app?relay=lacrypta-relay.obelisk.ar');
  });
});
