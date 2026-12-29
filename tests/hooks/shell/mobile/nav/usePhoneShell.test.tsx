import { useChatStore } from '@/store/chat';
import { BRIDGE_MOCK_RELAY, directMessageFixture, groupFixture, messageFixture } from '@tests/support/mocks/nostr-bridge';
import { useNotificationsStore } from '@/store/notifications';
import { useChannelPrefsStore } from '@/store/chat/channel-prefs';
import { setPreference } from '@/services/preferences/preferences';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { fakeBridge } from '@tests/support/fake-bridge';
import { bridgeWrapper } from '@tests/support/render-with-bridge';
import { usePhoneShell } from '@/hooks/shell/mobile/nav/usePhoneShell';

afterEach(() => {
  setPreference('directMessagesEnabled', false);
  vi.restoreAllMocks();
  window.history.replaceState(null, '', '/');
});

const run = (seed: Parameters<typeof fakeBridge>[0] = {}) =>
  renderHook(() => usePhoneShell(), { wrapper: bridgeWrapper(fakeBridge(seed, { setActiveGroup: vi.fn(), setActiveDmPeer: vi.fn() } as never)) });

describe('usePhoneShell', () => {
  it('reports a guest so the shell shows the login', () => {
    const { result } = run({ isLoggedIn: false });
    expect(result.current.isLoggedIn).toBe(false);
  });

  it('opens on the server tab with the nav shown and its hint surface', () => {
    const { result } = run();
    expect(result.current.nav.screen).toBe('server');
    expect(result.current.hideNav).toBe(false);
    expect(result.current.hintSurface).toBe('server');
    expect(result.current.kbStyle).toBeUndefined();
    expect(result.current.dmBadge).toBe(0);
  });

  it('keeps the nav during search and hides it when the reader opens a full profile', () => {
    const { result } = run();
    act(() => result.current.screenProps.go('search'));
    expect(result.current.nav.screen).toBe('search');
    expect(result.current.hideNav).toBe(false);
    expect(result.current.hintSurface).toBeNull();
    act(() => result.current.screenProps.exploreProfile('a'.repeat(64)));
    expect(result.current.nav.screen).toBe('profile-view');
    expect(result.current.hideNav).toBe(true);
  });

  it('separates locked and open DMs from channel traffic and counts a loaded mention once', () => {
    setPreference('directMessagesEnabled', true);
    const relay = BRIDGE_MOCK_RELAY;
    const other = 'wss://other.test';
    const peer = 'a'.repeat(64);
    const createdAt = Math.floor(Date.now() / 1000);
    const card = { id: 'ping', channelId: 'general', relay, senderPubkey: peer, preview: '', createdAt: createdAt * 1000 };
    useNotificationsStore.setState({ mentionsByRelay: { [relay]: [card], [other]: [{ ...card, relay: other, id: 'reply' }] } });
    const { result } = run({
      configuredRelays: [relay, other], groups: [groupFixture({ id: 'general' })],
      messagesByGroup: { general: [messageFixture({ id: 'mine', createdAt }),
        messageFixture({ id: 'ping', createdAt, pubkey: peer }), messageFixture({ id: 'chat', createdAt, pubkey: peer })] },
      dmsByPeer: { [peer]: [directMessageFixture({ id: 'dm', counterparty: peer, createdAt })] },
      dmLock: { status: 'locked', unopened: [createdAt * 1000] },
    });
    expect(result.current.dmBadge).toBe(2);
    expect(result.current.serverBadge).toBe(3);
    act(() => useNotificationsStore.getState().visitRail(other));
    expect(result.current.serverBadge).toBe(2);
    act(() => useChannelPrefsStore.getState().setFollowing(relay, 'general', false));
    expect(result.current.serverBadge).toBe(1);
    act(() => useNotificationsStore.getState().markMentionsRead(relay));
    expect(result.current.serverBadge).toBe(0);
    expect(result.current.dmBadge).toBe(2);
    act(() => useChannelPrefsStore.getState().reset());
  });

  it('opens the channel chat from a voice room', () => {
    const { result } = run();
    act(() => result.current.screenProps.openVoiceChat());
    expect(result.current.nav.screen).toBe('channel');
  });

  it('cancels a pending message lookup when navigating elsewhere', () => {
    useChatStore.getState().reset();
    const { result } = run({ groups: [groupFixture({ id: 'general' })] });
    act(() => useChatStore.getState().requestJump('general', 'older'));
    expect(result.current.nav.screen).toBe('channel');
    expect(useChatStore.getState().pendingJump?.messageId).toBe('older');
    act(() => result.current.screenProps.go('server'));
    expect(useChatStore.getState().pendingJump).toBeNull();
    expect(result.current.nav.screen).toBe('server');
  });
});

it('opens the notification transcript and retains its exact message for the viewport', async () => {
  useChatStore.getState().reset();
  const relay = 'wss://target.test';
  const fake = fakeBridge({ configuredRelays: [relay], groups: [groupFixture({ id: 'voice-room', kind: 'voice' })] }, {
    setActiveGroup: vi.fn(), ensureGroupMessage: vi.fn().mockResolvedValue(true),
    switchRelay: vi.fn(async (url: string) => { fake.stores.currentRelayUrl.set(url); }),
  });
  const { result } = renderHook(() => usePhoneShell(), { wrapper: bridgeWrapper(fake) });
  act(() => useChatStore.getState().requestMentionJump({ relay, channelId: 'voice-room', id: 'old-message' }));
  await waitFor(() => expect(result.current.nav.screen).toBe('channel'));
  expect(result.current.nav.groupId).toBe('voice-room');
  expect(useChatStore.getState().pendingJump).toEqual({ groupId: 'voice-room', messageId: 'old-message' });
  useChatStore.getState().reset();
});
