vi.mock('@/hooks/session/useSession', async () => {
  const { sessionMock } = await import('@tests/support/mocks/session');
  const { userMetadataFixture } = await import('@tests/support/mocks/nostr-bridge');
  const { fakeBridge } = await import('@tests/support/fake-bridge');
  const { createSessionActions } = await import('@/services/session/actions');
  return sessionMock({
    useMyPubkey: () => 'a'.repeat(64),
    useSessionProfile: () => userMetadataFixture({ displayName: 'Alice' }),
    useSessionActions: () => createSessionActions(fakeBridge({}, {})),
  });
});
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useChatStore } from '@/store/chat';
import type { JsGroup } from '@/services/nostr-bridge';
import type { ChannelLayout } from '@/services/relay/channel-layout';
import { LocaleProvider } from '@tests/support/intl';
import { useNotificationsStore, NOTIFICATIONS_INITIAL } from '@/store/notifications';
import { useReadStateStore, READ_STATE_INITIAL } from '@/store/read-state';
import { ManageLayoutModal } from '@/app/[locale]/app/modals/layout/ManageLayoutModal';
import { ManageMemberRow } from '@/app/[locale]/app/modals/channel-settings/ManageMemberRow';
import { RelayBrandingModal } from '@/app/[locale]/app/modals/relay/RelayBrandingModal';
import { RelaySettingsModal } from '@/app/[locale]/app/modals/relay/RelaySettingsModal';
import { RelayTopBar } from '@/app/[locale]/app/panes/topbar/RelayTopBar';
import { SidebarMe } from '@/app/[locale]/app/panes/sidebar/SidebarMe';
// Test the settings destination, independently of cold Vite compilation of the lazy bundle.
import '@/app/[locale]/app/user-panel/UserSettingsModal';
import ForumTagsEditor from '@/components/chat/forum/ForumTagsEditor';
import type { JsForumTag } from '@/services/nostr-bridge';

/** These modals read their copy from the dictionary now. */
const renderLocalized = (ui: React.ReactElement) => render(
  <LocaleProvider initialLocale="en">{ui}</LocaleProvider>,
);


const mockRemovePermission = vi.fn();
const mockRemoveUser = vi.fn();

vi.mock('@/services/nostr-bridge', async () => {
  const { bridgeMock, userMetadataFixture } = await import('@tests/support/mocks/nostr-bridge');
  return bridgeMock({
    // The header carries the relay-status pill now.
    useConnectionState: () => 'Connected',
    useRelayAccess: () => 'ok',
    useUserMetadata: () => userMetadataFixture({ displayName: 'Alice' }),
    getBridgeImpl: () => null,
    nostrActions: {
      ensureUserMetadata: () => Promise.resolve(),
      removePermission: (...a: unknown[]) => mockRemovePermission(...a),
      removeUser: (...a: unknown[]) => mockRemoveUser(...a),
    },
  });
});

// Without this the header's relay pill probes relays for real, opening
// WebSockets to public relays from the test run.
const EMPTY_STATUSES = {};
vi.mock('@/services/social/relay-status', () => ({
  subscribeRelayStatus: () => () => {},
  getRelayStatuses: () => EMPTY_STATUSES,
  watchRelays: vi.fn(),
  probeRelay: vi.fn(),
  relayStatusSummary: () => ({ total: 3, connected: 3, state: 'connected' }),
}));

vi.mock('@/services/relay/relay-info', () => ({
  faviconFor: (url: string) => `https://favicon/${url}`,
  fetchRelayInfo: vi.fn().mockResolvedValue(null),
}));

describe('SidebarMe', () => {
  beforeEach(() => useChatStore.setState(useChatStore.getInitialState()));

  it('shows the name, settings and sign-out inline by default', () => {
    renderLocalized(<SidebarMe />);
    expect(screen.getByTestId('sidebar-profile-handle').parentElement).not.toHaveClass('hidden');
    const actions = screen.getByTestId('user-settings-button').parentElement;
    expect(actions).not.toHaveClass('sr-only');
    expect(actions).toContainElement(screen.getByTestId('sidebar-logout'));
  });

  it('reveals both actions on hover or keyboard focus in the compact card', () => {
    renderLocalized(<SidebarMe collapsible />);
    expect(screen.getByTestId('sidebar-profile-handle').parentElement).toHaveClass('hidden', 'group-hover/me:flex', 'group-focus-within/me:flex');
    const actions = screen.getByTestId('user-settings-button').parentElement;
    expect(actions).toContainElement(screen.getByTestId('sidebar-logout'));
    // Returning focus from a confirmation must be able to reveal the actions again.
    expect(actions).toHaveClass('sr-only', 'group-hover/me:not-sr-only', 'group-focus-within/me:not-sr-only');
    expect(actions).not.toHaveClass('hidden');
  });

  it('keeps the avatar visible while collapsed', () => {
    renderLocalized(<SidebarMe collapsible />);
    expect(screen.getByTestId('sidebar-profile-button')).toBeInTheDocument();
  });

  it('never shows raw hex under the name: NIP-05 or a short npub', () => {
    renderLocalized(<SidebarMe />);
    const handle = screen.getByTestId('sidebar-profile-handle').textContent ?? '';
    expect(handle).toMatch(/^npub1/);
    expect(handle).not.toContain('a'.repeat(12));
  });

  it('the gear opens settings on Preferences (General), not the profile editor', async () => {
    renderLocalized(<SidebarMe />);
    fireEvent.click(screen.getByTestId('user-settings-button'));
    expect(await screen.findByTestId('settings-section-general')).toBeInTheDocument();
    expect(screen.getByTestId('user-settings-button').querySelector('svg')).not.toBeNull();
  });

  it('opens my profile in the shared anchored preview', () => {
    renderLocalized(<SidebarMe />);
    fireEvent.click(screen.getByTestId('sidebar-profile-button'), { clientX: 120, clientY: 700 });

    expect(useChatStore.getState().profilePopupPubkey).toBe('a'.repeat(64));
    expect(useChatStore.getState().profilePopupAnchor).toEqual({ x: 120, y: 700 });
  });
});

describe('RelaySettingsModal', () => {
  it('shows an SVG icon for every server settings destination', () => {
    renderLocalized(<RelaySettingsModal onClose={vi.fn()} onBranding={vi.fn()} onEmojis={vi.fn()} onLayout={vi.fn()} onMembers={vi.fn()} onRoles={vi.fn()} />);

    expect(screen.getAllByTestId(/^server-settings-icon-/)).toHaveLength(5);
    expect(screen.getAllByTestId(/^server-settings-icon-/).every((icon) => icon.querySelector('svg'))).toBe(true);
  });

  it('routes the roles entry to the roles admin surface', () => {
    const onRoles = vi.fn();
    renderLocalized(<RelaySettingsModal onClose={vi.fn()} onBranding={vi.fn()} onEmojis={vi.fn()} onLayout={vi.fn()} onMembers={vi.fn()} onRoles={onRoles} />);

    fireEvent.click(screen.getByText('Roles & ranks'));

    expect(onRoles).toHaveBeenCalled();
  });
});

describe('RelayBrandingModal', () => {
  it('reuses the channel settings appearance layout for relay basics', () => {
    renderLocalized(
      <RelayBrandingModal
        relayUrl="wss://relay.test"
        branding={{ name: 'Obelisk', description: 'A relay', icon: 'https://cdn/icon.png', banner: 'https://cdn/banner.png', updatedAt: 1 }}
        onClose={vi.fn()}
      />,
    );

    expect(screen.getByTestId('channel-appearance-preview')).toBeInTheDocument();
    expect(screen.getByDisplayValue('Obelisk')).toBeInTheDocument();
    expect(screen.getByDisplayValue('A relay')).toBeInTheDocument();
    expect(screen.queryByText('Access')).not.toBeInTheDocument();
    expect(screen.queryByText('Channel type')).not.toBeInTheDocument();
  });
});

describe('ManageLayoutModal', () => {
  it('moves a grabbed channel into the dropped category', () => {
    const layout: ChannelLayout = {
      categories: [
        { id: 'general', name: 'General', position: 0 },
        { id: 'voice', name: 'Voice', position: 1 },
      ],
      channels: [{ id: 'chat', categoryId: 'general', position: 0 }],
      updatedAt: 0,
    };
    const channels: JsGroup[] = [{
      id: 'chat', name: 'Chat', about: null, picture: null, banner: null,
      isPublic: true, isHidden: false, isRestricted: false, isOpen: true,
      parent: null, kind: 'text', forumTags: [], topics: [],
    }];
    renderLocalized(<ManageLayoutModal relayUrl="wss://relay.test" layout={layout} channels={channels} onClose={vi.fn()} />);

    const transfer = { effectAllowed: '' };
    fireEvent.dragStart(screen.getByLabelText('Grab channel Chat'), { dataTransfer: transfer });
    fireEvent.dragOver(screen.getByTestId('layout-category-voice'), { dataTransfer: transfer });
    fireEvent.drop(screen.getByTestId('layout-category-voice'), { dataTransfer: transfer });

    expect(screen.getByTestId('layout-category-voice')).toContainElement(screen.getByTestId('layout-channel-chat'));
    expect(screen.getByLabelText('Grab category General')).toHaveAttribute('draggable', 'true');
  });
});


describe('RelayTopBar help popover', () => {
  const RELAY = 'wss://relay.test';

  function renderTopBar() {
    return render(
      <LocaleProvider initialLocale="en">
        <RelayTopBar relay={RELAY} />
      </LocaleProvider>,
    );
  }

  beforeEach(() => {
    useNotificationsStore.setState({ ...NOTIFICATIONS_INITIAL });
    useReadStateStore.setState({ ...READ_STATE_INITIAL });
  });

  it('opens an in-place panel instead of navigating away to /help', () => {
    renderTopBar();
    expect(screen.queryByTestId('help-popover')).toBeNull();

    fireEvent.click(screen.getByLabelText('Help'));

    expect(screen.getByTestId('help-popover')).toBeTruthy();
  });

  it('lists the help topics and a view-more pill', () => {
    renderTopBar();
    fireEvent.click(screen.getByLabelText('Help'));

    const topics = screen.getAllByTestId(/^help-popover-topic-/);
    expect(topics).toHaveLength(5);
    expect(topics.map((a) => a.getAttribute('href'))).toEqual([
      '/guides/what-is-obelisk',
      '/guides/how-obelisk-works',
      '/guides/admin-cli',
      '/guides/bitcoin-zaps',
      '/help/local-data',
    ]);

    const viewMore = screen.getByTestId('help-popover-view-more');
    expect(viewMore.getAttribute('href')).toBe('/guides');
    // "pill" == fully rounded, per the La Crypta convention.
    expect(viewMore.className).toContain('rounded-full');
  });

  it('gives every guide an SVG icon and the tips button real contrast', () => {
    renderTopBar();
    fireEvent.click(screen.getByLabelText('Help'));
    for (const slug of ['what-is-obelisk', 'how-obelisk-works', 'admin-cli', 'bitcoin-zaps', 'local-data']) {
      expect(screen.getByTestId(`help-topic-icon-${slug}`).querySelector('svg')).not.toBeNull();
    }
    const replay = screen.getByTestId('help-popover-replay-hints');
    // Design rule: an actionable control is white text with a visible border, never muted grey.
    expect(replay.className).toContain('text-lc-white');
    expect(replay.className).not.toContain('text-lc-muted');
    expect(replay.className).toContain('border');
  });

  it('wraps each topic in its own card container', () => {
    renderTopBar();
    fireEvent.click(screen.getByLabelText('Help'));

    const topics = screen.getAllByTestId(/^help-popover-topic-/);
    expect(topics).toHaveLength(5);
    // Each option is a discrete lc-card, not a flat menu row.
    expect(topics.every((a) => a.className.includes('lc-card'))).toBe(true);
    // Cards need a recessed well behind them, otherwise .lc-card's #171717
    // is identical to the popover's own bg-lc-dark and they vanish.
    const well = topics[0].closest('[data-help-popover] > div');
    expect(well?.className).toContain('bg-lc-black');
  });

  it('closes on Escape', () => {
    renderTopBar();
    fireEvent.click(screen.getByLabelText('Help'));
    expect(screen.getByTestId('help-popover')).toBeTruthy();

    fireEvent.keyDown(document, { key: 'Escape' });

    expect(screen.queryByTestId('help-popover')).toBeNull();
  });

  it('never shows the help and notification panels at once', () => {
    renderTopBar();

    fireEvent.click(screen.getByLabelText('Notifications'));
    expect(screen.getByTestId('notif-tabs')).toBeTruthy();

    fireEvent.click(screen.getByLabelText('Help'));

    expect(screen.getByTestId('help-popover')).toBeTruthy();
    expect(screen.queryByTestId('notif-tabs')).toBeNull();
  });
});

describe('RelayTopBar notification controls', () => {
  const RELAY = 'wss://relay.test';

  function renderTopBar() {
    return render(
      <LocaleProvider initialLocale="en">
        <RelayTopBar relay={RELAY} />
      </LocaleProvider>,
    );
  }

  beforeEach(() => {
    useNotificationsStore.setState({ ...NOTIFICATIONS_INITIAL });
    useReadStateStore.setState({ ...READ_STATE_INITIAL });
  });

  it('renders mark-read and clear as pills when there is something to act on', () => {
    useNotificationsStore.setState({
      mentionsByRelay: {
        [RELAY]: [{
          id: 'm1',
          relay: RELAY,
          channelId: 'ch1',
          senderPubkey: 'b'.repeat(64),
          preview: 'hey @me',
          createdAt: Date.now(),
        }],
      },
    });

    renderTopBar();
    fireEvent.click(screen.getByLabelText('Notifications'));

    expect(screen.getByTestId('notif-mark-read').className).toContain('rounded-full');
    expect(screen.getByTestId('notif-clear').className).toContain('rounded-full');
  });

  it('hides both controls when the visible stream is empty', () => {
    renderTopBar();
    fireEvent.click(screen.getByLabelText('Notifications'));

    expect(screen.queryByTestId('notif-mark-read')).toBeNull();
    expect(screen.queryByTestId('notif-clear')).toBeNull();
  });
});

describe('ManageMemberRow', () => {
  const PK = 'd'.repeat(64);
  beforeEach(() => {
    mockRemovePermission.mockReset();
    mockRemoveUser.mockReset();
  });

  const renderRow = (isAdmin = false) =>
    render(
      <LocaleProvider initialLocale="en">
        <ManageMemberRow groupId="g1" pubkey={PK} isAdmin={isAdmin} />
      </LocaleProvider>,
    );

  it('labels the role with a badge rather than a bare emoji', () => {
    renderRow(true);
    expect(screen.getByText('Admin')).toBeTruthy();
    renderRow(false);
    expect(screen.getByText('Member')).toBeTruthy();
  });

  it('shows an npub, not a raw hex prefix', () => {
    renderRow();
    const npub = screen.getByTestId(`member-npub-${PK}`);
    expect(npub.textContent).toMatch(/^npub1/);
    expect(npub.textContent).not.toContain('dddddddd');
  });

  it('asks inline before removing, and only acts on confirm', () => {
    // Regression: this used to be a blocking `window.confirm`.
    renderRow();
    fireEvent.click(screen.getByTestId(`member-remove-${PK}`));
    expect(mockRemoveUser).not.toHaveBeenCalled();

    expect(screen.getByTestId(`member-confirm-${PK}`)).toBeTruthy();
    fireEvent.click(screen.getByTestId(`member-confirm-ok-${PK}`));
    expect(mockRemoveUser).toHaveBeenCalledWith('g1', PK);
  });

  it('cancelling the confirm does nothing and restores the row', () => {
    renderRow();
    fireEvent.click(screen.getByTestId(`member-remove-${PK}`));
    fireEvent.click(screen.getByTestId(`member-confirm-cancel-${PK}`));
    expect(mockRemoveUser).not.toHaveBeenCalled();
    expect(screen.getByTestId(`member-remove-${PK}`)).toBeTruthy();
  });

  it('demote strips only the admin permission', () => {
    renderRow(true);
    fireEvent.click(screen.getByTestId(`member-demote-${PK}`));
    fireEvent.click(screen.getByTestId(`member-confirm-ok-${PK}`));
    expect(mockRemovePermission).toHaveBeenCalledWith('g1', PK, ['admin']);
    expect(mockRemoveUser).not.toHaveBeenCalled();
  });

  it('offers no demote action for a plain member', () => {
    renderRow(false);
    expect(screen.queryByTestId(`member-demote-${PK}`)).toBeNull();
  });
});

describe('ForumTagsEditor', () => {
  const tag = (over: Partial<JsForumTag> = {}): JsForumTag => ({
    id: 't1', name: 'Hardware', emoji: null, color: null, ...over,
  });

  it('new tags start with no colour override, so one is derived', () => {
    const onChange = vi.fn();
    renderLocalized(<ForumTagsEditor value={[]} onChange={onChange} />);
    fireEvent.click(screen.getByTestId('forum-tag-add'));
    expect(onChange).toHaveBeenCalledWith([
      expect.objectContaining({ name: '', emoji: null, color: null }),
    ]);
  });

  it('picking a swatch sets that palette key', () => {
    const onChange = vi.fn();
    renderLocalized(<ForumTagsEditor value={[tag()]} onChange={onChange} />);
    fireEvent.click(screen.getByTestId('forum-tag-color-t1'));
    fireEvent.click(screen.getByTestId('forum-tag-color-opt-amber'));
    expect(onChange).toHaveBeenCalledWith([expect.objectContaining({ color: 'amber' })]);
  });

  it('Auto clears the override back to a derived colour', () => {
    const onChange = vi.fn();
    renderLocalized(<ForumTagsEditor value={[tag({ color: 'amber' })]} onChange={onChange} />);
    fireEvent.click(screen.getByTestId('forum-tag-color-t1'));
    fireEvent.click(screen.getByTestId('forum-tag-color-auto-t1'));
    expect(onChange).toHaveBeenCalledWith([expect.objectContaining({ color: null })]);
  });

  it('previews the chip exactly as members will see it', () => {
    renderLocalized(<ForumTagsEditor value={[tag({ color: 'amber' })]} onChange={vi.fn()} />);
    const preview = screen.getByTestId('forum-tag-preview-t1');
    expect(preview.textContent).toContain('Hardware');
    expect(preview.style.color).toBe('rgb(251, 191, 36)');
  });

  it('shows no preview until the tag is named', () => {
    renderLocalized(<ForumTagsEditor value={[tag({ name: '' })]} onChange={vi.fn()} />);
    expect(screen.queryByTestId('forum-tag-preview-t1')).toBeNull();
  });
});
