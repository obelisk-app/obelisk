import { fireEvent, screen, waitFor } from '@testing-library/react';
import type { JsUserMetadata } from '@/services/nostr-bridge';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Event as NostrEvent } from 'nostr-tools';
import { fakeBridge } from '@tests/support/fake-bridge';
import { userMetadataFixture } from '@tests/support/mocks/nostr-bridge';
import { renderWithBridge } from '@tests/support/render-with-bridge';

/**
 * These used to mock `SimplePool` directly, because the component opened its
 * own pool in a mount effect. It doesn't any more (reads go through the
 * shared social core), so the seam moved to `@/services/social/feed` and
 * `@/services/social/pool`, which is also where it belongs: the test now asserts
 * what the component asks for, not which socket library it happens to use.
 */

const socialMocks = vi.hoisted(() => ({
  profileNotes: [] as NostrEvent[],
  loadProfileFeed: vi.fn(),
  subscribeSocial: vi.fn(() => () => {}),
  publishNote: vi.fn(),
  publishReply: vi.fn(),
  publishReaction: vi.fn(),
  publishRepost: vi.fn(),
  ensureCounts: vi.fn().mockResolvedValue(undefined),
}));

const bridgeMocks = vi.hoisted(() => ({
  ensureUserMetadata: vi.fn().mockResolvedValue(undefined),
  publishEvent: vi.fn(),
  myPubkey: 'b'.repeat(64),
  contactEvent: null as NostrEvent | null,
  contactsReady: true,
  metadata: null as Partial<JsUserMetadata> | null,
}));

vi.mock('@/services/social/pool', () => ({
  subscribeSocial: socialMocks.subscribeSocial,
  querySocial: vi.fn().mockResolvedValue([]),
  socialRelays: () => ['wss://one.example'],
  applySocialRelays: vi.fn(),
  initSocial: vi.fn(),
  importNip65Relays: vi.fn().mockResolvedValue([]),
  SOCIAL_SDK_CACHE_NAMESPACE: 'obelisk-social-sdk/',
  // The relay-status watcher the toolbar pill starts reads these.
  poolEvents: {},
  socialPool: () => ({
    listConnectionStatus: () => new Map(),
    ensureRelay: vi.fn().mockResolvedValue({ connected: true, onclose: () => {} }),
    seenOn: new Map(),
  }),
}));

vi.mock('@/services/social/engagement', () => ({
  ensureCounts: socialMocks.ensureCounts,
  getCounts: vi.fn().mockReturnValue({ reactionCount: 0, repostCount: 0, zapTotalSats: 0, replyCount: 0 }),
  subscribeCounts: () => () => {},
  recordRepost: vi.fn(),
  ZERO_COUNTS: { reactionCount: 0, repostCount: 0, zapTotalSats: 0, replyCount: 0 },
}));

vi.mock('@/services/social/publish', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/social/publish')>();
  return {
    ...actual,
    publishNote: socialMocks.publishNote,
    publishReply: socialMocks.publishReply,
    publishReaction: socialMocks.publishReaction,
    publishRepost: socialMocks.publishRepost,
  };
});

vi.mock('@/services/social/feed', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/social/feed')>();
  return {
    ...actual,
    loadProfileFeed: socialMocks.loadProfileFeed,
    loadFollowingFeed: vi.fn().mockResolvedValue([]),
    loadGlobalFeed: vi.fn().mockResolvedValue([]),
  };
});

/**
 * `NoteThread` (opened by the reply-count test below) reads through the SDK's
 * own fetchers rather than `@/services/social/pool`, so the pool mock above never
 * reached it: `fetchNote` / `fetchThread` fell through to `@nostr-wot/data`'s
 * lazily created default `SimplePool` and dialled relay.damus.io, nos.lol,
 * relay.nostr.band, relay.primal.net and relay.snort.social from inside a unit
 * test. Whether the connect completed before the worker was torn down was a
 * matter of load, which is how one all-green run exited 1 on an unhandled
 * undici `Event`. The transport is stubbed here; `tests/support/setup.ts` now also
 * refuses any real socket so this cannot creep back in silently.
 */
vi.mock('@nostr-wot/data', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@nostr-wot/data')>();
  return {
    ...actual,
    fetchNote: vi.fn(async () => null),
    fetchThread: vi.fn(async () => []),
  };
});

vi.mock('@/components/chat/message/MessageContent', () => ({
  default: ({ content }: { content: string }) => <div>{content}</div>,
}));

import NostrProfile from '@/components/chat/profile/NostrProfile';
import { flushFeedCacheWrites } from '@/services/social/cache';

const AUTHOR = 'a'.repeat(64);

const note = (id: string, content: string, tags: string[][] = [], createdAt = 1000): NostrEvent => ({
  id,
  pubkey: AUTHOR,
  content,
  created_at: createdAt,
  tags,
  kind: 1,
  sig: '',
});

/**
 * The real hooks over a fake bridge seeded from `bridgeMocks` at render
 * time; the profile shown (and the reader's own) carries `metadata`.
 */
function renderProfile(props: Partial<React.ComponentProps<typeof NostrProfile>> = {}) {
  const meta = (pubkey: string) => userMetadataFixture({ pubkey, ...(bridgeMocks.metadata ?? {
    displayName: 'Alice',
    name: 'alice',
    picture: 'https://example.com/avatar.jpg',
    banner: 'https://example.com/banner.jpg',
    nip05: 'alice@example.com',
    about: 'hello from nostr',
  }) });
  const bridge = fakeBridge({
    currentRelayUrl: 'wss://relay.example',
    myPubkey: bridgeMocks.myPubkey,
    myContactList: bridgeMocks.contactEvent,
    myContactListReady: bridgeMocks.contactsReady,
    userMetadata: { [AUTHOR]: meta(AUTHOR), [bridgeMocks.myPubkey]: meta(bridgeMocks.myPubkey) },
  }, { publishEvent: bridgeMocks.publishEvent, ensureUserMetadata: bridgeMocks.ensureUserMetadata });
  return renderWithBridge(
    <NostrProfile pubkey={AUTHOR} onClose={props.onClose ?? vi.fn()} {...props} />,
    bridge,
  );
}

beforeEach(() => {
  flushFeedCacheWrites();
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({ following: 98, followers: 184 })));
  window.localStorage.clear();
  vi.clearAllMocks();
  bridgeMocks.metadata = null;
  socialMocks.loadProfileFeed.mockResolvedValue([]);
  socialMocks.subscribeSocial.mockReturnValue(() => {});
  bridgeMocks.myPubkey = 'b'.repeat(64);
  bridgeMocks.contactEvent = null;
  bridgeMocks.contactsReady = true;
});

describe('NostrProfile', () => {
  it('loads people only after opening a count, retries, and navigates to a selected profile', async () => {
    const other = 'c'.repeat(64);
    const onOpenProfile = vi.fn();
    renderProfile({ mainView: true, onOpenProfile });
    await screen.findByText('184');
    const url = `/api/profile-connections?pubkey=${AUTHOR}&list=followers&cursor=0`;
    expect(fetch).not.toHaveBeenCalledWith(url, expect.anything());
    vi.mocked(fetch).mockResolvedValueOnce(new Response(null, { status: 503 })).mockResolvedValueOnce(Response.json({
      people: [{ pubkey: other, name: 'River', picture: null }], next: 10,
    })).mockResolvedValueOnce(Response.json({ people: [{ pubkey: other, name: 'River' }, { pubkey: 'd'.repeat(64), name: 'Sol' }], next: null }));
    fireEvent.click(screen.getByTestId('profile-followers'));
    fireEvent.click(await screen.findByRole('button', { name: 'Retry' }));
    expect(fetch).toHaveBeenCalledWith(url, expect.objectContaining({ credentials: 'omit' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Load more' }));
    await screen.findByText('Sol');
    expect(screen.getAllByTestId('profile-connection')).toHaveLength(2);
    fireEvent.click(screen.getByText('River'));
    await waitFor(() => expect(onOpenProfile).toHaveBeenCalledWith(other));
    expect(screen.queryByTestId('profile-connections')).toBeNull();
  });

  it('opens offline without starting post or count reads and resumes both on reconnect', async () => {
    const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    try {
      renderProfile({ mainView: true, mobile: true });
      expect(screen.getByTestId('profile-counts')).toHaveAttribute('aria-busy', 'false');
      expect(socialMocks.loadProfileFeed).not.toHaveBeenCalled();
      expect(fetch).not.toHaveBeenCalledWith(expect.stringContaining('/api/profile-counts'), expect.anything());
      online.mockReturnValue(true);
      fireEvent(window, new Event('online'));
      await screen.findByText('184');
      expect(socialMocks.loadProfileFeed).toHaveBeenCalledTimes(1);
    } finally { online.mockRestore(); }
  });

  it('keeps the compact preview free of counts and social graph requests', async () => {
    renderProfile({ hideClose: true });
    await waitFor(() => expect(socialMocks.loadProfileFeed).toHaveBeenCalled());
    expect(screen.queryByTestId('profile-counts')).toBeNull();
    expect(fetch).not.toHaveBeenCalledWith(expect.stringContaining('/api/profile-counts'), expect.anything());
  });

  it.each([
    { publicProfile: { address: null, notes: [], openNote: vi.fn() } },
    { mainView: true },
    { mainView: true, mobile: true },
  ])('fetches counts independently of posts for main profiles: %o', async props => {
    socialMocks.loadProfileFeed.mockImplementation(() => new Promise(() => {}));
    renderProfile(props);
    const counts = screen.getByTestId('profile-counts');
    await waitFor(() => expect(counts).toHaveTextContent('98Following'));
    expect(counts).toHaveTextContent('184Followers');
    expect(fetch).toHaveBeenCalledWith(`/api/profile-counts?pubkey=${AUTHOR}`, expect.objectContaining({ credentials: 'omit' }));
    expect(screen.getByTestId('feed-loading')).toBeInTheDocument();
  });
  it('offers an up arrow after scrolling down on You and hides it again at the top', () => {
    bridgeMocks.myPubkey = AUTHOR;
    renderProfile({ settingsMode: true, mobile: true });
    const profile = screen.getByTestId('nostr-profile');
    profile.scrollTo = vi.fn();
    expect(screen.queryByTestId('profile-back-to-top')).toBeNull();
    fireEvent.scroll(profile, { target: { scrollTop: 810 } });
    fireEvent.click(screen.getByTestId('profile-back-to-top'));
    expect(profile.scrollTo).toHaveBeenCalledWith({ top: 0, behavior: 'smooth' });
    fireEvent.scroll(profile, { target: { scrollTop: 0 } });
    expect(screen.queryByTestId('profile-back-to-top')).toBeNull();
  });

  it('loads the author feed through the shared social core, not its own pool', async () => {
    renderProfile();
    await waitFor(() => expect(socialMocks.loadProfileFeed).toHaveBeenCalled());
    expect(socialMocks.loadProfileFeed.mock.calls[0][0]).toBe(AUTHOR);
  });

  it('separates posts, replies and media across the tabs', async () => {
    socialMocks.loadProfileFeed.mockResolvedValue([
      note('post', 'a plain post'),
      note('reply', 'a reply', [['e', 'parent', '', 'root', AUTHOR]]),
      note('img', 'https://example.com/photo.jpg'),
    ]);
    renderProfile();

    await waitFor(() => expect(screen.getByText('a plain post')).toBeInTheDocument());
    // A reply must not show under Posts.
    expect(screen.queryByText('a reply')).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId('profile-tab-replies'));
    await waitFor(() => expect(screen.getByText('a reply')).toBeInTheDocument());

    fireEvent.click(screen.getByTestId('profile-tab-media'));
    await waitFor(() => expect(screen.getByTestId('profile-media-grid')).toBeInTheDocument());
  });

  it('paints cached notes on the next mount instead of refetching from empty', async () => {
    // The regression this guards: the component used to be keyed
    // `${pubkey}:${relays}` and kept notes in useState, so any navigation
    // threw them away and showed skeletons again.
    socialMocks.loadProfileFeed.mockResolvedValue([note('cached', 'from the relay')]);
    const first = renderProfile();
    await waitFor(() => expect(screen.getByText('from the relay')).toBeInTheDocument());
    // Cache writes are debounced so a streaming feed doesn't re-serialize on
    // every arrival; force it out before we tear the component down.
    flushFeedCacheWrites();
    first.unmount();

    // Second mount: the relay is slow/unavailable, but the cache carries it.
    socialMocks.loadProfileFeed.mockImplementation(() => new Promise(() => {}));
    renderProfile();
    await waitFor(() => expect(screen.getByText('from the relay')).toBeInTheDocument());
  });

  it('publishes follow changes as kind 3 without dropping unrelated tags', async () => {
    bridgeMocks.contactEvent = {
      ...note('contacts', ''),
      kind: 3,
      tags: [['p', 'existing'], ['relay', 'wss://legacy.example']],
    };
    bridgeMocks.publishEvent.mockResolvedValue(note('published', ''));
    renderProfile();

    fireEvent.click(screen.getByTestId('profile-follow-button'));
    await waitFor(() => expect(bridgeMocks.publishEvent).toHaveBeenCalled());

    const [template, opts] = bridgeMocks.publishEvent.mock.calls[0];
    expect(template.kind).toBe(3);
    expect(template.tags).toContainEqual(['relay', 'wss://legacy.example']);
    expect(template.tags).toContainEqual(['p', AUTHOR]);
    // Social writes must not leak onto the active NIP-29 group relay.
    expect(opts.mode).toBe('replace');
  });

  it('shows copy, share, mute and block actions in the profile menu', () => {
    renderProfile();
    fireEvent.click(screen.getByTestId('profile-more-button'));
    expect(screen.getByText('Copy npub')).toBeInTheDocument();
    expect(screen.getByText('Mute user')).toBeInTheDocument();
    expect(screen.getByText('Block user')).toBeInTheDocument();
    expect(screen.getByText('Share profile')).toBeInTheDocument();
  });

  it('copies the displayed Nostr address on mobile and keeps the npub in the menu', () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    try {
      renderProfile({ mobile: true });
      expect(screen.queryByTestId('profile-npub-row')).toBeNull();
      fireEvent.click(screen.getByTestId('copy-nip05'));
      expect(writeText).toHaveBeenCalledWith('alice@example.com');
      fireEvent.click(screen.getByTestId('profile-more-button'));
      expect(screen.getByTestId('profile-menu-copy-npub')).toBeInTheDocument();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('embeds the shared owner profile cleanly in desktop settings', () => {
    bridgeMocks.myPubkey = AUTHOR;
    const onEditProfile = vi.fn();
    renderProfile({ settingsMode: true, onEditProfile });

    // Settings mode hides the explore chrome and offers profile editing.
    expect(screen.queryByTestId('profile-explore-close')).not.toBeInTheDocument();
    expect(screen.getByTestId('copy-npub')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('edit-profile-btn'));
    expect(onEditProfile).toHaveBeenCalled();
  });

  it('leaves no empty action strip on your own profile', () => {
    // The row that carries follow/message has nothing to carry there, and
    // rendering it anyway left a band of black that read as a broken
    // layout. The ⋯ it used to hold lives beside the avatar now.
    bridgeMocks.myPubkey = AUTHOR;
    renderProfile({ settingsMode: true, onEditProfile: vi.fn() });
    expect(screen.queryByTestId('profile-follow-button')).not.toBeInTheDocument();
    expect(screen.getByTestId('profile-more-button')).toBeInTheDocument();
  });

  it('keeps the ⋯ menu on screen instead of opening past the left edge', () => {
    // Anchored inside a left-aligned row with `right-0`, the panel opened
    // off the side of the screen.
    renderProfile();
    fireEvent.click(screen.getByTestId('profile-more-button'));
    const panel = screen.getByTestId('profile-more-menu');
    expect(panel.parentElement).toBe(document.body);
    expect(panel).toHaveStyle({ position: 'fixed' });
  });

  it('keeps settings, account and more above the cover and puts Edit next to the avatar', () => {
    bridgeMocks.myPubkey = AUTHOR;
    bridgeMocks.metadata = { displayName: 'Alice', website: 'alice.example?ref=profile' };
    const onOpenSettings = vi.fn();
    const onSwitchAccount = vi.fn();
    const onEditProfile = vi.fn();
    renderProfile({ settingsMode: true, mobile: true, onOpenSettings, onSwitchAccount, onEditProfile });
    const toolbar = screen.getByTestId('nostr-profile-banner').previousElementSibling!;
    expect(toolbar).toHaveClass('profile-view-topbar');
    const buttons = toolbar.querySelectorAll('button');
    expect([...buttons].map(b => b.getAttribute('data-testid'))).toEqual(['profile-settings-gear', 'profile-account-switch', 'profile-more-button']);
    const edit = screen.getByTestId('edit-profile-btn');
    expect(edit.closest('.profile-identity-row')).toContainElement(document.querySelector('.profile-view-avatar'));
    expect(edit).toHaveAccessibleName('Edit profile');
    expect(edit.compareDocumentPosition(screen.getByTestId('profile-website')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    fireEvent.click(edit);
    fireEvent.click(screen.getByTestId('profile-account-switch'));
    fireEvent.click(screen.getByTestId('profile-settings-gear'));
    expect(onOpenSettings).toHaveBeenCalled();
    expect(onSwitchAccount).toHaveBeenCalled();
    expect(onEditProfile).toHaveBeenCalled();
  });

  it('keeps back and more alone on a visitor phone profile', () => {
    renderProfile({ mobile: true });
    const toolbar = screen.getByTestId('nostr-profile-banner').previousElementSibling;
    expect(toolbar).toContainElement(screen.getByTestId('profile-more-button'));
    expect(toolbar).toContainElement(screen.getByLabelText('Back'));
    expect(screen.queryByTestId('edit-profile-btn')).toBeNull();
    expect(screen.queryByTestId('profile-account-switch')).toBeNull();
    expect(screen.queryByTestId('profile-settings-gear')).toBeNull();
  });

  it('composes full-screen on a phone', async () => {
    bridgeMocks.myPubkey = AUTHOR;
    renderProfile({ mobile: true });
    // No inline row: it promised an input and delivered a link to one.
    expect(screen.queryByTestId('feed-compose')).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId('profile-create-post'));
    expect(await screen.findByTestId('mobile-composer')).toBeInTheDocument();
  });

  it('links the website and the URLs inside the bio', () => {
    bridgeMocks.metadata = {
      displayName: 'Alice',
      about: 'writing at https://alice.example',
      website: 'alice.example',
    };
    renderProfile();

    expect(screen.getByTestId('profile-bio-link')).toHaveAttribute('href', 'https://alice.example');
    // A bare host in `website` would otherwise resolve against our own origin.
    expect(screen.getByTestId('profile-website')).toHaveAttribute('href', 'https://alice.example');
  });

  it('has an Articles tab, and Posts no longer carries essays', async () => {
    socialMocks.loadProfileFeed.mockResolvedValue([
      note('short', 'a one-liner'),
      { ...note('essay', '## On relays'), kind: 30023, tags: [['d', 'on-relays'], ['title', 'On Relays']] },
    ]);
    renderProfile();
    await waitFor(() => expect(screen.getByText('a one-liner')).toBeInTheDocument());
    expect(screen.queryByText('On Relays')).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId('profile-tab-articles'));
    await waitFor(() => expect(screen.getByText('On Relays')).toBeInTheDocument());
    expect(screen.queryByText('a one-liner')).not.toBeInTheDocument();
  });

  it('paints server-supplied metadata before the bridge has any', () => {
    // The public /p page is server-rendered; without this the first paint
    // would be a nameless placeholder, worse than the static card it
    // replaced.
    // Bridge connected, relay copy not in yet.
    bridgeMocks.metadata = {};
    renderProfile({ initialMeta: { displayName: 'Server Name', about: 'from the server' } });
    expect(screen.getByText('Server Name')).toBeInTheDocument();
    expect(screen.getByText('from the server')).toBeInTheDocument();
  });

  it('renders the feed tabs as a segmented pill', () => {
    // Every other switch in Obelisk is a pill; three underlines stretched
    // across a phone read as another app's chrome.
    renderProfile();
    const tab = screen.getByTestId('profile-tab-posts');
    expect(tab.className).toContain('lc-segment-item');
    expect(tab.closest('.lc-segment')).not.toBeNull();
    expect(tab).toHaveAttribute('aria-selected', 'true');
  });

  it('lets the owner compose a post and closes from the desktop X', async () => {
    bridgeMocks.myPubkey = AUTHOR;
    socialMocks.publishNote.mockResolvedValue(note('new', 'hello world'));
    const onClose = vi.fn();
    renderProfile({ onClose });

    fireEvent.click(screen.getByTestId('profile-create-post'));
    fireEvent.change(screen.getByTestId('composer-input'), { target: { value: 'hello world' } });
    fireEvent.click(screen.getByRole('button', { name: 'Publish' }));
    await waitFor(() => expect(socialMocks.publishNote).toHaveBeenCalled());
    expect(socialMocks.publishNote.mock.calls[0][0]).toBe('hello world');

    fireEvent.click(screen.getByTestId('profile-explore-close'));
    expect(onClose).toHaveBeenCalled();
  });

  it('opens the conversation from the reply count, where the composer lives', async () => {
    // The count says how many replies a note has. Tapping it used to open a
    // blank composer: an answer to a question nobody asked. It opens the
    // thread now, which carries its own reply box at the top.
    socialMocks.loadProfileFeed.mockResolvedValue([note('post', 'reply to me')]);
    renderProfile();
    await waitFor(() => expect(screen.getByText('reply to me')).toBeInTheDocument());

    fireEvent.click(screen.getByTestId('note-reply'));
    expect(await screen.findByTestId('profile-thread-reader')).toBeInTheDocument();
  });
});

it('expands the banner and avatar without closing the profile', () => {
  const onClose = vi.fn();
  renderProfile({ onClose });
  const banner = screen.getByTestId('nostr-profile-banner').querySelector('button')!;
  fireEvent.click(banner);
  const viewer = screen.getByTestId('profile-media-lightbox');
  expect(viewer.parentElement).toBe(document.body);
  expect(viewer.querySelector('img')).toHaveAttribute('src', 'https://example.com/banner.jpg');
  fireEvent.keyDown(window, { key: 'Escape' });
  expect(screen.queryByTestId('profile-media-lightbox')).not.toBeInTheDocument();
  expect(onClose).not.toHaveBeenCalled();
  fireEvent.click(screen.getByAltText('Alice').closest('button')!);
  expect(screen.getByTestId('profile-media-lightbox').querySelector('img')).toHaveAttribute('src', 'https://example.com/avatar.jpg');
});
