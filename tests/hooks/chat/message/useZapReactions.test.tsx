import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useMessageReactions } from '@/hooks/chat/message/useMessageActions';
import { bridgeWrapper } from '@tests/support/render-with-bridge';
import { fakeBridge } from '@tests/support/fake-bridge';
import { setPreference } from '@/services/preferences/preferences';
import { DEFAULT_ZAP_PRESETS } from '@/constants/wallet/zap';

const pay = vi.hoisted(() => vi.fn(async () => true));
vi.mock('@/hooks/chat/zaps/useQuickZap', () => ({ useQuickZap: () => pay }));
const message = { id: 'message', pubkey: 'c'.repeat(64) };
beforeEach(() => { pay.mockClear(); setPreference('zapPresets', DEFAULT_ZAP_PRESETS); });

describe('configured zap reactions', () => {
  it('retracts a plain reaction even when that emoji is a wallet preset', async () => {
    const removeReaction = vi.fn();
    const bridge = fakeBridge({}, { removeReaction });
    const { result } = renderHook(() => useMessageReactions(message, 'g', [
      { id: 'plain', pubkey: 'me', emoji: '🔥' },
      { id: 'marker', pubkey: 'me', emoji: '⚡', zapMarker: true },
    ], 'me'), { wrapper: bridgeWrapper(bridge) });
    expect(result.current.grouped.map((r) => r.emoji)).toEqual(['🔥']);
    await act(async () => { await result.current.toggle('🔥', {}, 'plain'); });
    expect(removeReaction).toHaveBeenCalledWith('g', 'plain');
    expect(pay).not.toHaveBeenCalled();
  });

  it('keeps lightning free after changing the preset', async () => {
    setPreference('zapPresets', [{ emoji: '⚡', amountSats: 42 }]);
    const sendReaction = vi.fn();
    const { result } = renderHook(() => useMessageReactions(message, 'g', [], 'me'), { wrapper: bridgeWrapper(fakeBridge({}, { sendReaction })) });
    await act(async () => { await result.current.toggle('⚡'); });
    expect(sendReaction).toHaveBeenCalledOnce();
    expect(pay).not.toHaveBeenCalled();
    setPreference('zapPresets', DEFAULT_ZAP_PRESETS);
  });
  it('never charges for a heart with or without a presentation selector', async () => {
    setPreference('zapPresets', [{ emoji: '⚡', amountSats: 21 }, { emoji: '❤️', amountSats: 500 }]);
    const sendReaction = vi.fn();
    const { result } = renderHook(() => useMessageReactions(message, 'g', [], 'me'), { wrapper: bridgeWrapper(fakeBridge({}, { sendReaction })) });
    await act(async () => { await result.current.toggle('❤'); });
    await act(async () => { await result.current.toggle('❤️'); });
    expect(sendReaction).toHaveBeenCalledTimes(2);
    expect(pay).not.toHaveBeenCalled();
    setPreference('zapPresets', DEFAULT_ZAP_PRESETS);
  });

});
