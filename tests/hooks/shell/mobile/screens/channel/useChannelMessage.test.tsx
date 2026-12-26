import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import type { MouseEvent } from 'react';
import { fakeBridge } from '@tests/support/fake-bridge';
import { bridgeWrapper } from '@tests/support/render-with-bridge';
import { useChannelMessage } from '@/hooks/shell/mobile/screens/channel/useChannelMessage';
import { useChatStore } from '@/store/chat';
import { message } from '@tests/app/[locale]/app/mobile/mobile-fixtures';

const MSG = message({ id: 'm2', pubkey: 'b'.repeat(64), replyToId: 'm1' });
const PARENT = message({ id: 'm1' });
const click = () => ({ preventDefault: vi.fn(), stopPropagation: vi.fn() }) as unknown as MouseEvent & Record<'preventDefault' | 'stopPropagation', ReturnType<typeof vi.fn>>;

function setup(over: Partial<Parameters<typeof useChannelMessage>[0]> = {}, methods: Record<string, unknown> = {}) {
  const onLongPress = vi.fn();
  const { result, unmount } = renderHook(() => useChannelMessage({
    msg: MSG, parent: PARENT, groupId: 'g', reactions: [], myPubkey: null, isAdmin: false, onLongPress, ...over,
  }), { wrapper: bridgeWrapper(fakeBridge({ userMetadata: { [MSG.pubkey]: { name: 'Bea' } as never } }, methods as never)) });
  return { result, onLongPress, unmount };
}

afterEach(() => {
  useChatStore.getState().reset();
  vi.useRealTimers();
  document.body.innerHTML = '';
});

describe('useChannelMessage', () => {
  it('names the author', () => {
    expect(setup().result.current.name).toBe('Bea');
  });

  it('opens the action sheet after a 500ms hold, not when the touch ends early', () => {
    vi.useFakeTimers();
    const { result, onLongPress } = setup();
    const node = document.createElement('div');
    const touch = { currentTarget: node, touches: [{}] } as unknown as React.TouchEvent<HTMLDivElement>;
    act(() => result.current.startPress(touch));
    act(() => { vi.advanceTimersByTime(300); });
    act(() => result.current.cancelPress());
    act(() => { vi.advanceTimersByTime(500); });
    expect(onLongPress).not.toHaveBeenCalled();
    expect(node.dispatchEvent(new Event('touchend', { cancelable: true }))).toBe(true);
    act(() => result.current.startPress(touch));
    act(() => { vi.advanceTimersByTime(500); });
    act(() => result.current.onContextMenu(click()));
    act(() => result.current.movePress());
    expect(node.dispatchEvent(new Event('touchend', { cancelable: true }))).toBe(false);
    expect(node.dispatchEvent(new Event('touchend', { cancelable: true }))).toBe(true);
    expect(onLongPress).toHaveBeenCalledOnce();
    expect(onLongPress).toHaveBeenCalledWith(MSG);
  });

  it('cancels the hold on scroll or when leaving a message', () => {
    vi.useFakeTimers();
    const { result, onLongPress, unmount } = setup();
    const touch = { currentTarget: document.createElement('div'), touches: [{}] } as unknown as React.TouchEvent<HTMLDivElement>;
    act(() => { result.current.startPress(touch); result.current.movePress(); vi.advanceTimersByTime(600); });
    act(() => result.current.startPress(touch));
    unmount();
    act(() => vi.advanceTimersByTime(600));
    expect(onLongPress).not.toHaveBeenCalled();
  });

  it('opens the action sheet on a right-click instead of the browser menu', () => {
    const { result, onLongPress } = setup();
    const e = click();
    act(() => result.current.onContextMenu(e));
    expect(e.preventDefault).toHaveBeenCalled();
    expect(onLongPress).toHaveBeenCalledWith(MSG);
  });

  it('jumps to the quoted message without the tap reaching the tile', () => {
    document.body.innerHTML = '<div data-channel-scroll><div data-msg-id="m1"></div></div>';
    const el = document.querySelector('[data-msg-id="m1"]')!;
    el.scrollIntoView = vi.fn();
    const { result } = setup();
    const e = Object.assign(click(), { currentTarget: el });
    act(() => result.current.jumpToParent(e));
    expect(e.stopPropagation).toHaveBeenCalled();
    expect(el.classList.contains('msg-flash')).toBe(true);
    expect(useChatStore.getState().pendingJump).toBeNull();
  });

  it('hands an unloaded reply to the current channel’s exact lookup', () => {
    const { result } = setup({ parent: null });
    act(() => result.current.jumpToParent(click()));
    expect(useChatStore.getState().pendingJump).toEqual({ groupId: 'g', messageId: 'm1' });
  });

  it('lets an admin add their own reaction', async () => {
    const sendReaction = vi.fn().mockResolvedValue(undefined);
    const deleteGroupEvent = vi.fn();
    const reactions = [{ id: 'r1', pubkey: 'c'.repeat(64), emoji: '👍' }];
    const { result } = setup({ reactions, isAdmin: true }, { sendReaction, deleteGroupEvent });
    expect(result.current.grouped).toHaveLength(1);
    act(() => result.current.toggleReaction(result.current.grouped[0]));
    await vi.waitFor(() => expect(sendReaction).toHaveBeenCalledWith(MSG.id, MSG.pubkey, '👍', 'g', []));
    expect(deleteGroupEvent).not.toHaveBeenCalled();
  });
});
