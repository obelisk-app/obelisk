vi.mock('@/hooks/session/useSession', async () => {
  const { sessionMock } = await import('@tests/support/mocks/session');
  return sessionMock({
    useMyPubkey: () => who.me,
  });
});
import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useChatStore } from '@/store/chat';
import { createHash } from 'node:crypto';
import type { RelayInfo } from '@/services/relay/relay-info';

const policy = vi.hoisted(() => ({ info: null as RelayInfo | null }));
vi.mock('@/hooks/relay/info/useRelayInfo', () => ({ useRelayInfo: () => policy }));

const who = vi.hoisted(() => ({ me: 'op' as string | null, operator: 'op' as string | null }));
const authorsSeen = vi.hoisted(() => [] as string[][]);
vi.mock('@/services/nostr-bridge', () => ({

  useMediaPacks: () => ({}),
}));
vi.mock('@/hooks/relay/operator/useRelayOperatorPubkey', () => ({ useRelayOperatorPubkey: () => who.operator }));
vi.mock('@/hooks/relay/channel-layout/useChannelLayout', () => ({
  useChannelLayout: (_r: string | null, authors: string[]) => { authorsSeen.push([...authors]); return { categories: [], updatedAt: 0 }; },
}));
vi.mock('@/hooks/relay/branding/useRelayBranding', () => ({
  useRelayBranding: () => ({ icon: '', banner: '', name: '', description: '', updatedAt: 0 }),
}));
const ROLES = { roles: [{ id: 'mod', name: 'Mod', tier: 1 }], holders: { mod: ['alice'] }, updatedAt: 1 };
const EMPTY_ROLES = { roles: [], holders: {}, updatedAt: 0 };
const EMOJIS = { title: '', emojis: [{ name: 'wave', url: 'https://e/wave.png' }], updatedAt: 1 };
vi.mock('@/hooks/relay/operator/useRelayRoles', () => ({ useRelayRoles: (relay: string) => relay === 'wss://empty' ? EMPTY_ROLES : ROLES }));
vi.mock('@/hooks/relay/operator/useRelayEmojiSet', () => ({ useRelayEmojiSet: () => EMOJIS }));

import { useRelayOperatorData } from '@/hooks/relay/operator/useRelayOperatorData';

describe('useRelayOperatorData (shared by both shells)', () => {
  beforeEach(() => {
    policy.info = null;
    authorsSeen.length = 0;
    useChatStore.setState({ rolesByPubkey: {}, serverEmojis: {} });
  });

  it('allows certified layout edits without conferring operator powers or trusting the editor as a signer', () => {
    const pubkey = 'a'.repeat(64);
    who.me = 'b'.repeat(64);
    who.operator = 'op';
    policy.info = { pubkey, fetchedAt: Date.now(), publicEditors: [createHash('sha256').update(`${pubkey}:${who.me}`).digest('hex')] } as RelayInfo;
    const { result, rerender } = renderHook(() => useRelayOperatorData('wss://r'));
    expect(result.current.canManageLayout).toBe(false);
    policy.info = { ...policy.info, signedLayouts: true };
    rerender();
    expect(result.current.canManageLayout).toBe(true);
    expect(result.current.isRelayOperator).toBe(false);
    expect(authorsSeen.at(-1)).toEqual(['op', pubkey]);
    policy.info = { ...policy.info, publicEditors: [] };
    rerender();
    expect(result.current.canManageLayout).toBe(false);
    who.me = 'op';
  });

  it('clears previous relay assignments when switching to a relay with no roles', () => {
    const { rerender } = renderHook(({ relay }) => useRelayOperatorData(relay), {
      initialProps: { relay: 'wss://r' },
    });
    expect(useChatStore.getState().rolesByPubkey.alice?.[0]?.id).toBe('mod');
    rerender({ relay: 'wss://empty' });
    expect(useChatStore.getState().rolesByPubkey).toEqual({});
  });

  it('reads operator data from the relay operator alone', () => {
    who.operator = 'op';
    renderHook(() => useRelayOperatorData('wss://r'));
    expect(authorsSeen.at(-1)).toEqual(['op']);
  });

  it('fans roles and the relay emoji set into the chat store', () => {
    renderHook(() => useRelayOperatorData('wss://r'));
    expect(useChatStore.getState().rolesByPubkey.alice?.[0]?.id).toBe('mod');
    expect(useChatStore.getState().serverEmojis).toEqual({ wave: 'https://e/wave.png' });
  });

  it('only the operator is the operator: a signed-out or different key is not', () => {
    who.me = 'op'; who.operator = 'op';
    expect(renderHook(() => useRelayOperatorData('wss://r')).result.current.isRelayOperator).toBe(true);
    who.me = 'someone';
    expect(renderHook(() => useRelayOperatorData('wss://r')).result.current.isRelayOperator).toBe(false);
    who.me = null; who.operator = null;
    expect(renderHook(() => useRelayOperatorData('wss://r')).result.current.isRelayOperator).toBe(false);
    who.me = 'op'; who.operator = 'op';
  });
});
