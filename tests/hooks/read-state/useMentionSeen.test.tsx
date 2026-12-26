vi.mock('@/hooks/session/useSession', async () => {
  const { sessionMock } = await import('@tests/support/mocks/session');
  return sessionMock();
});
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import type { JsMessage } from '@/services/nostr-bridge';
import { messageFixture } from '@tests/support/mocks/nostr-bridge';

const RELAY = 'wss://relay.example';
const loaded: { current: JsMessage[] } = { current: [] };
vi.mock('@/services/nostr-bridge', async () => {
  const { bridgeMock } = await import('@tests/support/mocks/nostr-bridge');
  return bridgeMock({
    useCurrentRelayUrl: () => RELAY,
    useMessages: () => loaded.current,
  });
});

import { useMentionSeen as useVisibleRows } from '@/hooks/read-state/useMentionSeen';
import { useReadStateStore, READ_STATE_INITIAL } from '@/store/read-state';
import { relayChannelKey } from '@/utils/chat/channel/relay-channel-key';
import { MENTION_SEEN_DWELL_MS } from '@/constants/read-state/mention-seen';
import { useChatStore } from '@/store/chat';
import { NOTIFICATIONS_INITIAL, getUnreadMentionCount, useNotificationsStore } from '@/store/notifications';

const ID = 'a'.repeat(64);
const OTHER = 'b'.repeat(64);
const KEY = relayChannelKey(RELAY, 'ch1');
const useMentionSeen = () => useVisibleRows({ current: document.body }, 'ch1', loaded.current);

/** IntersectionObserver whose visibility the test drives. */
class FakeIO {
  static instances: FakeIO[] = [];
  observed = new Set<Element>();
  constructor(private cb: IntersectionObserverCallback) { FakeIO.instances.push(this); }
  observe(el: Element) { this.observed.add(el); }
  unobserve(el: Element) { this.observed.delete(el); }
  disconnect() { this.observed.clear(); }
  show(el: Element, ratio: number, visiblePx = 20) {
    if (!this.observed.has(el)) return;
    this.cb([{
      target: el,
      isIntersecting: ratio > 0,
      intersectionRatio: ratio,
      intersectionRect: { height: ratio > 0 ? visiblePx : 0 },
      rootBounds: { height: 800 },
    } as unknown as IntersectionObserverEntry], this as unknown as IntersectionObserver);
  }
}
const showAll = (el: Element, ratio: number, px?: number) => FakeIO.instances.forEach((io) => io.show(el, ratio, px));

function row(id: string): HTMLElement {
  const el = document.createElement('div');
  el.dataset.msgId = id;
  document.body.appendChild(el);
  return el;
}

describe('useMentionSeen', () => {
  let focused = true;
  beforeEach(() => {
    vi.useFakeTimers();
    FakeIO.instances = [];
    vi.stubGlobal('IntersectionObserver', FakeIO);
    focused = true;
    vi.spyOn(document, 'hasFocus').mockImplementation(() => focused);
    document.body.innerHTML = '';
    useNotificationsStore.setState({ ...NOTIFICATIONS_INITIAL });
    useReadStateStore.setState({ ...READ_STATE_INITIAL });
    useChatStore.setState({ activeChannelId: 'ch1', isNearBottom: true });
    loaded.current = [];
    for (const id of [ID, OTHER]) {
      useNotificationsStore.getState().pushMention({
        id, relay: RELAY, channelId: id === ID ? 'ch1' : 'ch2', senderPubkey: 'p', preview: '', createdAt: 5_000,
      });
    }
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('stays unread while the channel is open but the message is off screen', () => {
    row(ID);
    renderHook(() => useMentionSeen());
    act(() => { vi.advanceTimersByTime(5_000); });
    expect(getUnreadMentionCount(RELAY)).toBe(2);
  });

  it('prioritizes visible direct mentions and replies without protecting an ordinary row or skipped ping', () => {
    const me = 'f'.repeat(64);
    loaded.current = [messageFixture({ id: 'parent', pubkey: me }),
      messageFixture({ id: ID, pubkey: 'p', createdAt: 5, mentions: [me] }),
      messageFixture({ id: 'reply', pubkey: 'p', createdAt: 6, replyToId: 'parent' }),
      messageFixture({ id: 'skipped', pubkey: 'p', createdAt: 7, mentions: [me] }),
      messageFixture({ id: 'normal', pubkey: 'p', createdAt: 8 })];
    const visible = [row(ID), row('reply'), row('normal')];
    renderHook(() => useMentionSeen());
    act(() => { visible.forEach(el => showAll(el, 1));vi.advanceTimersByTime(MENTION_SEEN_DWELL_MS); });
    expect(useReadStateStore.getState().channelPings?.[KEY]).toEqual(['reply', ID]);
    expect(useReadStateStore.getState().channelReads[KEY]).toEqual({ [ID]: 5000, reply: 6000, normal: 8000 });
  });

  it('marks it seen after it has been on screen for the dwell time', () => {
    const el = row(ID);
    renderHook(() => useMentionSeen());
    act(() => { showAll(el, 1); });
    act(() => { vi.advanceTimersByTime(MENTION_SEEN_DWELL_MS - 300); });
    expect(getUnreadMentionCount(RELAY)).toBe(2);
    act(() => { vi.advanceTimersByTime(600); });
    expect(getUnreadMentionCount(RELAY)).toBe(1);
    expect(useNotificationsStore.getState().mentionsByRelay[RELAY].find((m) => m.id === ID)?.seen).toBe(true);
  });

  it('a flick past it, or a barely-visible row, does not count', () => {
    const el = row(ID);
    renderHook(() => useMentionSeen());
    act(() => { showAll(el, 1); vi.advanceTimersByTime(400); showAll(el, 0); });
    act(() => { showAll(el, 0.2); vi.advanceTimersByTime(5_000); });
    expect(getUnreadMentionCount(RELAY)).toBe(2);
  });

  it('does not count while the window is unfocused', () => {
    const el = row(ID);
    focused = false;
    renderHook(() => useMentionSeen());
    act(() => { showAll(el, 1); vi.advanceTimersByTime(5_000); });
    expect(getUnreadMentionCount(RELAY)).toBe(2);
    focused = true;
    act(() => { window.dispatchEvent(new Event('focus')); vi.advanceTimersByTime(MENTION_SEEN_DWELL_MS + 300); });
    expect(getUnreadMentionCount(RELAY)).toBe(1);
  });

  it('finds rows that render after the channel opened', async () => {
    renderHook(() => useMentionSeen());
    act(() => { vi.advanceTimersByTime(1_000); });
    const el = row(ID);
    await act(async () => {});
    act(() => { vi.advanceTimersByTime(300); });
    act(() => { showAll(el, 1); vi.advanceTimersByTime(MENTION_SEEN_DWELL_MS + 300); });
    expect(getUnreadMentionCount(RELAY)).toBe(1);
  });

  it('ignores mentions in other channels', () => {
    const el = row(OTHER);
    renderHook(() => useMentionSeen());
    act(() => { showAll(el, 1); vi.advanceTimersByTime(5_000); });
    expect(useNotificationsStore.getState().mentionsByRelay[RELAY].find((m) => m.id === OTHER)?.seen).toBeUndefined();
  });

  it('a message taller than the viewport counts once it fills enough of it', () => {
    const el = row(ID);
    renderHook(() => useMentionSeen());
    // 30% of a very tall message, but that 30% is 500px of an 800px viewport.
    act(() => { showAll(el, 0.3, 500); vi.advanceTimersByTime(MENTION_SEEN_DWELL_MS + 300); });
    expect(getUnreadMentionCount(RELAY)).toBe(1);
  });

  it('requires an uninterrupted dwell at the end of a tall row, separately from seeing the row', () => {
    const ref = { current: row('scroller') };
    const tall = row(ID);
    ref.current.append(tall);
    Object.defineProperties(ref.current, { scrollHeight: { value: 1700 }, clientHeight: { value: 800 } });
    loaded.current = [messageFixture({ id: ID, createdAt: 5, pubkey: 'p' })];
    renderHook(() => useVisibleRows(ref, 'ch1', loaded.current));
    act(() => { showAll(tall, 0.35, 600); vi.advanceTimersByTime(MENTION_SEEN_DWELL_MS); });
    expect(useReadStateStore.getState().channelReads[KEY][ID]).toBe(5000);
    expect(useReadStateStore.getState().groupCursors[KEY]).toBeUndefined();
    const scroll = (top: number) => { ref.current.scrollTop = top; ref.current.dispatchEvent(new Event('scroll')); };
    act(() => { scroll(900); vi.advanceTimersByTime(400); scroll(500); vi.advanceTimersByTime(100); scroll(900); vi.advanceTimersByTime(200); });
    expect(useReadStateStore.getState().groupCursors[KEY]).toBeUndefined();
    act(() => { vi.advanceTimersByTime(MENTION_SEEN_DWELL_MS - 200); });
    expect(useReadStateStore.getState().groupCursors[KEY]).toBe(5000);
  });

  it('keeps the original dwell through appends, then advances only to the witnessed incoming row', async () => {
    const ref = { current: document.body };
    const first = row(ID);
    loaded.current = [messageFixture({ id: ID, pubkey: 'p', createdAt: 5 })];
    const view = renderHook(() => useVisibleRows(ref, 'ch1', loaded.current));
    act(() => { showAll(first, 1); vi.advanceTimersByTime(400); });
    const own = row('own');
    loaded.current = [...loaded.current, messageFixture({ id: 'own', pubkey: 'f'.repeat(64), createdAt: 10 })];
    view.rerender();
    await act(async () => {});
    act(() => { showAll(own, 1); vi.advanceTimersByTime(MENTION_SEEN_DWELL_MS - 400); });
    expect(useReadStateStore.getState().channelReads[KEY]).toEqual({ [ID]: 5000 });
    expect(useReadStateStore.getState().groupCursors[KEY]).toBeUndefined();
    act(() => { vi.advanceTimersByTime(400); });
    expect(useReadStateStore.getState().groupCursors[KEY]).toBe(5000);
  });

  it('restarts the row and bottom dwell when focus returns', () => {
    const ref = { current: document.body };
    const last = row(ID);
    loaded.current = [messageFixture({ id: ID, pubkey: 'p', createdAt: 5 })];
    renderHook(() => useVisibleRows(ref, 'ch1', loaded.current));
    act(() => {
      showAll(last, 1); vi.advanceTimersByTime(400);
      focused = false; window.dispatchEvent(new Event('blur')); vi.advanceTimersByTime(2000);
      focused = true; window.dispatchEvent(new Event('focus')); vi.advanceTimersByTime(MENTION_SEEN_DWELL_MS - 1);
    });
    expect(useReadStateStore.getState().groupCursors[KEY]).toBeUndefined();
    expect(getUnreadMentionCount(RELAY)).toBe(2);
    act(() => { vi.advanceTimersByTime(1); });
    expect(useReadStateStore.getState().groupCursors[KEY]).toBe(5000);
    expect(getUnreadMentionCount(RELAY)).toBe(1);
  });

  it('does not infer deletion from a gap between a search hit and the live timeline', () => {
    loaded.current = [messageFixture({ id: 'x'.repeat(64), createdAt: 1 }), messageFixture({ id: 'y'.repeat(64), createdAt: 9 })];
    renderHook(() => useMentionSeen());
    act(() => { vi.advanceTimersByTime(6_000); });
    expect(useNotificationsStore.getState().mentionsByRelay[RELAY].find((m) => m.id === ID)?.seen).toBeUndefined();
  });

  it('keeps a card whose message is older than the loaded window (scroll up / click the card to see it)', () => {
    loaded.current = [messageFixture({ id: 'x'.repeat(64), createdAt: 10 })];
    renderHook(() => useMentionSeen());
    act(() => { vi.advanceTimersByTime(6_000); });
    expect(useNotificationsStore.getState().mentionsByRelay[RELAY].find((m) => m.id === ID)?.seen).toBeUndefined();
  });

  it('does not clear a missing-message card when the user is not watching', () => {
    loaded.current = [messageFixture({ id: 'x'.repeat(64), createdAt: 1 })];
    focused = false;
    renderHook(() => useMentionSeen());
    act(() => { vi.advanceTimersByTime(6_000); });
    expect(useNotificationsStore.getState().mentionsByRelay[RELAY].find((m) => m.id === ID)?.seen).toBeUndefined();
  });

  it('records an individual read mid-history, and advances only when the last row is visible', () => {
    const first = row(ID);
    const last = row(OTHER);
    loaded.current = [messageFixture({ id: ID, pubkey: 'p', createdAt: 5 }), messageFixture({ id: OTHER, pubkey: 'p', createdAt: 10 })];
    const ref = { current: document.body };
    renderHook(() => useVisibleRows(ref, 'ch1', loaded.current));
    act(() => { showAll(first, 1); vi.advanceTimersByTime(MENTION_SEEN_DWELL_MS); });
    expect(useReadStateStore.getState().groupCursors[KEY]).toBeUndefined();
    expect(useReadStateStore.getState().channelReads[KEY][ID]).toBe(5000);
    act(() => { showAll(last, 1); vi.advanceTimersByTime(MENTION_SEEN_DWELL_MS); });
    expect(useReadStateStore.getState().groupCursors[KEY]).toBe(10000);
    expect(getUnreadMentionCount(RELAY)).toBe(1);
  });

  it('does not dismiss newer alerts outside a partial window, or a row in another scroller', () => {
    const outside = row(ID);
    const ref = { current: row('scroller') };
    loaded.current = [messageFixture({ id: 'x', createdAt: 1 })];
    renderHook(() => useVisibleRows(ref, 'ch1', loaded.current));
    act(() => { showAll(outside, 1); vi.advanceTimersByTime(5000); });
    expect(getUnreadMentionCount(RELAY)).toBe(2);
  });
});
