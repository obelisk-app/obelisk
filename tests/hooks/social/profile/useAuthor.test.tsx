import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useAuthor } from '@/hooks/social/profile/useAuthor';
import { useProfileMeta } from '@/hooks/chat/profile/useProfileMeta';
import { nostrActions } from '@/services/nostr-bridge';
import { fakeBridge } from '@tests/support/fake-bridge';
import { bridgeWrapper } from '@tests/support/render-with-bridge';
import { userMetadataFixture } from '@tests/support/mocks/nostr-bridge';
const social = vi.hoisted(() => ({ createdAt: 20, name: 'New', lud16: null, website: 'social.example' }));
vi.mock('@/hooks/social/profile/useSocialProfile', () => ({ useSocialProfile: () => social }));
afterEach(() => vi.restoreAllMocks());
describe('author revision selection', () => {
  it('keeps the saved author offline and refreshes the mounted author on reconnect', () => {
    const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    const ensure = vi.spyOn(nostrActions, 'ensureUserMetadata').mockResolvedValue(undefined);
    const pubkey = 'b'.repeat(64);
    const bridge = fakeBridge({ userMetadata: { [pubkey]: userMetadataFixture({ pubkey, createdAt: 30, name: 'Saved' }) } });
    const { result } = renderHook(() => useAuthor(pubkey), { wrapper: bridgeWrapper(bridge) });
    expect(result.current.name).toBe('Saved');
    expect(ensure).not.toHaveBeenCalled();
    online.mockReturnValue(true);
    act(() => { window.dispatchEvent(new Event('online')); });
    expect(ensure).toHaveBeenCalledWith(pubkey);
    act(() => bridge.stores.userMetadata.set({ [pubkey]: userMetadataFixture({ pubkey, createdAt: 40, name: 'Fresh' }) }));
    expect(result.current.name).toBe('Fresh');
  });

  it('prefers the newest profile and respects removed fields', () => {
    vi.spyOn(nostrActions, 'ensureUserMetadata').mockResolvedValue(undefined);
    const pubkey = 'a'.repeat(64);
    const bridge = fakeBridge({ userMetadata: { [pubkey]: userMetadataFixture({ pubkey, createdAt: 10, name: 'Old', lud16: 'old@example.com' }) } });
    const { result } = renderHook(() => useAuthor(pubkey), { wrapper: bridgeWrapper(bridge) });
    const profile = renderHook(() => useProfileMeta(pubkey, { createdAt: 12, website: 'older.example' }), { wrapper: bridgeWrapper(bridge) });
    expect(result.current).toMatchObject({ name: 'New', lud16: null, website: 'social.example' });
    expect(profile.result.current?.website).toBe('social.example');
    act(() => bridge.stores.userMetadata.set({ [pubkey]: userMetadataFixture({ pubkey, createdAt: 30, name: 'Newest', lud16: 'latest@example.com' }) }));
    expect(result.current).toMatchObject({ name: 'Newest', lud16: 'latest@example.com' });
    expect(profile.result.current?.website).toBeNull();
  });
});
