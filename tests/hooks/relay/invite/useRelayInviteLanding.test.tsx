import { renderHook, act } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useRelayInviteLanding } from '@/hooks/relay/invite/useRelayInviteLanding';
import { readStoredInvite, forgetInvite, storeInvite } from '@/services/relay/relay-invite-storage';
import { androidInvite } from '@/utils/relay/relay-invite';

const router = { replace: vi.fn() };
vi.mock('@/i18n/navigation', async () => (await import('@tests/support/mocks/i18n-navigation')).navigationMock({
  useRouter: () => router,
}));

const code = 'DemoInvite1234567890';
const host = 'lacrypta-relay.obelisk.ar';
const relay = `wss://${host}`;
const link = `https://obelisk.ar/es/invite/${code}?relay=${host}`;
const assign = vi.fn();
function mobile(href = link) {
  vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Android 15');
  vi.stubGlobal('location', { href, assign });
  return renderHook(() => useRelayInviteLanding(code, relay));
}

afterEach(() => {
  vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.restoreAllMocks(); vi.clearAllMocks(); forgetInvite();
});

describe('Android invitation routing', () => {
  it('waits for a tap and leaves a different Web invite untouched when opening Communities', () => {
    storeInvite('previous', 'wss://public.obelisk.ar');
    const { result } = mobile();
    expect(result.current.androidHost).toBe(host);
    expect(assign).not.toHaveBeenCalled();
    act(() => result.current.openAndroid());
    expect(assign).toHaveBeenCalledExactlyOnceWith(`intent://invite/${code}?relay=${host}#Intent;scheme=obelisk;package=ar.obelisk.communities;S.browser_fallback_url=${encodeURIComponent(link)};end`);
    expect(router.replace).not.toHaveBeenCalled();
    expect(readStoredInvite()?.code).toBe('previous');
  });

  it('only copies the HTTPS link on demand', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    const { result } = mobile();
    vi.stubGlobal('navigator', { userAgent: 'Android', clipboard: { writeText } });
    expect(writeText).not.toHaveBeenCalled();
    await act(async () => result.current.copyInvite());
    expect(writeText).toHaveBeenCalledExactlyOnceWith(link);
    expect(result.current.copied).toBe(true);
    expect(readStoredInvite()).toBeNull();
    expect(router.replace).not.toHaveBeenCalled();
  });

  it('only stores for Web after the explicit browser choice', () => {
    const { result } = mobile();
    expect(readStoredInvite()).toBeNull();
    act(() => result.current.continueWeb());
    expect(readStoredInvite()).toMatchObject({ code, relay, review: true });
    expect(router.replace).toHaveBeenCalledExactlyOnceWith(`/app?relay=${host}`);
    expect(assign).not.toHaveBeenCalled();
  });

  it('stays on the screen on storage failure instead of continuing with another invitation', () => {
    storeInvite('previous', relay);
    const { result } = mobile();
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('full'); });
    act(() => result.current.continueWeb());
    expect(result.current.storageError).toBe(true);
    expect(readStoredInvite()?.code).toBe('previous');
    expect(router.replace).not.toHaveBeenCalled();
  });

  it.each(['#extra', '#', '&relay=public.obelisk.ar', '&extra=a', '%2Fbad', '%26relay%3Dpublic.obelisk.ar'])('blocks ambiguous input %s', (suffix) => {
    const { result } = mobile(link + suffix);
    expect(result.current.valid).toBe(false);
    act(() => { result.current.openAndroid(); result.current.continueWeb(); });
    expect(assign).not.toHaveBeenCalled();
    expect(router.replace).not.toHaveBeenCalled();
    expect(readStoredInvite()).toBeNull();
  });

  it.each(['', '/en', '/es', '/pt'])('keeps the %s locale in the browser fallback and defaults to Public', (prefix) => {
    const url = `https://obelisk.ar${prefix}/invite/${code}`;
    expect(androidInvite(url, code, 'wss://public.obelisk.ar')).toMatchObject({ host: 'public.obelisk.ar', link: `${url}?relay=public.obelisk.ar` });
    expect(androidInvite(url, code, relay)).toBe('invalid');
  });

  it('keeps other hosts, older codes and unknown issuers on the Web', () => {
    expect(androidInvite(link.replace('obelisk.ar', 'other.invalid'), code, relay)).toBeNull();
    expect(androidInvite(link, 'old-code', relay)).toBeNull();
    expect(androidInvite(link.replace(host, 'other.invalid'), code, 'wss://other.invalid')).toBeNull();
    expect(androidInvite(link.replace(host, 'test-relay.obelisk.ar'), code, 'wss://test-relay.obelisk.ar')).toBe('invalid');
  });

  it('allows only the test relay and Dev package on the test build', async () => {
    vi.stubEnv('NEXT_PUBLIC_OBELISK_STAGING', '1');
    vi.resetModules();
    const { androidInvite: testInvite } = await import('@/utils/relay/relay-invite');
    const url = `https://test.obelisk.ar/pt/invite/${code}?relay=test-relay.obelisk.ar`;
    expect(testInvite(url, code, 'wss://test-relay.obelisk.ar')).toMatchObject({
      intent: expect.stringContaining('#Intent;scheme=obelisk-test;package=ar.obelisk.dev;'),
    });
    expect(testInvite(link, code, relay)).toBe('invalid');
    expect(testInvite(url.replace('test-relay.obelisk.ar', host), code, relay)).toBe('invalid');
  });

  it('keeps desktop routing and refuses a bad code', async () => {
    renderHook(() => useRelayInviteLanding('!', relay));
    await act(async () => {});
    expect(router.replace).not.toHaveBeenCalled();
    renderHook(() => useRelayInviteLanding(code, relay));
    await act(async () => {});
    expect(readStoredInvite()).toMatchObject({ code, relay });
    expect(router.replace).toHaveBeenCalledExactlyOnceWith(`/app?relay=${host}`);
  });
});
