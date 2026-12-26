import { act, fireEvent, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBridge } from '@tests/support/fake-bridge';
import { renderWithBridge } from '@tests/support/render-with-bridge';

const pay = vi.hoisted(() => vi.fn());
vi.mock('@/services/wallet/send-zap', async (original) => ({
  ...await original<typeof import('@/services/wallet/send-zap')>(),
  checkZap: (draft: unknown) => ({ ok: true, zap: draft }), sendZap: pay,
}));

import MessageZapModal from '@/components/chat/zaps/MessageZapModal';
import { useMessageZapStore } from '@/store/chat/message-zap';

const RECIPIENT = 'c'.repeat(64);

function mount() {
  const bridge = fakeBridge({}, { refreshUserMetadata: async () => null });
  renderWithBridge(<MessageZapModal />, bridge);
  return bridge;
}

describe('MessageZapModal', () => {
  beforeEach(() => {
    pay.mockReset().mockResolvedValue({ markerError: null });
    act(() => useMessageZapStore.getState().close());
  });

  it('requires the visible address and a separate confirm even for a prefilled command', async () => {
    const bridge = mount();
    const target = { recipientPubkey: RECIPIENT, displayName: 'Ana', groupId: 'g', defaultAmountSats: 21, defaultComment: 'gracias' };
    act(() => useMessageZapStore.getState().open(target));
    expect(screen.getByRole('button', { name: 'Zap 21 sats' })).toBeDisabled();
    act(() => bridge.stores.userMetadata.set({ [RECIPIENT]: { lud16: 'ana@example.test' } as never }));
    expect(screen.getByText('ana@example.test')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: '🔥 210 sats' }));
    expect(screen.getByPlaceholderText('Nice post!')).toHaveValue('gracias');
    expect(pay).not.toHaveBeenCalled();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Zap 210 sats' })); });
    expect(pay).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ recipient: target, lud16: 'ana@example.test', amountSats: 210, comment: 'gracias' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('clears the draft on relay or account change and ignores a stale close', () => {
    const bridge = mount();
    const target = { recipientPubkey: RECIPIENT, displayName: 'Ana', groupId: 'g' };
    act(() => useMessageZapStore.getState().open(target));
    const old = useMessageZapStore.getState();
    act(() => bridge.stores.currentRelayUrl.set('wss://other.example'));
    expect(screen.queryByRole('dialog')).toBeNull();
    act(() => useMessageZapStore.getState().open(target));
    act(() => old.close(old.requestId));
    expect(screen.getByRole('dialog')).toBeVisible();
    act(() => bridge.stores.myPubkey.set('b'.repeat(64)));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(pay).not.toHaveBeenCalled();
  });

  it('renders nothing without a target', () => {
    mount();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('shows the amount (defaulting to the target) and comment fields and the quick amounts', () => {
    mount();
    act(() => useMessageZapStore.getState().open({ recipientPubkey: RECIPIENT, displayName: 'Ana', groupId: 'g', defaultAmountSats: 500 }));
    const amount = screen.getByRole('spinbutton');
    expect(amount).toHaveValue(500);
    expect(amount).toHaveAttribute('min', '1');
    fireEvent.click(screen.getByRole('button', { name: '💎 420 sats' }));
    expect(amount).toHaveValue(420);
    const comment = screen.getByPlaceholderText('Nice post!');
    expect(comment).toHaveAttribute('maxlength', '200');
    fireEvent.change(comment, { target: { value: 'gm' } });
    expect(comment).toHaveValue('gm');
    // The shared ModalHeader renders the dialog's title as its <h2>, with a close button.
    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('Zap Ana');
    expect(screen.getByRole('button', { name: 'Close' })).toBeInTheDocument();
  });

  it('names both fields by their visible captions', () => {
    mount();
    act(() => useMessageZapStore.getState().open({ recipientPubkey: RECIPIENT, displayName: 'Ana', groupId: 'g' }));
    expect(screen.getByLabelText('Amount (sats)')).toBe(screen.getByRole('spinbutton'));
    expect(screen.getByLabelText('Comment (optional)')).toBe(screen.getByPlaceholderText('Nice post!'));
  });

  it('sends with the yellow zap pill, the same yellow as every zap in the app', () => {
    mount();
    act(() => useMessageZapStore.getState().open({ recipientPubkey: RECIPIENT, displayName: 'Ana', groupId: 'g', defaultAmountSats: 500 }));
    const send = screen.getByRole('button', { name: 'Zap 500 sats' });
    expect(send).toHaveClass('bg-yellow-400', 'rounded-full');
    expect(send.querySelector('svg')).not.toBeNull();
  });

  it('an amount that is not a number reads as 0 and cannot be sent; a quick amount is marked', () => {
    mount();
    act(() => useMessageZapStore.getState().open({ recipientPubkey: RECIPIENT, displayName: 'Ana', groupId: 'g', defaultAmountSats: 500 }));
    const amount = screen.getByRole('spinbutton');
    fireEvent.change(amount, { target: { value: '' } });
    expect(amount).toHaveValue(0);
    expect(screen.getByRole('button', { name: 'Zap 0 sats' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: '💎 420 sats' }));
    expect(screen.getByRole('button', { name: '💎 420 sats' })).toHaveAttribute('aria-pressed', 'true');
  });
});
