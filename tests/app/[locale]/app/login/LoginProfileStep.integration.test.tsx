/**
 * Integration test against the REAL @nostr-wot/ui login widget.
 *
 * Exercise the actual SDK handoff, including typing, navigation and media.
 */
import { fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { nip19, verifyEvent } from 'nostr-tools';
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex } from '@noble/hashes/utils.js';
import { BLOSSOM_IMAGE_HOSTS, BLOSSOM_IMAGE_SERVERS } from '@/constants/media/blossom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { lastKeyFileName, saveNewKeyFile } from '@tests/support/login-key-file';
import LoginModal from '@/app/[locale]/app/login/LoginModal';
import AccountSetup from '@/app/[locale]/app/login/AccountSetup';
import { fakeBridge } from '@tests/support/fake-bridge';
import { renderWithBridge } from '@tests/support/render-with-bridge';

const renderLocalized = (ui: React.ReactElement) => renderWithBridge(
  ui, fakeBridge({ isLoggedIn: false, myPubkey: null }, { loginWithNsec: vi.fn(), loginWithNip07: vi.fn(), loginWithBunker: vi.fn() }),
);

const push = vi.hoisted(() => vi.fn());
const publish = vi.fn((_relays: string[], _event: { content: string }) => [Promise.resolve('ok')]);

vi.mock('@/i18n/navigation', async () => (await import('@tests/support/mocks/i18n-navigation')).navigationMock({ useRouter: () => ({ push }) }));

vi.mock('@nostr-wot/data', async (importOriginal) => ({
  ...await importOriginal<typeof import('@nostr-wot/data')>(),
  getPool: () => ({ publish }),
}));
const png = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRuoAAAAASUVORK5CYII='), c => c.charCodeAt(0));
const hash = bytesToHex(sha256(png));
const refused = { ok: false, status: 401, text: async () => 'Pubkey not authorized by any storage rule' };
function pick(kind: string, type = 'image/png') {
  const file = new File([png], 'pixel.png', { type });
  Object.defineProperty(file, 'arrayBuffer', { value: async () => png.slice().buffer });
  fireEvent.change(document.querySelector(`[data-kind="${kind}"] input`)!, { target: { files: [file] } });
}

afterEach(() => { vi.unstubAllGlobals(); publish.mockClear(); });

async function gotoProfileStep(rendered = renderLocalized(<LoginModal methods={['generate']} />)) {

  const generate = await screen.findByText(/create a new/i, {}, { timeout: 3000 });
  fireEvent.click(generate);

  const ack = await screen.findByRole('checkbox', { name: /saved my file/i }, { timeout: 3000 });
  expect(ack).toBeDisabled();
  await saveNewKeyFile();
  fireEvent.click(ack);
  fireEvent.click(await screen.findByRole('button', { name: /^continue$/i }));

  return await rendered.findByPlaceholderText('Builder, chef, occasional cyclist.');
}

describe('generated-profile step (real SDK)', () => {
  it('returns to backup and drops the previous draft when the generated identity changes', async () => {
    const onDraftChange = vi.fn();
    const setup = (seed: number) => <AccountSetup controls={{
      nsec: nip19.nsecEncode(new Uint8Array(32).fill(seed)), downloaded: true, acknowledged: true,
      download: vi.fn(), acknowledge: vi.fn(), back: vi.fn(), finish: vi.fn(),
    }} onDraftChange={onDraftChange} />;
    const view = renderLocalized(setup(1));
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    fireEvent.change(screen.getByLabelText('Display name'), { target: { value: 'First account' } });
    const upload = vi.fn((_url, init: RequestInit) => new Promise((_, reject) => {
      init.signal!.addEventListener('abort', () => reject(init.signal!.reason));
    }));
    vi.stubGlobal('fetch', upload);
    pick('picture');
    await waitFor(() => expect(upload).toHaveBeenCalledOnce());
    view.rerender(setup(2));
    expect(upload.mock.calls[0][1].signal?.aborted).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(screen.getByLabelText('Display name')).toHaveValue('');
    expect(screen.getByRole('button', { name: /save profile/i })).toBeEnabled();
    expect(upload).toHaveBeenCalledOnce();
    expect(onDraftChange).not.toHaveBeenCalled();
  });

  it('keeps the same backup, suggested name and draft when reviewing the previous step', async () => {
    const about = await gotoProfileStep();
    const name = screen.getByLabelText('Display name') as HTMLInputElement;
    fireEvent.click(screen.getByRole('button', { name: /suggest another name/i }));
    const suggestion = name.placeholder;
    expect(suggestion).toBeTruthy();
    fireEvent.change(name, { target: { value: 'Alicia' } });
    expect(screen.queryByRole('button', { name: /suggest another name/i })).toBeNull();
    fireEvent.change(about, { target: { value: 'My bio' } });
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByRole('checkbox')).toBeChecked();
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(screen.getByLabelText('Display name')).toHaveValue('Alicia');
    expect(screen.getByDisplayValue('My bio')).toBeVisible();
    fireEvent.change(screen.getByLabelText('Display name'), { target: { value: '' } });
    expect(screen.getByPlaceholderText(suggestion)).toBeVisible();
  });

  it('keeps the draft on three signed storage rejections and allows finishing without a photo', async () => {
    await gotoProfileStep();
    const upload = vi.fn().mockResolvedValue(refused);
    vi.stubGlobal('fetch', upload);
    expect(document.body).toHaveTextContent(BLOSSOM_IMAGE_HOSTS);
    fireEvent.change(screen.getByLabelText('Display name'), { target: { value: 'Alicia' } });
    pick('picture', 'text/plain');
    expect(screen.getByRole('alert')).toHaveTextContent('Choose an image file');
    expect(upload).not.toHaveBeenCalled();
    pick('picture');
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('None of the image servers confirmed'));
    expect(upload.mock.calls.map(([url]) => new URL(url).origin)).toEqual(BLOSSOM_IMAGE_SERVERS);
    expect(screen.getByLabelText('Display name')).toHaveValue('Alicia');
    expect(publish).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: /save profile/i }));
    await screen.findByTestId('generated-npub-step');
    await waitFor(() => expect(publish).toHaveBeenCalledOnce());
    expect(JSON.parse(publish.mock.calls[0][1].content)).not.toHaveProperty('picture');
  });

  it('retries with the backed-up key, serializes uploads and publishes the complete profile once', async () => {
    await gotoProfileStep();
    const upload = vi.fn();
    vi.stubGlobal('fetch', upload);
    const urls = BLOSSOM_IMAGE_SERVERS.map(host => `${host}/${hash}.png`);
    for (const [i, kind] of ['picture', 'banner'].entries()) {
      const url = urls[i + 1];
      for (let n = 0; n <= i; n++) upload.mockResolvedValueOnce(refused);
      upload.mockResolvedValueOnce({ ok: true, json: async () => ({ url, sha256: hash, size: png.length, type: 'image/png', uploaded: 1_700_000_000 }) });
      pick(kind);
      pick(kind);
      expect(screen.getByRole('button', { name: /save profile/i })).toBeDisabled();
      await waitFor(() => expect(document.querySelector(`[data-kind="${kind}"] img`)).toHaveAttribute('src', url));
    }
    expect(upload).toHaveBeenCalledTimes(5);
    for (const [url, init] of upload.mock.calls) {
      const event = JSON.parse(atob(init.headers.Authorization.slice(6).replaceAll('-', '+').replaceAll('_', '/')));
      expect(verifyEvent(event)).toBe(true);
      expect(event.kind).toBe(24242);
      expect(event.tags).toContainEqual(['server', new URL(url).hostname]);
      expect(lastKeyFileName).toBe(`obelisk-${nip19.npubEncode(event.pubkey)}.txt`);
    }
    const name = (screen.getByLabelText('Display name') as HTMLInputElement).placeholder;
    fireEvent.click(screen.getByRole('button', { name: /save profile/i }));
    await screen.findByTestId('generated-npub-step');
    await waitFor(() => expect(publish).toHaveBeenCalledOnce());
    const event = publish.mock.calls[0][1];
    expect(JSON.parse(event.content)).toMatchObject({ name, picture: urls[1], banner: urls[2] });
  });

  it('cancels the in-flight request when signup closes before the server answers', async () => {
    const view = renderLocalized(<LoginModal methods={['generate']} />);
    await gotoProfileStep(view);
    const upload = vi.fn((_url, init: RequestInit) => new Promise((_, reject) => {
      init.signal!.addEventListener('abort', () => reject(init.signal!.reason));
    }));
    vi.stubGlobal('fetch', upload);
    pick('picture');
    await waitFor(() => expect(upload).toHaveBeenCalledOnce());
    view.unmount();
    expect(upload.mock.calls[0][1].signal?.aborted).toBe(true);
    await Promise.resolve();
    expect(upload).toHaveBeenCalledOnce();
    expect(publish).not.toHaveBeenCalled();
  });

  it('lets the user type their display name', async () => {
    await gotoProfileStep();
    const user = userEvent.setup();

    const nameInput = document.querySelector<HTMLInputElement>('[data-obelisk-name]');
    expect(nameInput).not.toBeNull();

    await user.type(nameInput!, 'Fabricio');
    await waitFor(() => expect(nameInput!.value).toBe('Fabricio'));
  });

  it('lets the user type the about/description', async () => {
    const aboutInput = await gotoProfileStep();
    const user = userEvent.setup();

    await user.type(aboutInput, 'hello world');
    await waitFor(() => expect((aboutInput as HTMLInputElement).value).toBe('hello world'));
  });

  it('keeps focus in the field being typed into', async () => {
    // The regression: each keystroke re-rendered LoginModal, which re-rendered
    // the SDK profile step and let its autofocused name input steal focus, so
    // only the first character of any word ever landed.
    const aboutInput = await gotoProfileStep();
    const user = userEvent.setup();

    await user.type(aboutInput, 'ab');
    expect(document.activeElement).toBe(aboutInput);
  });
});
