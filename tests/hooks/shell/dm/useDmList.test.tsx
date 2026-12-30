import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { JsDirectMessage } from '@/services/nostr-bridge';

const ensured = vi.hoisted(() => [] as string[][]);
vi.mock('@/services/social/profiles', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/services/social/profiles')>()),
  ensureSocialProfiles: vi.fn(async (pks: string[]) => { ensured.push(pks); }),
}));

import { useDMStore } from '@/store/chat/dm';
import { useModerationStore } from '@/store/moderation';
import { useDmList } from '@/hooks/shell/dm/useDmList';
import { setDmOptInEnabled } from '@/services/chat/dm/opt-in';
import { fakeBridge } from '@tests/support/fake-bridge';
import { bridgeWrapper } from '@tests/support/render-with-bridge';

const ALICE = 'a'.repeat(64);
const BOB = 'b'.repeat(64);
const msg = (createdAt: number) => ({ id: `${createdAt}`, content: 'hi', createdAt, outgoing: false }) as JsDirectMessage;
const contacts = (...pks: string[]) => ({ kind: 3, tags: pks.map((p) => ['p', p]), content: '', created_at: 1, pubkey: 'f'.repeat(64), id: 'c', sig: 's' });

function setup(onPick = vi.fn()) {
  const fake = fakeBridge(
    { dmsByPeer: { [ALICE]: [msg(1)], [BOB]: [msg(2)] }, myContactList: contacts(ALICE) as never },
    { disableDirectMessages: vi.fn() },
  );
  return { ...renderHook(() => useDmList(onPick), { wrapper: bridgeWrapper(fake) }), onPick };
}

describe('useDmList', () => {
  beforeEach(() => { setDmOptInEnabled(true); ensured.length = 0; });
  afterEach(() => {
    cleanup();
    setDmOptInEnabled(false);
    useModerationStore.setState({ blockedPubkeys: [] });
  });

  it('lists remembered chats before their message bodies are decrypted', () => {
    useDMStore.setState({ conversationIndex: { [ALICE]: 42 } });
    const fake = fakeBridge({ dmsByPeer: {}, myContactList: contacts(ALICE) as never });
    const { result, unmount } = renderHook(() => useDmList(vi.fn()), { wrapper: bridgeWrapper(fake) });
    expect(result.current.hasConversations).toBe(true);
    expect(result.current.visible).toEqual([{ pubkey: ALICE, last: undefined, sortKey: 42 }]);
    unmount();
    useDMStore.setState({ conversationIndex: {} });
  });

  it('opens on Following and counts conversations in each filter', () => {
    const { result } = setup();
    expect(result.current.activeTab).toBe('follows');
    expect(result.current.tabs).toEqual([
      { id: 'follows', count: 1, active: true },
      { id: 'others', count: 1, active: false },
      { id: 'all', count: 2, active: false },
      { id: 'unread', count: 0, active: false },
    ]);
    expect(result.current.visible.map(p => p.pubkey)).toEqual([ALICE]);
    act(() => result.current.setTab('all'));
    expect(result.current.visible.map((p) => p.pubkey)).toEqual([BOB, ALICE]);
    act(() => result.current.setTab('others'));
    expect(result.current.visible.map((p) => p.pubkey)).toEqual([BOB]);
  });

  it('excludes blocked peers from rows, counts and profile requests', () => {
    useModerationStore.setState({ blockedPubkeys: [BOB] });
    const { result } = setup();
    expect(result.current.visible.map(p => p.pubkey)).toEqual([ALICE]);
    expect(result.current.tabs.map(t => t.count)).toEqual([1, 0, 1, 0]);
    expect(ensured).toEqual([[ALICE]]);
  });

  it('drops the tab, local query and composer when an account or login generation changes', () => {
    let advance!: (generation: number) => void;
    const fake = fakeBridge({ myPubkey: ALICE }, {
      subscribeSessionGeneration: cb => { advance = cb; cb(0); return () => {}; },
      disableDirectMessages: vi.fn(),
    });
    const { result } = renderHook(() => useDmList(vi.fn()), { wrapper: bridgeWrapper(fake) });
    act(() => result.current.setTab('unread'));
    act(() => result.current.setQuery('private term'));
    expect(result.current).toMatchObject({ searching: true, activeTab: 'unread', query: 'private term' });
    act(() => fake.stores.myPubkey.set(BOB));
    expect(result.current).toMatchObject({ searching: false, activeTab: 'follows', query: '' });
    act(() => fake.stores.myPubkey.set(ALICE));
    expect(result.current).toMatchObject({ searching: false, activeTab: 'follows', query: '' });
    act(() => result.current.toggleComposing());
    expect(result.current.composing).toBe(true);
    act(() => advance(1));
    expect(result.current.composing).toBe(false);
    act(() => result.current.setQuery('earlier login'));
    act(() => advance(2));
    expect(result.current).toMatchObject({ searching: false, activeTab: 'follows', query: '' });
  });

  it('orders unopened legacy messages by the newest known time without revealing their bodies', () => {
    const locked = (createdAt: number) => ({ id: String(createdAt), createdAt, outgoing: false, counterparty: BOB, status: 'locked', encryption: 'nip04' } as const);
    const fake = fakeBridge({ dmsByPeer: { [ALICE]: [msg(5)] }, dmLock: { status: 'locked', unopened: [], encryptedMessages: [locked(1), locked(10)] } }, { disableDirectMessages: vi.fn() });
    const { result } = renderHook(() => useDmList(vi.fn()), { wrapper: bridgeWrapper(fake) });
    act(() => result.current.setTab('all'));
    expect(result.current.visible[0]).toEqual({ pubkey: BOB, sortKey: 10, last: undefined });
  });

  it('resolves every peer in one batch', () => {
    setup();
    expect(ensured).toEqual([[BOB, ALICE]]);
    act(() => window.dispatchEvent(new Event('online')));
    expect(ensured).toEqual([[BOB, ALICE], [BOB, ALICE]]);
  });

  it('opens and closes the search, and a pick from it opens the thread', () => {
    const { result, onPick } = setup();
    act(() => result.current.toggleComposing());
    expect(result.current.composing).toBe(true);
    act(() => result.current.pickFromComposer(BOB));
    expect(result.current.composing).toBe(false);
    expect(onPick).toHaveBeenCalledWith(BOB);
    act(() => result.current.startComposing());
    act(() => result.current.closeComposer());
    expect(result.current.composing).toBe(false);
  });

  it('explains where the DM cache lives', () => {
    const alert = vi.spyOn(window, 'alert').mockImplementation(() => {});
    const { result } = setup();
    result.current.explainCache();
    expect(alert).toHaveBeenCalledTimes(1);
    alert.mockRestore();
  });
});
