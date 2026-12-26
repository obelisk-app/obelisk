import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { useMessageReactions } from '@/hooks/chat/message/useMessageActions';
import { bridgeWrapper } from '@tests/support/render-with-bridge';
import { fakeBridge } from '@tests/support/fake-bridge';
import { useMessageZapStore } from '@/store/chat/message-zap';

const message = { id: 'message', pubkey: 'c'.repeat(64) };
describe('free channel reactions', () => {
  it.each(['🔥', '⚡', '💎', '⚡️'])('sends %s even with a zap marker and never opens a payment', async emoji => {
    const sendReaction = vi.fn();
    const bridge = fakeBridge({}, { sendReaction });
    const { result } = renderHook(() => useMessageReactions(message, 'g', [
      { id: 'marker', pubkey: 'me', emoji: '⚡', zapMarker: true },
    ], 'me'), { wrapper: bridgeWrapper(bridge) });
    expect(result.current.grouped).toEqual([]);
    await act(() => result.current.toggle(emoji));
    expect(sendReaction).toHaveBeenCalledWith(message.id, message.pubkey, emoji, 'g', []);
    expect(useMessageZapStore.getState().target).toBeNull();
  });

  it('removes only the owned ordinary reaction, even for lightning', async () => {
    const removeReaction = vi.fn(), sendReaction = vi.fn();
    const bridge = fakeBridge({}, { removeReaction, sendReaction });
    const { result } = renderHook(() => useMessageReactions(message, 'g', [
      { id: 'plain', pubkey: 'me', emoji: '⚡️' }, { id: 'other', pubkey: 'other', emoji: '⚡' },
      { id: 'marker', pubkey: 'me', emoji: '⚡', zapMarker: true },
    ], 'me'), { wrapper: bridgeWrapper(bridge) });
    expect(result.current.grouped).toMatchObject([{ emoji: '⚡', count: 2, mine: true }]);
    for (const id of ['marker', 'other', 'plain']) await act(() => result.current.toggle('⚡', {}, id));
    expect(removeReaction).toHaveBeenCalledExactlyOnceWith('g', 'plain');
    expect(sendReaction).not.toHaveBeenCalled();
  });
});
