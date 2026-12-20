/**
 * Integration test against the REAL @nostr-wot/ui login widget.
 *
 * Exercise the actual SDK handoff, including typing, navigation and media.
 */
import { fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { getPublicKey, nip19 } from 'nostr-tools';
import { uploadToBlossom } from '@/services/media/blossom';
import { describe, expect, it, vi } from 'vitest';
import { lastKeyFileName, saveNewKeyFile } from '@tests/support/login-key-file';
import LoginModal from '@/app/[locale]/app/login/LoginModal';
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
vi.mock('@/services/media/blossom', () => ({ uploadToBlossom: vi.fn() }));

async function gotoProfileStep() {
  renderLocalized(<LoginModal methods={['generate']} />);

  const generate = await screen.findByText(/create a new/i, {}, { timeout: 3000 });
  fireEvent.click(generate);

  const ack = await screen.findByRole('checkbox', { name: /saved my file/i }, { timeout: 3000 });
  expect(ack).toBeDisabled();
  await saveNewKeyFile();
  fireEvent.click(ack);
  fireEvent.click(await screen.findByRole('button', { name: /^continue$/i }));

  return await screen.findByPlaceholderText('Builder, chef, occasional cyclist.');
}

describe('generated-profile step (real SDK)', () => {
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

  it('uploads with the backed-up key, serializes uploads and publishes the complete profile once', async () => {
    publish.mockClear();
    await gotoProfileStep();
    const upload = vi.mocked(uploadToBlossom);
    const pick = (kind: string, type = 'image/png') => fireEvent.change(document.querySelector(`[data-kind="${kind}"] input`)!, {
      target: { files: [new File(['x'], 'image.png', { type })] },
    });
    pick('picture', 'text/plain');
    expect(screen.getByRole('alert')).toHaveTextContent('Choose an image file');
    expect(upload).not.toHaveBeenCalled();
    upload.mockRejectedValueOnce(new Error('failed'));
    pick('picture');
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Upload failed'));
    for (const kind of ['picture', 'banner']) {
      const url = `https://example.com/${kind}.png`;
      upload.mockResolvedValueOnce(url);
      pick(kind);
      expect(screen.getByRole('button', { name: /save profile/i })).toBeDisabled();
      await waitFor(() => expect(document.querySelector(`[data-kind="${kind}"] img`)).toHaveAttribute('src', url));
    }
    const key = upload.mock.calls.at(-1)?.[1] as Uint8Array;
    expect(lastKeyFileName).toBe(`obelisk-${nip19.npubEncode(getPublicKey(key))}.txt`);
    const name = (screen.getByLabelText('Display name') as HTMLInputElement).placeholder;
    fireEvent.click(screen.getByRole('button', { name: /save profile/i }));
    await screen.findByTestId('generated-npub-step');
    await waitFor(() => expect(publish).toHaveBeenCalledOnce());
    const event = publish.mock.calls[0][1];
    expect(JSON.parse(event.content)).toMatchObject({ name, picture: 'https://example.com/picture.png', banner: 'https://example.com/banner.png' });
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
