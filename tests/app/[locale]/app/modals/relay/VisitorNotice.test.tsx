import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { VisitorNotice } from '@/app/[locale]/app/modals/relay/VisitorNotice';
import VisitorQuota from '@/components/chat/composer/VisitorQuota';
import { renderWithBridge } from '@tests/support/render-with-bridge';
import { fakeBridge } from '@tests/support/fake-bridge';
import { safeNpub } from '@/utils/identity/short-npub';

const pubkey = 'a'.repeat(64);
const currentRelayUrl = 'wss://public.obelisk.ar';
const quota = { pubkey, left: 4, messages: 10, hours: 48, interval: 30, characters: 500, until: 0 };

describe('Public allowance and refusal dialog', () => {
  afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });
  it.each([
    ['es', 'Tu cupo sigue intacto'], ['en', 'Your allowance is unchanged'], ['pt', 'Sua cota continua a mesma'],
  ] as const)('explains a failed first write in %s without charging a slot', async (locale, prompt) => {
    const full = { ...quota, left: 10 };
    const bridge = fakeBridge({ myPubkey: pubkey, currentRelayUrl, visitors: { [pubkey]: {
      ...full, issue: { reason: 'unavailable', seconds: 0 },
    } } });
    renderWithBridge(<><VisitorQuota /><VisitorNotice /></>, bridge, { locale });
    expect(await screen.findByRole('dialog')).toHaveTextContent(prompt);
    expect(screen.getByTestId('visitor-quota')).toHaveTextContent(/10.*10.*24.*48/);
    expect(screen.getByTestId('relay-access-npub')).toHaveTextContent(safeNpub(pubkey));
    act(() => bridge.stores.visitors.set({ [pubkey]: { ...full, left: 9 } }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByTestId('visitor-quota')).toHaveTextContent(/9.*10.*24.*48/);
  });
  it.each([['es', 'seguir leyendo'], ['pt', 'continuar lendo'], ['en', 'keep reading']] as const)('keeps reading available in %s', async (locale, prompt) => {
    const bridge = fakeBridge({ myPubkey: pubkey, currentRelayUrl, visitors: { [pubkey]: quota } });
    renderWithBridge(<><VisitorQuota /><VisitorNotice /></>, bridge, { locale });
    expect((await screen.findByTestId('visitor-quota')).textContent).toMatch(/4.*10.*24.*48/);
    expect(screen.queryByRole('dialog')).toBeNull();
    act(() => bridge.stores.visitors.set({ [pubkey]: { ...quota, left: 0, until: Math.floor(Date.now() / 1000) + 600 } }));
    expect((await screen.findByRole('dialog')).textContent).toContain(prompt);
    expect(screen.getByRole('dialog')).toHaveTextContent(/npub.*admin/);
    expect(screen.getByTestId('relay-access-npub').textContent).toBe(safeNpub(pubkey));
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByTestId('visitor-quota').textContent).toMatch(/0.*10/);
    act(() => bridge.stores.currentRelayUrl.set('wss://lacrypta-relay.obelisk.ar'));
    expect(screen.queryByTestId('visitor-quota')).toBeNull();
  });
  it('copies and shares just the active public address, and drops it when the account changes', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    const share = vi.fn().mockRejectedValue(new DOMException('Cancel', 'AbortError'));
    vi.stubGlobal('navigator', { share, clipboard: { writeText } });
    const bridge = fakeBridge({ myPubkey: pubkey, currentRelayUrl, visitors: { [pubkey]: {
      ...quota, issue: { reason: 'reactions', seconds: 150 },
    } } });
    renderWithBridge(<VisitorNotice />, bridge, { locale: 'es' });
    const npub = safeNpub(pubkey);
    fireEvent.click(await screen.findByRole('button', { name: 'Compartir' }));
    await act(async () => { await Promise.resolve(); });
    expect(share).toHaveBeenCalledWith({ text: npub });
    expect(writeText).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Copiar npub' }));
    await screen.findByRole('button', { name: /copiad/i });
    expect(writeText).toHaveBeenCalledWith(npub);
    act(() => bridge.stores.myPubkey.set('b'.repeat(64)));
    expect(screen.queryByText(npub)).toBeNull();
    expect(screen.queryByRole('dialog')).toBeNull();
  });
  it('copies the npub when sharing is unavailable, and clears the dialog on promotion', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    const bridge = fakeBridge({ myPubkey: pubkey, currentRelayUrl, visitors: { [pubkey]: {
      ...quota, issue: { reason: 'access', seconds: 0 },
    } } });
    renderWithBridge(<VisitorNotice />, bridge);
    fireEvent.click(await screen.findByRole('button', { name: 'Share' }));
    await screen.findByRole('button', { name: /copied/i });
    expect(writeText).toHaveBeenCalledWith(safeNpub(pubkey));
    act(() => bridge.stores.visitors.set({}));
    expect(screen.queryByRole('dialog')).toBeNull();
  });
  it('offers verification only on Public for the affected account', async () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    const nonce = 'c'.repeat(32);
    const bridge = fakeBridge({ myPubkey: pubkey, currentRelayUrl, visitors: { [pubkey]: {
      ...quota, issue: { reason: 'verify', nonce, seconds: 300 },
    } } });
    renderWithBridge(<VisitorNotice />, bridge);
    fireEvent.click(await screen.findByText('Verify in browser'));
    expect(open).toHaveBeenCalledWith(`https://public.obelisk.ar/api/obelisk/v1/verify#${nonce}`, '_blank', 'noopener,noreferrer');
    act(() => bridge.stores.myPubkey.set('b'.repeat(64)));
    act(() => bridge.stores.visitors.set({ [pubkey]: { ...quota, issue: { reason: 'text', seconds: 0 } } }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
