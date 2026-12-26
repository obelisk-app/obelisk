import { describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { fakeBridge } from '@tests/support/fake-bridge';
import { bridgeWrapper } from '@tests/support/render-with-bridge';
import { useMessageActionsSheet } from '@/hooks/shell/mobile/sheets/message/useMessageActionsSheet';
import { REACT_EVENT } from '@/constants/shell/mobile';
import { useMobileReactionSender } from '@/hooks/shell/mobile/nav/useMobileShellEvents';
import { emitMobileReaction } from '@/services/shell/mobile/message-actions';
import { useMessageZapStore } from '@/store/chat/message-zap';

const MSG = { id: 'm1', pubkey: 'b'.repeat(64), content: 'hi' };

function setup() {
  const close = vi.fn();
  const { result } = renderHook(() => useMessageActionsSheet(MSG, close), {
    wrapper: bridgeWrapper(fakeBridge({ userMetadata: { [MSG.pubkey]: { name: 'Bea' } as never } })),
  });
  return { result, close };
}

describe('useMessageActionsSheet', () => {
  it('sends the chosen emoji to this group and removes only my own free lightning', async () => {
    const sendReaction = vi.fn(), removeReaction = vi.fn(), close = vi.fn();
    const me = 'a'.repeat(64);
    const bridge = fakeBridge({ myPubkey: me, reactionsByGroup: { g: { m1: [
      { id: 'plain', pubkey: me, emoji: '⚡️', targetEventId: 'm1', createdAt: 2 },
      { id: 'other', pubkey: MSG.pubkey, emoji: '⚡', targetEventId: 'm1', createdAt: 4 },
      { id: 'paid', pubkey: me, emoji: '⚡', zapMarker: true, targetEventId: 'm1', createdAt: 5 },
    ] } } }, { sendReaction, removeReaction });
    const { result } = renderHook(() => {
      useMobileReactionSender('g', { mate: 'https://example.test/mate.png' });
      return useMessageActionsSheet({ ...MSG, groupId: 'g' }, close);
    }, { wrapper: bridgeWrapper(bridge) });
    await act(async () => {
      emitMobileReaction({ ...MSG, groupId: 'elsewhere' }, '🔥');
      result.current.quickReact('⚡');
      result.current.pickReaction(':mate:', { name: 'mate', url: 'https://example.test/mate.png' });
    });
    expect(removeReaction).toHaveBeenCalledExactlyOnceWith('g', 'plain');
    expect(sendReaction).toHaveBeenCalledExactlyOnceWith('m1', MSG.pubkey, ':mate:', 'g', [['emoji', 'mate', 'https://example.test/mate.png']]);
    expect(useMessageZapStore.getState().target).toBeNull();
    expect(close).toHaveBeenCalledTimes(2);
  });
  it('names the author', () => {
    expect(setup().result.current.name).toBe('Bea');
  });

  it('opens the picker for + without closing, and reacts and closes for an emoji', () => {
    const listener = vi.fn();
    window.addEventListener(REACT_EVENT, listener as EventListener);
    try {
      const { result, close } = setup();
      act(() => result.current.quickReact('+'));
      expect(result.current.pickerOpen).toBe(true);
      expect(close).not.toHaveBeenCalled();
      act(() => result.current.closePicker());
      expect(result.current.pickerOpen).toBe(false);
      act(() => result.current.quickReact('👀'));
      expect(listener).toHaveBeenCalledTimes(1);
      expect(close).toHaveBeenCalledTimes(1);
    } finally {
      window.removeEventListener(REACT_EVENT, listener as EventListener);
    }
  });

  it('cannot delete someone else message without moderation', () => {
    expect(setup().result.current.canDelete).toBe(false);
  });
});
