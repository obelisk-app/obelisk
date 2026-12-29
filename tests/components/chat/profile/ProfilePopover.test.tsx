vi.mock('@/hooks/session/useSession', async () => {
  const { sessionMock } = await import('@tests/support/mocks/session');
  const readProfile: typeof import('@/services/nostr-bridge')['useUserMetadata'] = () => bridge.metadata;
  return sessionMock({
    useMyPubkey: () => me.pubkey,
    useSessionProfile: () => readProfile((() => me.pubkey)()),
  });
});
import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import ProfilePopover from '@/components/chat/profile/ProfilePopover';
import { useChatStore } from '@/store/chat';
import { useMessageZapStore } from '@/store/chat/message-zap';
import { LocaleProvider } from '@tests/support/intl';

const bridge = vi.hoisted(() => ({
  members: [] as Array<{ pubkey: string; displayName: string; picture?: string; nip05?: string; role: 'admin' | 'member' }>,
  metadata: null as null | {
    pubkey: string;
    name: string | null;
    displayName: string | null;
    picture: string | null;
    about: string | null;
    nip05: string | null;
    banner: string | null;
    lud16: string | null;
    website: string | null;
  },
}));

const me = vi.hoisted(() => ({ pubkey: null as string | null }));
const social = vi.hoisted(() => vi.fn());
vi.mock('@/hooks/social/profile/useSocialProfile', () => ({ useSocialProfile: social }));

vi.mock('@/services/nostr-bridge', async () => {
  const { bridgeMock } = await import('@tests/support/mocks/nostr-bridge');
  return bridgeMock({
    useGroupMemberInfo: () => bridge.members,
    nostrActions: { ensureUserMetadata: vi.fn().mockResolvedValue(undefined) },
    useUserMetadata: () => bridge.metadata,
  });
});

vi.mock('@nostr-wot/data', () => ({
  formatPubkey: vi.fn((pubkey: string) => `${pubkey.slice(0, 8)}…`),
  hexToNpub: vi.fn((pubkey: string) => `npub1${pubkey}`),
}));

// The popover verifies the handle against `.well-known/nostr.json`; the
// network is not under test here, the three rendered states are.
const nip05 = vi.hoisted(() => ({
  state: 'unchecked' as 'unchecked' | 'checking' | 'verified' | 'unverified',
  calls: [] as Array<[string, string | null | undefined, string | undefined]>,
}));
vi.mock('@/hooks/identity/useNip05Status', () => ({
  useNip05Status: (pubkey: string, handle: string | null | undefined, mode?: string) => {
    nip05.calls.push([pubkey, handle, mode]);
    return nip05.state;
  },
}));

const PUBKEY = 'a'.repeat(64);

function renderProfile(onClose = vi.fn(), onExplore = vi.fn(), onMessage?: (pubkey: string) => void) {
  render(
    <LocaleProvider initialLocale="en">
      <ProfilePopover pubkey={PUBKEY} onClose={onClose} onExplore={onExplore} onMessage={onMessage} />
    </LocaleProvider>,
  );
}

describe('ProfilePopover', () => {
  it('shows all relay roles without channel membership and updates live', () => {
    bridge.members = [];
    bridge.metadata = null;
    const roles = [
      { id: 'mod', name: 'Moderator', tier: 10, color: '#abcdef', emoji: '⭐' },
      { id: 'og', name: 'Original', tier: 1, color: '#123456', emoji: '' },
    ];
    useChatStore.setState({ rolesByPubkey: { [PUBKEY]: roles } });
    renderProfile();
    const badges = screen.getByTestId('profile-roles').querySelectorAll('[data-role-id]');
    expect(Array.from(badges, (badge) => badge.getAttribute('data-role-id'))).toEqual(['mod', 'og']);
    expect(badges[0]).toHaveTextContent('⭐Moderator');
    act(() => useChatStore.setState({ rolesByPubkey: { [PUBKEY]: [roles[1]] } }));
    expect(screen.queryByText('Moderator')).not.toBeInTheDocument();
    expect(screen.getByText('Original')).toBeInTheDocument();
    act(() => useChatStore.setState({ rolesByPubkey: {} }));
    expect(screen.queryByTestId('profile-roles')).not.toBeInTheDocument();
  });

  beforeEach(() => {
    social.mockReset().mockReturnValue(null);
    me.pubkey = null;
    nip05.state = 'unchecked';
    nip05.calls = [];
    useChatStore.setState({ ...useChatStore.getInitialState(), activeChannelId: 'group' });
    bridge.members = [{
      pubkey: PUBKEY,
      displayName: 'AndyCreed',
      picture: 'https://example.com/pic.jpg',
      role: 'admin',
    }];
    bridge.metadata = {
      pubkey: PUBKEY,
      name: 'andy',
      displayName: 'AndyCreed',
      picture: 'https://example.com/pic.jpg',
      banner: 'https://example.com/banner.jpg',
      nip05: 'andycreed@example.com',
      about: 'Building stuff',
      lud16: null,
      website: null,
    };
  });

  it('closes expanded media on Escape while keeping the profile open', () => {
    const onClose = vi.fn();
    renderProfile(onClose);
    fireEvent.click(screen.getByTestId('profile-banner').querySelector('button')!);
    expect(screen.getByTestId('profile-media-lightbox').parentElement).toBe(document.body);
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByTestId('profile-media-lightbox')).not.toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('combines relay membership with kind:0 profile metadata', () => {
    renderProfile();
    expect(screen.getByTestId('profile-name')).toHaveTextContent('AndyCreed');
    expect(screen.getByTestId('profile-handle')).toHaveTextContent('andycreed@example.com');
    expect(screen.getByTestId('profile-about')).toHaveTextContent('Building stuff');
    expect(screen.getByText('Admin')).toBeInTheDocument();
  });

  it('keeps the selected public search result visible without community metadata', () => {
    bridge.members = [];
    bridge.metadata = null;
    social.mockReturnValue({ pubkey: PUBKEY, createdAt: 2, displayName: 'Maria Sol',
      picture: 'https://example.org/m.jpg', nip05: 'maria.sol@example.org' });
    renderProfile();
    expect(social).toHaveBeenCalledWith(PUBKEY);
    expect(screen.getByTestId('profile-name')).toHaveTextContent('Maria Sol');
    expect(screen.getByTestId('profile-nip05')).toHaveTextContent('maria.sol@example.org');
    expect(screen.getByTestId('profile-name-row').querySelector('img')).toHaveAttribute('src', 'https://example.org/m.jpg');
    expect(screen.queryByTestId('profile-roles')).toBeNull();
  });

  describe('NIP-05 handle', () => {
    // A kind-0 `nip05` is free text. The badge used to be drawn on the bare
    // string, so `nip05: "jack@cash.app"` looked verified in every popover.
    it('asks for verification, because the reader opened this profile', () => {
      renderProfile();
      expect(nip05.calls.at(-1)).toEqual([PUBKEY, 'andycreed@example.com', 'verify']);
    });

    it('shows the handle muted with no badge before the check completes', () => {
      nip05.state = 'unchecked';
      renderProfile();
      const handle = screen.getByTestId('profile-nip05');
      expect(handle).toHaveAttribute('data-state', 'unchecked');
      expect(handle.className).toContain('text-lc-muted');
      expect(handle.className).not.toContain('text-lc-green');
      expect(handle.querySelector('svg')).toBeNull();
      expect(handle.querySelector('[role="status"]')).toBeNull();
    });

    it('shows a spinner, not a badge, while the lookup is in flight', () => {
      nip05.state = 'checking';
      renderProfile();
      const handle = screen.getByTestId('profile-nip05');
      expect(handle.querySelector('[role="status"]')).toBeInTheDocument();
      expect(handle.querySelector('svg')).toBeNull();
      expect(handle.className).not.toContain('text-lc-green');
    });

    it('shows the green check only once the pair is verified', () => {
      nip05.state = 'verified';
      renderProfile();
      const handle = screen.getByTestId('profile-nip05');
      expect(handle).toHaveAttribute('data-state', 'verified');
      expect(handle.className).toContain('text-lc-green');
      expect(handle.querySelector('svg')).toBeInTheDocument();
    });

    it('keeps a failed or mismatched claim muted with no badge', () => {
      nip05.state = 'unverified';
      renderProfile();
      const handle = screen.getByTestId('profile-nip05');
      expect(handle).toHaveAttribute('data-state', 'unverified');
      expect(handle).toHaveTextContent('andycreed@example.com');
      expect(handle.className).toContain('text-lc-muted');
      expect(handle.querySelector('svg')).toBeNull();
      expect(handle.querySelector('[role="status"]')).toBeNull();
    });
  });

  it('renders the kind:0 banner', () => {
    renderProfile();
    const banner = screen.getByTestId('profile-banner').querySelector('img');
    expect(banner?.getAttribute('src')).toContain('banner.jpg');
    expect(banner).toHaveAttribute('referrerpolicy', 'no-referrer');
  });

  it('falls back to a short npub without relay or profile data', () => {
    bridge.members = [];
    bridge.metadata = null;
    renderProfile();
    expect(screen.getByTestId('profile-handle')).toHaveTextContent('npub1');
  });

  it('closes from the backdrop', () => {
    const onClose = vi.fn();
    renderProfile(onClose);
    fireEvent.click(screen.getByTestId('profile-popover-backdrop'));
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('stays a viewport overlay inside the mobile shell', () => {
    renderProfile();
    expect(screen.getByTestId('profile-popover-backdrop')).toHaveClass('fixed', 'z-[100]', 'items-center', 'justify-center');
    expect(readFileSync(join(process.cwd(), 'src/app/[locale]/app/mobile/mobile-shell.css'), 'utf8'))
      .toContain('.obelisk-mobile > :not(.fixed)');
  });

  it('does not close from panel content', () => {
    const onClose = vi.fn();
    renderProfile(onClose);
    fireEvent.click(screen.getByTestId('profile-popover'));
    expect(onClose).not.toHaveBeenCalled();
  });

  it('opens the full feed only from Explore profile', () => {
    const onClose = vi.fn();
    const onExplore = vi.fn();
    renderProfile(onClose, onExplore);
    fireEvent.click(screen.getByTestId('profile-explore-btn'));
    expect(onClose).toHaveBeenCalledOnce();
    expect(onExplore).toHaveBeenCalledWith(PUBKEY);
  });

  it('anchors beside the clicked user and opens messages internally', () => {
    const onClose = vi.fn();
    const onMessage = vi.fn();
    const height = vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(300);
    const width = vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(384);
    useChatStore.getState().openProfilePopup(PUBKEY, { x: 100, y: 700 });
    renderProfile(onClose, vi.fn(), onMessage);

    expect(screen.getByTestId('profile-popover')).toHaveStyle({ left: '112px', top: '392px' });
    fireEvent.click(screen.getByTestId('profile-message-btn'));
    expect(onClose).toHaveBeenCalledOnce();
    expect(onMessage).toHaveBeenCalledWith(PUBKEY);
    height.mockRestore();
    width.mockRestore();
  });

  it('shows the npub ending with a copy icon instead of an njump link', () => {
    renderProfile();
    expect(screen.getByTestId('profile-copy-npub-btn')).toHaveTextContent('npub1aaaaa…aaaa');
    expect(screen.getByTestId('profile-handle')).toContainElement(screen.getByTestId('profile-copy-npub-btn'));
    expect(screen.getByTestId('profile-popover')).not.toHaveClass('overflow-y-auto');
    expect(screen.queryByTestId('profile-open-nostr-btn')).not.toBeInTheDocument();
    expect(screen.getByTestId('profile-name-row')).toContainElement(screen.getByTestId('profile-zap-btn'));
    // Mute / block live in the ⋯ menu now, not as a second row of buttons.
    expect(screen.queryByTestId('profile-mute-btn')).toBeNull();
    fireEvent.click(screen.getByTestId('profile-more-button'));
    expect(screen.getByTestId('profile-menu-mute')).toBeInTheDocument();
    expect(screen.getByTestId('profile-menu-block')).toBeInTheDocument();
  });

  it('my own card offers Edit profile and Preferences, and no zap', async () => {
    me.pubkey = PUBKEY;
    const { OPEN_SETTINGS_EVENT } = await import('@/constants/settings/open-settings');
    const seen: string[] = [];
    const listener = (e: Event) => seen.push((e as CustomEvent).detail.section);
    window.addEventListener(OPEN_SETTINGS_EVENT, listener);
    const onClose = vi.fn();
    renderProfile(onClose);
    expect(screen.queryByTestId('profile-zap-btn')).toBeNull();
    fireEvent.click(screen.getByTestId('profile-edit-btn'));
    fireEvent.click(screen.getByTestId('profile-preferences-btn'));
    expect(seen).toEqual(['profile', 'general']);
    expect(onClose).toHaveBeenCalledTimes(2);
    window.removeEventListener(OPEN_SETTINGS_EVENT, listener);
  });

  it('zap opens the dialog and closes; without a channel it does nothing', () => {
    useMessageZapStore.setState({ target: null });
    const onClose = vi.fn();
    renderProfile(onClose);
    fireEvent.click(screen.getByTestId('profile-zap-btn'));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(useMessageZapStore.getState().target).toMatchObject({ recipientPubkey: PUBKEY, displayName: 'AndyCreed' });
    useChatStore.setState({ activeChannelId: null });
    fireEvent.click(screen.getByTestId('profile-zap-btn'));
    expect(onClose).toHaveBeenCalledTimes(1);
    useMessageZapStore.getState().close();
  });

  it('message and explore close the card and hand the key over', () => {
    const onClose = vi.fn();
    const onExplore = vi.fn();
    const onMessage = vi.fn();
    renderProfile(onClose, onExplore, onMessage);
    fireEvent.click(screen.getByTestId('profile-message-btn'));
    expect(onMessage).toHaveBeenCalledWith(PUBKEY);
    fireEvent.click(screen.getByTestId('profile-explore-btn'));
    expect(onExplore).toHaveBeenCalledWith(PUBKEY);
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('the bio draws custom emoji from the relay set', () => {
    useChatStore.setState({ serverEmojis: { logo: 'https://x/logo.png' } });
    bridge.metadata = { ...bridge.metadata!, about: 'hi :logo: there' };
    renderProfile();
    const about = screen.getByTestId('profile-about');
    expect(about.querySelector('img')).toHaveAttribute('src', 'https://x/logo.png');
    expect(about.textContent).toBe('hi  there');
  });

  it('the ⋯ trigger is an SVG icon button and its menu rows carry icons', () => {
    renderProfile();
    const trigger = screen.getByTestId('profile-more-button');
    expect(trigger.textContent).not.toContain('⋯');
    expect(trigger.querySelector('svg')).not.toBeNull();
    fireEvent.click(trigger);
    for (const id of ['profile-menu-share', 'profile-menu-copy-link', 'profile-menu-copy-npub', 'profile-menu-copy-hex', 'profile-menu-mute', 'profile-menu-block']) {
      expect(screen.getByTestId(id).querySelector('svg')).not.toBeNull();
    }
    expect(screen.getByTestId('profile-more-menu').className).toContain('p-1.5');
  });
});
