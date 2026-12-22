/**
 * Against the REAL @nostr-wot/ui login widget: nothing it does in Obelisk
 * lands in localStorage. The SDK omits the remember toggle entirely.
 * The widget's own default storage is plaintext localStorage; Obelisk hands
 * it memory-only storage (`src/services/session/signer-storage.ts`). Every
 * assertion below is a scan of the real storage after the real widget ran.
 */
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { saveNewKeyFile } from '@tests/support/login-key-file';
import { generateSecretKey, getPublicKey, nip19 } from 'nostr-tools';
import LoginModal from '@/app/[locale]/app/login/LoginModal';
import { fakeBridge } from '@tests/support/fake-bridge';
import { renderWithBridge } from '@tests/support/render-with-bridge';

const push = vi.hoisted(() => vi.fn());
const loginWithNsec = vi.hoisted(() => vi.fn());

vi.mock('@/i18n/navigation', async () => (await import('@tests/support/mocks/i18n-navigation')).navigationMock({ useRouter: () => ({ push }) }));
// The QR pairing never completes: the widget mints and stores its client key, then waits.
vi.mock('nostr-tools/nip46', async (orig) => ({
  ...(await orig<typeof import('nostr-tools/nip46')>()),
  BunkerSigner: { fromURI: () => new Promise(() => {}), fromBunker: vi.fn() },
}));

function everyStoredString(): string {
  const parts: string[] = [];
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i)!;
    parts.push(key, localStorage.getItem(key) ?? '');
  }
  return parts.join('\n');
}

const renderModal = (methods: Array<'import' | 'generate' | 'nip46'>) => renderWithBridge(
  <LoginModal methods={methods} />,
  fakeBridge(
    { isLoggedIn: false, myPubkey: null },
    { loginWithNsec: (...a: [string, string]) => loginWithNsec(...a), loginWithNip07: vi.fn(), loginWithBunker: vi.fn() },
  ),
);

beforeEach(() => {
  localStorage.clear();
  loginWithNsec.mockReset().mockResolvedValue(undefined);
});

describe('the SDK login widget in Obelisk (real SDK)', () => {
  it('a pasted nsec is not stored, and waits behind the notice', async () => {
    const sk = generateSecretKey();
    const nsec = nip19.nsecEncode(sk);
    renderModal(['import']);
    fireEvent.click(await screen.findByText('Use a backup or private key'));
    fireEvent.change(await screen.findByPlaceholderText(/nsec1/), { target: { value: nsec } });
    expect(screen.queryByRole('checkbox')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /^(log in|sign in|continue|import)/i }));

    expect(await screen.findByTestId('pasted-key-notice')).toHaveTextContent(/browser will use your private key/);
    expect(screen.getByTestId('pasted-key-notice')).toHaveTextContent(/extension/);
    expect(screen.getByTestId('pasted-key-notice')).toHaveTextContent(/signer app/);
    expect(loginWithNsec).not.toHaveBeenCalled();
    expect(localStorage.getItem('@nostr-wot/ui:nsec')).toBeNull();
    expect(everyStoredString()).not.toContain(nsec);

    fireEvent.click(screen.getByRole('button', { name: 'Continue with this key' }));
    await waitFor(() => expect(loginWithNsec).toHaveBeenCalledTimes(1));
    const [skHex, pkHex] = loginWithNsec.mock.calls[0] as [string, string];
    expect(pkHex).toBe(getPublicKey(sk));
    expect(skHex).toMatch(/^[0-9a-f]{64}$/);
    expect(everyStoredString()).not.toContain(nsec);
  });

  it('the key file a new account saved logs back in, behind the same notice as a pasted key', async () => {
    loginWithNsec.mockReturnValueOnce(new Promise<void>(() => {}));
    const sk = generateSecretKey();
    const file = new File([`Nostr private key (nsec)\n\n${nip19.nsecEncode(sk)}\n\nPublic key (npub)\n\n${nip19.npubEncode(getPublicKey(sk))}\n`], 'nostr-key.txt', { type: 'text/plain' });
    renderModal(['generate', 'import']);
    fireEvent.click(await screen.findByText('Use a backup or private key'));
    fireEvent.change(document.querySelector('input[type="file"]')!, { target: { files: [file] } });

    expect(await screen.findByTestId('pasted-key-notice')).toBeInTheDocument();
    expect(loginWithNsec).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Continue with this key' }));
    await waitFor(() => expect(loginWithNsec).toHaveBeenCalledTimes(1));
    expect((loginWithNsec.mock.calls[0] as [string, string])[1]).toBe(getPublicKey(sk));
    expect(await screen.findByRole('status')).toHaveTextContent('Connecting your account…');
    expect(document.querySelectorAll('.nui-signing-emblem')).toHaveLength(1);
    expect(screen.queryByRole('button')).toBeNull();
    expect(document.body.textContent).not.toContain(nip19.nsecEncode(sk));
    expect(everyStoredString()).not.toContain(nip19.nsecEncode(sk));
  });

  it('"Choose another method" drops the pasted key and returns to the methods', async () => {
    renderModal(['import', 'nip46']);
    fireEvent.click(await screen.findByText('Use a backup or private key'));
    fireEvent.change(await screen.findByPlaceholderText(/nsec1/), { target: { value: nip19.nsecEncode(generateSecretKey()) } });
    fireEvent.click(screen.getByRole('button', { name: /^(log in|sign in|continue|import)/i }));
    fireEvent.click(await screen.findByRole('button', { name: 'Choose another method' }));

    expect(await screen.findByText('Use a backup or private key')).toBeInTheDocument();
    expect(screen.queryByTestId('pasted-key-notice')).toBeNull();
    expect(loginWithNsec).not.toHaveBeenCalled();
  });

  it('keeps the generated key out of the DOM and storage until explicitly revealed', async () => {
    renderModal(['generate']);
    fireEvent.click(await screen.findByText(/create a new/i));
    const ack = await screen.findByRole('checkbox', { name: /saved my file/i });
    expect(screen.getAllByRole('checkbox')).toEqual([ack]);
    expect(document.body.textContent).not.toMatch(/nsec1/);
    fireEvent.click(screen.getByRole('button', { name: 'Show private key' }));
    expect(document.body.textContent).toMatch(/nsec1/);
    fireEvent.click(screen.getByRole('button', { name: 'Hide private key' }));
    expect(document.body.textContent).not.toMatch(/nsec1/);
    expect(ack).toBeDisabled();
    await saveNewKeyFile();
    fireEvent.click(ack);
    fireEvent.click(screen.getByRole('button', { name: /^continue$/i }));
    await screen.findByPlaceholderText('Builder, chef, occasional cyclist.');
    expect(localStorage.getItem('@nostr-wot/ui:nsec')).toBeNull();
    expect(everyStoredString()).not.toMatch(/nsec1/);
  });

  it('a NIP-46 QR pairing keeps its client key out of localStorage', async () => {
    renderModal(['nip46']);
    const nip46 = await screen.findByText(/Use a signer app/);
    fireEvent.click(nip46);
    await waitFor(() => expect(document.querySelector('.nui-qr svg, .nui-qr-wrap')).not.toBeNull(), { timeout: 3000 });

    expect(localStorage.getItem('@nostr-wot/ui:nip46')).toBeNull();
    expect(everyStoredString()).not.toMatch(/nsec1/);
  });
});
