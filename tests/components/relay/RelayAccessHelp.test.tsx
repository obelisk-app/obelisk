/**
 * A refused account can copy its public address, share a profile or switch relays.
 */
import { fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fakeBridge } from '@tests/support/fake-bridge';
import { renderWithBridge } from '@tests/support/render-with-bridge';
import { BRIDGE_MOCK_PUBKEY } from '@tests/support/mocks/nostr-bridge';
import { profileUrl } from '@/services/social/note-links';
import { safeNpub } from '@/utils/identity/short-npub';
import RelayAccessHelp from '@/components/relay/RelayAccessHelp';

function mount(onChooseRelay = vi.fn(), seed: Record<string, unknown> = {}, locale: 'en' | 'es' = 'en') {
  renderWithBridge(<RelayAccessHelp onChooseRelay={onChooseRelay} />, fakeBridge({ currentRelayUrl: 'wss://public.obelisk.ar', ...seed }), { locale });
  return { onChooseRelay };
}

afterEach(() => vi.unstubAllGlobals());

describe('RelayAccessHelp', () => {
  it('names the relay and says to ask its operator', () => {
    mount();
    expect(screen.getByText('public.obelisk.ar has not let you in yet')).toBeInTheDocument();
    expect(screen.getByText(/Ask its operator to add yours/)).toBeInTheDocument();
  });

  it('shows and copies the full npub, never hex, and falls back to copying a profile link', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    mount();
    expect(screen.getByTestId('relay-access-npub').textContent).toBe(safeNpub(BRIDGE_MOCK_PUBKEY));
    expect(screen.getByTestId('relay-access-help').textContent).not.toContain(BRIDGE_MOCK_PUBKEY);
    fireEvent.click(screen.getByTestId('relay-access-copy-npub'));
    expect(writeText).toHaveBeenCalledWith(safeNpub(BRIDGE_MOCK_PUBKEY));
    await screen.findByRole('button', { name: /copied/i });
    fireEvent.click(screen.getByRole('button', { name: 'Share my profile' }));
    expect(writeText).toHaveBeenLastCalledWith(profileUrl(BRIDGE_MOCK_PUBKEY));
    await screen.findByRole('button', { name: 'Link copied' });
  });

  it('uses the share sheet and leaves the clipboard alone on cancellation', async () => {
    const share = vi.fn().mockRejectedValue(new DOMException('Cancel', 'AbortError'));
    const writeText = vi.fn();
    vi.stubGlobal('navigator', { share, clipboard: { writeText } });
    mount();
    fireEvent.click(screen.getByRole('button', { name: 'Share my profile' }));
    await Promise.resolve();
    expect(share).toHaveBeenCalledWith(expect.objectContaining({ url: profileUrl(BRIDGE_MOCK_PUBKEY) }));
    expect(writeText).not.toHaveBeenCalled();
  });

  it('offers the relay chooser', () => {
    const { onChooseRelay } = mount();
    fireEvent.click(screen.getByRole('button', { name: 'Choose another relay' }));
    expect(onChooseRelay).toHaveBeenCalled();
  });

  it('reads in Spanish with the dialog\'s own "Elegir otro relay"', () => {
    mount(vi.fn(), {}, 'es');
    expect(screen.getByText('public.obelisk.ar todavía no te dejó entrar')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Elegir otro relay' })).toBeInTheDocument();
  });

  it('signed out: no npub row, the chooser still there', () => {
    mount(vi.fn(), { myPubkey: null });
    expect(screen.queryByTestId('relay-access-copy-npub')).toBeNull();
    expect(screen.queryByTestId('relay-access-share-profile')).toBeNull();
    expect(screen.getByTestId('relay-access-choose-relay')).toBeInTheDocument();
  });
});
