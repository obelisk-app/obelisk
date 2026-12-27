import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { VisitorNotice } from '@/app/[locale]/app/modals/relay/VisitorNotice';
import VisitorQuota from '@/components/chat/composer/VisitorQuota';
import { renderWithBridge } from '@tests/support/render-with-bridge';
import { fakeBridge } from '@tests/support/fake-bridge';

const pubkey = 'a'.repeat(64);
const currentRelayUrl = 'wss://public.obelisk.ar';
const quota = { pubkey, left: 4, messages: 10, hours: 48, interval: 30, characters: 500, until: 0 };

describe('Public allowance and refusal dialog', () => {
  afterEach(() => { cleanup(); vi.restoreAllMocks(); });
  it.each([['es', 'seguir leyendo'], ['pt', 'continuar lendo'], ['en', 'keep reading']] as const)('keeps reading available in %s', async (locale, prompt) => {
    const bridge = fakeBridge({ myPubkey: pubkey, currentRelayUrl, visitors: { [pubkey]: quota } });
    renderWithBridge(<><VisitorQuota /><VisitorNotice /></>, bridge, { locale });
    expect((await screen.findByTestId('visitor-quota')).textContent).toMatch(/4.*10.*24.*48/);
    expect(screen.queryByRole('dialog')).toBeNull();
    act(() => bridge.stores.visitors.set({ [pubkey]: { ...quota, left: 0, until: Math.floor(Date.now() / 1000) + 600 } }));
    expect((await screen.findByRole('dialog')).textContent).toContain(prompt);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByTestId('visitor-quota').textContent).toMatch(/0.*10/);
    act(() => bridge.stores.currentRelayUrl.set('wss://lacrypta-relay.obelisk.ar'));
    expect(screen.queryByTestId('visitor-quota')).toBeNull();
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
