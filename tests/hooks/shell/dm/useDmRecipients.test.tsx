import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useDmRecipients } from '@/hooks/shell/dm/useDmRecipients';
import { _resetSocialProfiles, rememberSelectedPerson } from '@/services/social/profiles';
import { setPreference } from '@/services/preferences/preferences';
import { useDMStore } from '@/store/chat/dm';
import { useModerationStore } from '@/store/moderation';
import { fakeBridge } from '@tests/support/fake-bridge';
import { bridgeWrapper } from '@tests/support/render-with-bridge';

const query = vi.hoisted(() => vi.fn());
vi.mock('@/services/social/pool', () => ({ querySocial: query }));
const peer = 'a'.repeat(64), blocked = 'b'.repeat(64), unrelated = 'c'.repeat(64);
const profile = (pubkey: string) => ({
  pubkey, created_at: 1, kind: 0, id: pubkey, tags: [], sig: 'from-hub',
  content: JSON.stringify({ display_name: 'María Sol', nip05: 'sol@example.org', picture: 'https://img.example/m.png' }),
});

beforeEach(() => {
  setPreference('directMessagesEnabled', true);
  useDMStore.setState({ conversationIndex: { [peer]: 3, [blocked]: 4 } });
  useModerationStore.setState({ blockedPubkeys: [blocked] });
  for (const pubkey of [peer, blocked, unrelated]) {
    rememberSelectedPerson({ pubkey, profileEvent: profile(pubkey), displayName: null, picture: null, nip05: null });
  }
  _resetSocialProfiles(); // Cold page: only the persisted public profiles remain.
  query.mockReset().mockResolvedValue([]);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  useDMStore.setState({ conversationIndex: {} });
  useModerationStore.setState({ blockedPubkeys: [] });
  setPreference('directMessagesEnabled', false);
  _resetSocialProfiles();
  localStorage.clear();
});

it('finds only this inbox’s saved peers by name and address offline, without unlocking', () => {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
  const unlockDirectMessages = vi.fn();
  const { result, rerender } = renderHook((text: string) => useDmRecipients(text), {
    initialProps: 'maria', wrapper: bridgeWrapper(fakeBridge({}, { unlockDirectMessages })),
  });
  expect(result.current.recent).toEqual([peer]);
  expect(result.current.results).toEqual([{ pubkey: peer, displayName: 'María Sol', nip05: 'sol@example.org', picture: 'https://img.example/m.png' }]);
  rerender('sol@example.org');
  expect(result.current.results.map(hit => hit.pubkey)).toEqual([peer]);
  expect(result.current.decoded).toBeNull();
  act(() => useDMStore.setState({ conversationIndex: {} }));
  expect(result.current.results).toEqual([]);
  expect(query).not.toHaveBeenCalled();
  expect(unlockDirectMessages).not.toHaveBeenCalled();
});

it('merges local and public matches without sending the peer list to the indexes', async () => {
  query.mockResolvedValue([profile(peer), profile(blocked), profile(unrelated)]);
  const { result } = renderHook(() => useDmRecipients('maria'), { wrapper: bridgeWrapper(fakeBridge()) });
  await waitFor(() => expect(result.current.loading).toBe(false));
  expect(result.current.results.map(hit => hit.pubkey)).toEqual([peer, unrelated]);
  expect(query.mock.calls.map(call => call[0])).toEqual([[{ kinds: [0], search: 'maria', limit: 40 }]]);
});

it('updates a typed name as the inbox resolves a peer without restarting the public search', async () => {
  const later = 'e'.repeat(64);
  useDMStore.setState({ conversationIndex: { [later]: 7 } });
  const { result } = renderHook(() => useDmRecipients('maria'), { wrapper: bridgeWrapper(fakeBridge()) });
  await waitFor(() => expect(result.current.loading).toBe(false));
  expect(result.current.results).toEqual([]);
  const hit = { pubkey: later, displayName: null, picture: null, nip05: null };
  act(() => rememberSelectedPerson({ ...hit, profileEvent: profile(later) }));
  expect(result.current.results.map(row => row.pubkey)).toEqual([later]);
  act(() => rememberSelectedPerson({ ...hit, profileEvent: { ...profile(later), created_at: 2, content: '{"name":"Luz"}' } }));
  expect(result.current.results).toEqual([]);
  expect(query).toHaveBeenCalledTimes(1);
});
