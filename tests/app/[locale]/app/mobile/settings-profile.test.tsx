vi.mock('@/hooks/session/useSession', async () => {
  const { sessionMock } = await import('@tests/support/mocks/session');
  const { fakeBridge } = await import('@tests/support/fake-bridge');
  const { createSessionActions } = await import('@/services/session/actions');
  return sessionMock({
    useMyPubkey: () => mockPubkey,
    useSessionProfile: () => mockMeta,
    useSessionActions: () => createSessionActions(fakeBridge({}, { logout: (...args) => mockLogout(...args), editUserMetadata: (...args) => mockPublishProfile(...args) })),
  });
});
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, act, waitFor } from '@testing-library/react';
import type { ReactElement } from 'react';
import { setDmOptInEnabled } from '@/services/chat/dm/opt-in';
import { DM_OPT_IN_STORAGE_KEY } from '@/constants/chat/dm';

// Bridge identity hooks back the profile screen - mock them so the test can
// drive the rendered values without a real relay connection.
const mockLogout = vi.fn();
const mockPublishProfile = vi.fn().mockResolvedValue(undefined);

let mockMeta: {
  pubkey: string;
  name: string | null;
  displayName: string | null;
  picture: string | null;
  banner: string | null;
  about: string | null;
  nip05: string | null;
  lud16: string | null;
  website: string | null;
} | null = null;
let mockPubkey: string | null = null;

vi.mock('@/services/nostr-bridge', async () => {
  const { bridgeMock } = await import('@tests/support/mocks/nostr-bridge');
  return { ...bridgeMock({
    nostrActions: {
      switchRelay: vi.fn(),
      removeRelay: vi.fn(),
      createGroup: vi.fn(),
      signEventTemplate: vi.fn(),
      ensureUserMetadata: vi.fn(),
    },
    useUserMetadata: () => mockMeta,
    useConfiguredRelays: () => ['wss://lacrypta-relay.obelisk.ar'],
    useCurrentRelayUrl: () => 'wss://lacrypta-relay.obelisk.ar',
  }), logoutPageSession: (...args: unknown[]) => mockLogout(...args) };
});

vi.mock('@nostr-wot/data/react', () => ({
  useFollows: () => null,
}));

// The preferences screen embeds SocialRelaySettings, whose mount effect calls
// `watchRelays(saved)`, and that probes every saved social relay through a
// real SimplePool. Relay health is SocialRelaySettings.test.tsx's subject,
// not this file's: here the panel only has to render.
// `useSyncExternalStore` compares snapshots by identity, so the empty status
// map has to be one object, not a fresh literal per call.
const NO_RELAY_STATUSES = vi.hoisted(() => ({}));
vi.mock('@/services/social/relay-status', () => ({
  getRelayStatuses: () => NO_RELAY_STATUSES,
  subscribeRelayStatus: () => () => {},
  probeRelay: vi.fn(),
  watchRelays: vi.fn(),
}));

vi.mock('@/services/relay/relay-info', () => ({
  faviconFor: (url: string) => `https://favicon/${url}`,
  fetchRelayInfo: vi.fn().mockResolvedValue(null),
}));

vi.mock('@/services/relay/relay-branding', () => ({
  publishBranding: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('@/hooks/relay/branding/useRelayBranding', () => ({
  useRelayBranding: () => ({}),
}));

vi.mock('@/services/relay/channel-layout', () => ({
  applyLayout: () => ({ categories: [], uncategorized: [] }),
  publishLayout: vi.fn().mockResolvedValue(undefined),
  newCategoryId: () => 'cat-test',
}));
vi.mock('@/hooks/relay/channel-layout/useChannelLayout', () => ({
  useChannelLayout: () => ({ categories: [], channels: [], updatedAt: 0 }),
}));
vi.mock('@/hooks/relay/operator/useRelayOperatorPubkey', () => ({
  useRelayOperatorPubkey: () => null,
}));

vi.mock('@/components/media/upload/BlossomImageInput', () => ({
  default: ({ label }: { label: string }) => <div data-testid={`blossom-${label.toLowerCase()}`}>{label}</div>,
}));

vi.mock('@/services/media/blossom', () => ({
  uploadToBlossom: vi.fn().mockResolvedValue('https://blossom.example/img.jpg'),
  BlossomUploadError: class extends Error {},
}));

vi.mock('@/components/admin/relay-admin/RelayAdminPanel', () => ({
  default: () => <div data-testid="relay-admin-panel-stub" />,
}));

vi.mock('@/components/media/library/MediaLibraryModal', () => ({
  default: () => <div data-testid="media-library-stub" />,
}));

vi.mock("@/components/chat/profile/NostrProfile", () => ({
  default: ({ pubkey, settingsMode, onEditProfile, onSwitchAccount }: { pubkey: string; settingsMode?: boolean; onEditProfile?: () => void; onSwitchAccount?: () => void }) => (
    <div data-testid="settings-profile-explorer" data-pubkey={pubkey} data-settings-mode={settingsMode ? "true" : "false"}>
      <button data-testid="edit-profile-btn" onClick={onEditProfile}>Edit profile</button>
      <button data-testid="profile-account-switch" onClick={onSwitchAccount}>Switch account</button>
      <button data-testid="profile-tab-posts">Posts</button>
      <button data-testid="profile-tab-replies">Replies</button>
      <button data-testid="profile-tab-media">Media</button>
      <button data-testid="profile-create-post">Create post</button>
    </div>
  ),
}));

import { LocaleProvider } from '@tests/support/intl';
import { ConfirmDialogHost } from '@/components/ui/overlays/ConfirmDialog';
import type { Locale } from '@/i18n/index';
import { EditProfileScreen } from '@/app/[locale]/app/mobile/screens/profile/EditProfileScreen';
import { SettingsPrefsScreen } from '@/app/[locale]/app/mobile/screens/settings/SettingsPrefsScreen';
import { SettingsProfileScreen } from '@/app/[locale]/app/mobile/screens/settings/SettingsProfileScreen';
function renderWithLocale(ui: ReactElement, locale: Locale = 'en') {
  return render(<LocaleProvider initialLocale={locale}>{ui}</LocaleProvider>);
}

const PUBKEY = '1'.repeat(64);

beforeEach(() => {
  localStorage.clear();
  setDmOptInEnabled(false);
  // The relay's invite API (`useCanInvite`): no such API unless a test says so.
  vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 404 })));
  mockPubkey = PUBKEY;
  mockMeta = {
    pubkey: PUBKEY,
    name: 'Fabricio',
    displayName: 'Fabricio',
    picture: 'https://example.com/avatar.jpg',
    banner: 'https://example.com/banner.jpg',
    about: 'Building Obelisk on Nostr.',
    nip05: 'fabri@hodl.ar',
    lud16: 'fabri@walletofsatoshi.com',
    website: 'https://obelisk.ar',
  };
});

afterEach(() => {
  mockLogout.mockReset();
  mockPublishProfile.mockReset().mockResolvedValue(undefined);
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("SettingsProfileScreen", () => {
  it('keeps the session on back or cancel, and signs out once when explicitly confirmed', async () => {
    renderWithLocale(<SettingsProfileScreen go={vi.fn()} />);
    const open = () => fireEvent.click(screen.getByTestId('profile-account-switch'));
    open();
    expect(screen.getByRole('dialog')).toHaveTextContent('backup or signer');
    expect(screen.getByTestId('profile-account-switch').closest('[inert]')).not.toBeNull();
    expect(screen.getByRole('dialog').parentElement).toHaveStyle({ zIndex: '60' });
    window.history.back();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.getByTestId('profile-account-switch').closest('[inert]')).toBeNull();
    open();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(mockLogout).not.toHaveBeenCalled();
    open();
    fireEvent.click(screen.getByTestId('confirm-account-switch'));
    await waitFor(() => expect(mockLogout).toHaveBeenCalledOnce());
  });
  it("reuses the shared profile explorer with owner controls", () => {
    const go = vi.fn();
    renderWithLocale(<SettingsProfileScreen go={go} />);

    expect(screen.getByTestId("settings-profile-explorer")).toHaveAttribute("data-pubkey", PUBKEY);
    expect(screen.getByTestId("settings-profile-explorer")).toHaveAttribute("data-settings-mode", "true");
    expect(screen.getByTestId("profile-tab-posts")).toBeInTheDocument();
    expect(screen.getByTestId("profile-tab-replies")).toBeInTheDocument();
    expect(screen.getByTestId("profile-tab-media")).toBeInTheDocument();
    expect(screen.getByTestId("profile-create-post")).toBeInTheDocument();
    expect(screen.queryByTestId("mobile-profile-media-library")).not.toBeInTheDocument();
    expect(screen.queryByTestId("disconnect-btn")).not.toBeInTheDocument();
    expect(screen.queryByText("Open in another client")).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId("edit-profile-btn"));
    expect(go).toHaveBeenCalledWith("profile-edit");
  });
});

describe("SettingsPrefsScreen", () => {
  it('shows language controls in preferences', () => {
    render(
      <LocaleProvider initialLocale="en">
        <SettingsPrefsScreen go={vi.fn()} />
      </LocaleProvider>,
    );

    expect(screen.getByTestId('language-preference')).toBeTruthy();
    expect(screen.getByTestId('language-option-en')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('mobile-download-backup')).toBeInTheDocument();
    expect(screen.getByTestId('mobile-developer-submenu')).toBeInTheDocument();
  });

  it('loads the invite allowance only after explicit authorization', async () => {
    // Its own account: the invite status is cached per relay and account.
    mockPubkey = '2'.repeat(64);
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({
      pubkey: mockPubkey, admitted: true, can_mint: true, is_admin: false,
      codes_left: 2, admits_left: 5, admits_used: 0, codes: [],
    }), { status: 200 })));
    renderWithLocale(<SettingsPrefsScreen go={vi.fn()} />);

    fireEvent.click(await screen.findByTestId('mobile-invites-submenu'));
    expect(await screen.findByTestId('relay-invite-settings')).toBeInTheDocument();
    expect(screen.queryByTestId('relay-invites-quota')).toBeNull();
    fireEvent.click(screen.getByTestId('manage-invites'));
    expect(await screen.findByTestId('relay-invites-quota')).toHaveTextContent('5 of 5 left');
  });

  it('keeps the invite picker available without probing the active relay', async () => {
    renderWithLocale(<SettingsPrefsScreen go={vi.fn()} />);
    await act(async () => { await Promise.resolve(); });
    expect(screen.getByTestId('language-preference')).toBeInTheDocument();
    expect(screen.getByTestId('mobile-invites-submenu')).toBeInTheDocument();
  });

  it("keeps media management and disconnect in preferences", async () => {
    renderWithLocale(<SettingsPrefsScreen go={vi.fn()} />);

    fireEvent.click(screen.getByTestId("mobile-media-library"));
    expect(await screen.findByTestId("media-library-stub")).toBeInTheDocument();

    fireEvent.click(screen.getByTestId("disconnect-btn"));
    expect(mockLogout).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId("disconnect-confirm"));
    await waitFor(() => expect(mockLogout).toHaveBeenCalledTimes(1));
  });

  it('opens Data on this device from mobile preferences, and asks before removing', async () => {
    localStorage.setItem('obelisk:preferences', '{}');
    renderWithLocale(<><SettingsPrefsScreen go={vi.fn()} /><ConfirmDialogHost /></>);

    fireEvent.click(screen.getByTestId('mobile-local-data-submenu'));
    expect(await screen.findByTestId('local-data-panel')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('local-data-remove-all'));
    await act(async () => {});
    expect(screen.getByTestId('confirm-dialog')).toHaveTextContent('Remove everything from this device?');
    fireEvent.click(screen.getByTestId('confirm-dialog-cancel'));
    await act(async () => {});
    expect(localStorage.getItem('obelisk:preferences')).toBe('{}');

    fireEvent.click(screen.getByTestId('local-data-back'));
    expect(screen.getByTestId('mobile-local-data-submenu')).toBeInTheDocument();
  });

  it("lets users enable or reset DM opt-in from preferences", () => {
    render(
      <LocaleProvider initialLocale="en">
        <SettingsPrefsScreen go={vi.fn()} />
      </LocaleProvider>,
    );

    expect(screen.getByTestId('mobile-dm-opt-in-toggle')).toHaveAttribute('aria-checked', 'false');

    fireEvent.click(screen.getByText('Direct messages').closest('button')!);

    expect(screen.getByTestId('mobile-dm-opt-in-toggle')).toHaveAttribute('aria-checked', 'true');
    expect(JSON.parse(localStorage.getItem(DM_OPT_IN_STORAGE_KEY) ?? '{}')).toMatchObject({
      directMessagesEnabled: true,
    });
  });

  it('hides duplicate relay switching and opens appearance as a submenu', async () => {
    renderWithLocale(<SettingsPrefsScreen go={vi.fn()} />);

    expect(screen.queryByText('Relays · 1')).not.toBeInTheDocument();
    expect(screen.queryByTestId('appearance-controls')).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId('mobile-appearance-submenu'));
    expect(await screen.findByTestId('appearance-controls')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Appearance' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.queryByTestId('appearance-controls')).not.toBeInTheDocument();
    expect(screen.getByTestId('mobile-appearance-submenu')).toBeInTheDocument();
  });

  it('opens relay logging and the signature test on a separate developer screen', async () => {
    renderWithLocale(<SettingsPrefsScreen go={vi.fn()} />);
    expect(screen.queryByTestId('request-mock-signatures')).toBeNull();
    fireEvent.click(screen.getByTestId('mobile-developer-submenu'));
    expect((await screen.findByTestId('mobile-developer-relay-debug-toggle')).closest('details')).toBeNull();
    expect(screen.getByTestId('request-mock-signatures')).toBeVisible();
    fireEvent.click(screen.getByTestId('prefs-detail-back'));
    expect(screen.queryByTestId('developer-signature-test')).toBeNull();
  });

  it('renders preferences from the configured language', () => {
    render(
      <LocaleProvider initialLocale="es">
        <SettingsPrefsScreen go={vi.fn()} />
      </LocaleProvider>,
    );

    // The header names the screen now that the Perfil/Preferencias tab
    // pair is gone; back to the profile is the arrow beside it.
    expect(screen.getByRole('heading', { name: 'Preferencias' })).toBeTruthy();
    expect(screen.getByTestId('prefs-back')).toBeTruthy();
    expect(screen.queryByText('Relays · 1')).toBeNull();
    expect(screen.getByText('Apariencia')).toBeTruthy();
    expect(screen.getByText('Mensajes directos')).toBeTruthy();
    expect(screen.getByText(/DMs encriptados de Nostr/i)).toBeTruthy();
  });
});

describe('EditProfileScreen', () => {
  it('hydrates inputs from the current user metadata', () => {
    renderWithLocale(<EditProfileScreen go={vi.fn()} />);
    expect((screen.getByTestId('edit-name') as HTMLInputElement).value).toBe('Fabricio');
    expect((screen.getByTestId('edit-about') as HTMLTextAreaElement).value).toBe('Building Obelisk on Nostr.');
  });

  it('publishes via publishProfile and pops back on save', async () => {
    const go = vi.fn();
    renderWithLocale(<EditProfileScreen go={go} />);
    fireEvent.change(screen.getByTestId('edit-name'), { target: { value: 'Fabricio v2' } });
    fireEvent.change(screen.getByTestId('edit-about'), { target: { value: 'New bio' } });
    await act(async () => {
      fireEvent.click(screen.getByTestId('save-profile'));
    });
    await waitFor(() => expect(mockPublishProfile).toHaveBeenCalledTimes(1));
    const opts = mockPublishProfile.mock.calls[0][0];
    expect(opts.name).toBe('Fabricio v2');
    expect(opts.displayName).toBe('Fabricio v2');
    expect(opts.about).toBe('New bio');
    expect(go).toHaveBeenCalledWith('settings-profile', 'back');
  });

  it('offers URL fields for the picture and banner next to the tap-to-upload header', () => {
    // Mobile already had tap-the-banner / tap-the-avatar, but no way to
    // paste a link to an image hosted elsewhere.
    renderWithLocale(<EditProfileScreen go={vi.fn()} />);
    expect(screen.getByTestId('edit-banner-tap')).toBeInTheDocument();
    expect(screen.getByTestId('edit-avatar-tap')).toBeInTheDocument();
    expect(screen.getByTestId('edit-picture-url')).toBeInTheDocument();
    expect(screen.getByTestId('edit-banner-url')).toBeInTheDocument();
  });

  it('publishes a pasted picture URL', async () => {
    renderWithLocale(<EditProfileScreen go={vi.fn()} />);
    fireEvent.change(screen.getByTestId('edit-picture-url'), {
      target: { value: 'https://cdn.example/new.png' },
    });
    await act(async () => {
      fireEvent.click(screen.getByTestId('save-profile'));
    });
    await waitFor(() => expect(mockPublishProfile).toHaveBeenCalledTimes(1));
    expect(mockPublishProfile.mock.calls[0][0].picture).toBe('https://cdn.example/new.png');
  });

  it('blocks save when the display name is empty', () => {
    renderWithLocale(<EditProfileScreen go={vi.fn()} />);
    fireEvent.change(screen.getByTestId('edit-name'), { target: { value: '   ' } });
    const saveBtn = screen.getByTestId('save-profile') as HTMLButtonElement;
    expect(saveBtn.disabled).toBe(true);
  });
});

describe('EditProfileScreen accessibility', () => {
  it('names every profile field by its visible label', () => {
    renderWithLocale(<EditProfileScreen go={vi.fn()} />);
    expect(screen.getByLabelText('Display name')).toBe(screen.getByTestId('edit-name'));
    expect(screen.getByLabelText('About')).toBe(screen.getByTestId('edit-about'));
    expect(screen.getByLabelText('NIP-05')).toHaveAttribute('placeholder', 'you@example.com');
    expect(screen.getByLabelText('Lightning address')).toHaveAttribute('inputmode', 'email');
    expect(screen.getByLabelText('Picture')).toHaveClass('setup-input');
    expect(screen.getByLabelText('Banner')).toHaveClass('setup-input');
    expect(screen.getByLabelText('Website')).toHaveAttribute('inputmode', 'url');
  });
});
