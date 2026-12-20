import { createHash } from 'node:crypto';
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { useChannelRights } from '@/hooks/chat/channel/useChannelRights';
import { fakeBridge } from '@tests/support/fake-bridge';
import { bridgeWrapper } from '@tests/support/render-with-bridge';
import { groupFixture } from '@tests/support/mocks/nostr-bridge';

vi.mock('@/hooks/relay/info/useRelayInfo', () => ({ useRelayInfo: () => ({ info: {
  pubkey: 'relay', publicEditors: [createHash('sha256').update('relay:global').digest('hex')],
} }) }));

describe('channel editing rights', () => {
  it('separates public authority from explicit private grants and honors live revocation', () => {
    const bridge = fakeBridge();
    const channel = groupFixture({ id: 'g' });
    const { result, rerender } = renderHook(({ me, isPublic }) => useChannelRights({ ...channel, isPublic }, 'wss://relay.test', me), {
      wrapper: bridgeWrapper(bridge), initialProps: { me: 'global', isPublic: true },
    });
    expect(result.current.canEdit).toBe(true);
    rerender({ me: 'global', isPublic: false });
    expect(result.current.canEdit).toBe(false);
    const grant = { editors: ['local'], banned: [], author: 'relay' };
    act(() => bridge.stores.moderationByGroup.set({ g: grant }));
    rerender({ me: 'local', isPublic: false });
    expect(result.current.canEdit).toBe(true);
    act(() => bridge.stores.moderationByGroup.set({ g: { ...grant, author: 'other' } }));
    expect(result.current.canEdit).toBe(false);
    act(() => bridge.stores.moderationByGroup.set({ g: { ...grant, editors: [] } }));
    expect(result.current.canEdit).toBe(false);
  });
});
