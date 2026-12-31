vi.mock('@/hooks/session/useSession', async () => {
  const { sessionMock } = await import('@tests/support/mocks/session');
  const { userMetadataFixture } = await import('@tests/support/mocks/nostr-bridge');
  const { fakeBridge } = await import('@tests/support/fake-bridge');
  const { createSessionActions } = await import('@/services/session/actions');
  return sessionMock({
    useMyPubkey: () => 'a'.repeat(64),
    useMyLoginMethod: () => 'nip07',
    useSessionProfile: () => userMetadataFixture({ displayName: 'Alice', name: 'Alice', picture: 'https://cdn.example/alice.jpg', banner: 'https://cdn.example/banner.jpg' }),
    useSessionActions: () => createSessionActions(fakeBridge({}, { logout: (...args) => mockLogout(...args) })),
  });
});
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { LocaleProvider } from '@tests/support/intl';
import { ConfirmDialogHost } from '@/components/ui/overlays/ConfirmDialog';
import { DM_OPT_IN_STORAGE_KEY } from '@/constants/chat/dm';

const mockLogout = vi.hoisted(() => vi.fn());
const mockSelfPqState = vi.hoisted(() => vi.fn());

vi.mock('@/components/settings/privacy/WotSettings', () => ({
  default: () => <div data-testid="wot-settings" />,
}));

vi.mock('@/services/chat/pq/capability', () => ({
  selfPqState: (...args: unknown[]) => mockSelfPqState(...args),
}));

vi.mock('@/services/nostr-bridge', async () => {
  const { bridgeMock } = await import('@tests/support/mocks/nostr-bridge');
  return bridgeMock({
    nostrActions: {
      ensureUserMetadata: vi.fn().mockResolvedValue(undefined),
    },
    useUserMetadata: () => ({
      displayName: 'Alice', name: 'Alice',
      picture: 'https://cdn.example/alice.jpg',
      banner: 'https://cdn.example/banner.jpg',
      about: null,
      nip05: null, website: null, lud16: null, pubkey: 'a'.repeat(64),
    }),
  });
});

// Without this the relay-settings panel probes every configured relay for
// real: the suite opens WebSockets to public relays, which is slow, flaky
// and reaches outside the test environment.
const RELAY_STATUSES = {};
vi.mock('@/services/social/relay-status', () => ({
  subscribeRelayStatus: () => () => {},
  // The SAME object each call: `useSyncExternalStore` compares by identity.
  getRelayStatuses: () => RELAY_STATUSES,
  watchRelays: vi.fn(),
  probeRelay: vi.fn(),
  relayStatusSummary: () => ({ total: 0, connected: 0, state: 'unknown' }),
}));

vi.mock('@/components/media/library/MediaLibraryModal', () => ({
  default: ({ embedded }: { embedded?: boolean }) => <div data-testid="media-library-stub" data-embedded={embedded ? 'true' : 'false'} />,
}));

// Every test imports UserPanel lazily (so the mocks above are in place).
// Precompile the now-lazy settings graph: about two seconds
// alone, and far more under a full parallel run, which the first test used
// to pay inside its own time limit. Pay it once here, under a limit meant
// for compiling.
beforeAll(async () => {
  await import('@/app/[locale]/app/user-panel/UserPanel');
  await import('@/app/[locale]/app/user-panel/UserSettingsModal');
  await import('@/app/[locale]/app/settings/PreferencesPanel');
}, 120_000);

beforeEach(() => {
  mockSelfPqState.mockReset();
  mockSelfPqState.mockResolvedValue({
    canSend: false, capabilityUnknown: false, hasKeys: false, attestationPublished: false,
  });
});

describe('UserPanel personal media access', () => {
  beforeEach(() => mockLogout.mockClear());
  it('opens the media library inside the desktop settings workspace', async () => {
    const { default: UserPanel } = await import('@/app/[locale]/app/user-panel/UserPanel');
    render(
      <LocaleProvider initialLocale="en">
        <UserPanel pubkey={'a'.repeat(64)} isMe initialEditing onClose={() => {}} />
      </LocaleProvider>,
    );
    await screen.findByTestId('user-edit-modal');

    fireEvent.click(screen.getByTestId('desktop-media-library'));
    expect(await screen.findByTestId('media-library-stub')).toHaveAttribute('data-embedded', 'true');
    expect(screen.getByTestId('user-edit-modal')).toContainElement(screen.getByTestId('media-library-stub'));
  });

  it('shows the profile artwork together and logs out from settings', async () => {
    const { default: UserPanel } = await import('@/app/[locale]/app/user-panel/UserPanel');
    const onClose = vi.fn();
    render(
      <LocaleProvider initialLocale="en">
        <UserPanel pubkey={'a'.repeat(64)} isMe initialEditing onClose={onClose} />
        <ConfirmDialogHost />
      </LocaleProvider>,
    );
    await screen.findByTestId('user-edit-modal');

    // The banner and avatar are now a single clickable header: tapping
    // either opens the file picker, and the URL fields stay below it for
    // manual entry.
    const editor = await screen.findByTestId('profile-appearance-editor');
    expect(editor.querySelector('img')).toHaveAttribute('src', 'https://cdn.example/banner.jpg');
    expect(screen.getByTestId('edit-banner-tap')).toBeInTheDocument();
    expect(screen.getByTestId('edit-avatar-tap')).toBeInTheDocument();
    expect(screen.getByTestId('picture-url')).toHaveValue('https://cdn.example/alice.jpg');
    expect(screen.getByTestId('banner-url')).toHaveValue('https://cdn.example/banner.jpg');
    expect(screen.getByTestId('save-profile-button')).toHaveClass('lc-action', 'bg-lc-green');
    expect(screen.getByTestId('desktop-logout')).toHaveClass('bg-red-500/20', 'text-red-300', 'hover:bg-red-500/30');

    fireEvent.click(screen.getByTestId('desktop-logout'));
    expect(screen.getByRole('alertdialog')).toHaveTextContent('Signing out clears drafts');
    fireEvent.click(screen.getByTestId('confirm-dialog-cancel'));
    expect(onClose).not.toHaveBeenCalled();
    expect(mockLogout).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId('desktop-logout'));
    fireEvent.click(screen.getByTestId('confirm-dialog-confirm'));
    await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
    expect(mockLogout).toHaveBeenCalledOnce();
  });

  it('closes settings on Escape instead of falling back to the legacy profile card', async () => {
    const { default: UserPanel } = await import('@/app/[locale]/app/user-panel/UserPanel');
    const onClose = vi.fn();
    render(
      <LocaleProvider initialLocale="en">
        <UserPanel pubkey={'a'.repeat(64)} isMe initialEditing onClose={onClose} />
      </LocaleProvider>,
    );
    await screen.findByTestId('user-edit-modal');

    const editor = document.createElement('div');
    editor.setAttribute('role', 'dialog');
    editor.setAttribute('aria-modal', 'true');
    document.body.appendChild(editor);
    fireEvent.keyDown(document, { key: 'Escape' });
    editor.remove();
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.keyDown(document, { key: 'Escape' });

    expect(onClose).toHaveBeenCalledOnce();
  });
});

describe('PreferencesPanel appearance controls', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('includes shared app appearance controls', async () => {
    const { PreferencesPanel } = await import('@/app/[locale]/app/settings/PreferencesPanel');

    render(
      <LocaleProvider initialLocale="en">
        <PreferencesPanel />
      </LocaleProvider>,
    );

    // Appearance is its own settings section now - no collapsed submenu.
    expect(screen.getByTestId('appearance-accent-color')).toBeInTheDocument();
    expect(screen.getByTestId('appearance-background-color')).toBeInTheDocument();
    expect(screen.getByTestId('appearance-button-color')).toBeInTheDocument();
    expect(screen.getByTestId('desktop-download-backup')).toBeInTheDocument();
    expect(screen.getByTestId('developer-signature-test')).toBeInTheDocument();
    // Data on this device stacks before Advanced; its last action is the red one.
    expect(screen.getByTestId('local-data-remove-all')).toHaveClass('bg-red-600', 'text-white');
    expect(screen.getByTestId('desktop-developer-settings')).toBe(screen.getByTestId('desktop-developer-settings').parentElement?.lastElementChild);
  });

  it('includes a direct-message opt-in reset toggle', async () => {
    const { PreferencesPanel } = await import('@/app/[locale]/app/settings/PreferencesPanel');

    render(
      <LocaleProvider initialLocale="en">
        <PreferencesPanel />
      </LocaleProvider>,
    );

    const label = screen.getByText('Direct messages');
    const button = label.closest('label')?.querySelector('button');
    expect(button).toBeTruthy();

    fireEvent.click(button!);
    expect(JSON.parse(localStorage.getItem(DM_OPT_IN_STORAGE_KEY) ?? '{}')).toMatchObject({
      directMessagesEnabled: true,
    });
  });

  it('saves an arbitrary number of feed relays, not exactly three', async () => {
    // The old panel had three fixed slots and rejected any other count.
    const { PreferencesPanel } = await import('@/app/[locale]/app/settings/PreferencesPanel');

    render(
      <LocaleProvider initialLocale="en">
        <PreferencesPanel />
      </LocaleProvider>,
    );

    // Trim the default list down to a single relay - previously impossible.
    const removeButtons = screen.getAllByRole('button', { name: /^Remove/ });
    for (let i = removeButtons.length - 1; i > 0; i -= 1) {
      fireEvent.click(removeButtons[i]);
    }
    fireEvent.change(screen.getByLabelText('Feed relay 1'), { target: { value: 'wss://one.example' } });
    fireEvent.click(screen.getByTestId('social-relay-save'));

    expect(JSON.parse(localStorage.getItem('obelisk:preferences') ?? '{}')).toMatchObject({
      socialRelays: ['wss://one.example'],
    });
  });

  it('adds a fourth feed relay', async () => {
    const { PreferencesPanel } = await import('@/app/[locale]/app/settings/PreferencesPanel');

    render(
      <LocaleProvider initialLocale="en">
        <PreferencesPanel />
      </LocaleProvider>,
    );

    // Relative to whatever is configured - the preferences module is a
    // singleton, so an earlier test in this file may have changed the list.
    const before = screen.getAllByLabelText(/^Feed relay /).length;
    fireEvent.click(screen.getByTestId('social-relay-add'));
    const inputs = screen.getAllByLabelText(/^Feed relay /);
    expect(inputs).toHaveLength(before + 1);
    fireEvent.change(inputs[inputs.length - 1], { target: { value: 'wss://extra.example' } });
    fireEvent.click(screen.getByTestId('social-relay-save'));

    const stored = JSON.parse(localStorage.getItem('obelisk:preferences') ?? '{}');
    expect(stored.socialRelays).toContain('wss://extra.example');
    expect(stored.socialRelays).toHaveLength(before + 1);
  });

  it('renders preference labels from the configured language', async () => {
    const { PreferencesPanel } = await import('@/app/[locale]/app/settings/PreferencesPanel');

    render(
      <LocaleProvider initialLocale="es">
        <PreferencesPanel />
      </LocaleProvider>,
    );

    expect(screen.getByText('Idioma')).toBeInTheDocument();
    expect(screen.getByText('Mensajes directos')).toBeInTheDocument();
    expect(screen.getByText(/DMs encriptados de Nostr/i)).toBeInTheDocument();
  });
});

describe('post-quantum status row', () => {
  it('shows a checking state before selfPqState resolves', async () => {
    let resolve!: (v: unknown) => void;
    mockSelfPqState.mockReturnValue(new Promise((r) => { resolve = r; }));
    const { PreferencesPanel } = await import('@/app/[locale]/app/settings/PreferencesPanel');

    render(
      <LocaleProvider initialLocale="en">
        <PreferencesPanel />
      </LocaleProvider>,
    );

    expect(screen.getByText('Checking for post-quantum keys…')).toBeInTheDocument();
    resolve({ canSend: false, capabilityUnknown: false, hasKeys: false, attestationPublished: false });
  });

  it('explains the dead-end when keys are published but the signer reports nothing', async () => {
    mockSelfPqState.mockResolvedValue({
      canSend: false, capabilityUnknown: true, hasKeys: true, attestationPublished: true,
    });
    const { PreferencesPanel } = await import('@/app/[locale]/app/settings/PreferencesPanel');

    render(
      <LocaleProvider initialLocale="en">
        <PreferencesPanel />
      </LocaleProvider>,
    );

    // "Keys detected" alone would be the dead-end the UX audit found: the
    // user did everything right and nothing changes, unexplained.
    const row = await screen.findByTestId('pq-status-signer-unknown');
    expect(row).toHaveTextContent('Post-quantum keys detected on this account.');
    expect(row).toHaveTextContent('does not report post-quantum support');
    expect(mockSelfPqState).toHaveBeenCalledWith('a'.repeat(64), 'nip07');
  });

  it('confirms sending works once the signer advertises the pq scheme', async () => {
    mockSelfPqState.mockResolvedValue({
      canSend: true, capabilityUnknown: false, hasKeys: true, attestationPublished: true,
    });
    const { PreferencesPanel } = await import('@/app/[locale]/app/settings/PreferencesPanel');

    render(
      <LocaleProvider initialLocale="en">
        <PreferencesPanel />
      </LocaleProvider>,
    );

    const row = await screen.findByTestId('pq-status-ready');
    expect(row).toHaveTextContent('Your signer can send post-quantum messages.');
  });

  it('links to the guide when no keys are detected', async () => {
    mockSelfPqState.mockResolvedValue({
      canSend: false, capabilityUnknown: false, hasKeys: false, attestationPublished: false,
    });
    const { PreferencesPanel } = await import('@/app/[locale]/app/settings/PreferencesPanel');

    render(
      <LocaleProvider initialLocale="en">
        <PreferencesPanel />
      </LocaleProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText('No post-quantum keys detected on this account.')).toBeInTheDocument();
    });
    expect(screen.getByRole('link', { name: 'Set up post-quantum keys' })).toHaveAttribute(
      'href',
      '/guides/quantum-safe-dms',
    );
  });
});

describe('settings modal sections', () => {
  const open = async (initialTab?: 'profile' | 'preferences' | 'general' | 'notifications' | 'relays') => {
    const { default: UserPanel } = await import('@/app/[locale]/app/user-panel/UserPanel');
    render(
      <LocaleProvider initialLocale="en">
        <UserPanel pubkey={'a'.repeat(64)} isMe initialEditing initialTab={initialTab} onClose={() => {}} />
      </LocaleProvider>,
    );
    await screen.findByTestId('user-edit-modal');
  };

  it('lists every section in the sidebar and switches between them', async () => {
    await open();
    for (const id of ['general', 'appearance', 'notifications', 'relays', 'privacy', 'advanced']) {
      expect(screen.getByTestId(`settings-nav-${id}`)).toBeInTheDocument();
    }
    expect(screen.getByTestId('settings-section-profile')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('settings-nav-notifications'));
    expect(screen.getByTestId('settings-section-notifications')).toBeInTheDocument();
    expect(await screen.findByTestId('notification-settings')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('settings-nav-privacy'));
    expect(await screen.findByText('Direct messages')).toBeInTheDocument();
    expect(screen.getByTestId('settings-nav-privacy')).toHaveAttribute('aria-current', 'page');
  });

  it("the legacy 'preferences' tab lands on General", async () => {
    await open('preferences');
    expect(screen.getByTestId('settings-section-general')).toBeInTheDocument();
  });

  it('a deep link can land straight on Relays', async () => {
    await open('relays');
    expect(screen.getByTestId('settings-section-relays')).toBeInTheDocument();
  });

  it('nav items use SVG icons, not glyphs', async () => {
    await open();
    for (const id of ['general', 'appearance', 'notifications']) {
      expect(screen.getByTestId(`settings-nav-${id}`).querySelector('svg')).not.toBeNull();
    }
    expect(screen.getByTestId('desktop-logout').textContent).not.toContain('↪');
  });
});
