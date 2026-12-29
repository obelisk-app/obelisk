vi.mock('@/hooks/session/useSession', async () => {
  const { sessionMock } = await import('@tests/support/mocks/session');
  const readProfile: typeof import('@/services/nostr-bridge')['useUserMetadata'] = () => null;
  return sessionMock({
    useMyPubkey: () => 'b'.repeat(64),
    useSessionProfile: () => readProfile((() => 'b'.repeat(64))()),
  });
});
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Event as NostrEvent } from 'nostr-tools';
import { LocaleProvider } from '@tests/support/intl';

const mocks = vi.hoisted(() => ({
  searchNotes: vi.fn(),
  searchHashtag: vi.fn(),
  userSearch: {
    directHit: null as unknown,
    nip05Hit: null as unknown,
    nostrResults: [] as unknown[],
    loading: false,
  },
}));

vi.mock('@/services/social/search', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/social/search')>();
  return { ...actual, searchNotes: mocks.searchNotes, searchHashtag: mocks.searchHashtag };
});

vi.mock('@/hooks/identity/useNostrUserSearch', () => ({
  useNostrUserSearch: () => mocks.userSearch,
}));

vi.mock('@/services/social/profiles', () => ({
  ensureSocialProfiles: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('@/hooks/social/profile/useSocialProfile', () => ({
  useSocialProfile: () => null,
}));

vi.mock('@/services/nostr-bridge', async () => {
  const { bridgeMock } = await import('@tests/support/mocks/nostr-bridge');
  return bridgeMock({
    getBridge: async () => ({ publishEvent: vi.fn() }),
    nostrActions: { ensureUserMetadata: vi.fn().mockResolvedValue(undefined) },
    useUserMetadata: () => null,

    useMyFollows: () => [] as string[],
    useMyContactList: () => null,
    useMyContactListReady: () => true,
    useCurrentRelayUrl: () => 'wss://relay.example',
  });
});

vi.mock('@/services/social/engagement', () => ({
  ensureCounts: vi.fn().mockResolvedValue(undefined),
  getCounts: vi.fn().mockReturnValue({ reactionCount: 0, repostCount: 0, zapTotalSats: 0, replyCount: 0 }),
  subscribeCounts: () => () => {},
  recordRepost: vi.fn(),
  ZERO_COUNTS: { reactionCount: 0, repostCount: 0, zapTotalSats: 0, replyCount: 0 },
}));

vi.mock('@/components/chat/message/MessageContent', () => ({
  default: ({ content }: { content: string }) => <div>{content}</div>,
}));

import FeedSearch from '@/components/social/feed/FeedSearch';

const AUTHOR = 'a'.repeat(64);

const note = (over: Partial<NostrEvent>): NostrEvent => ({
  id: 'n1',
  pubkey: AUTHOR,
  kind: 1,
  content: 'zaps over lightning',
  created_at: 1_700_000_000,
  tags: [],
  sig: '',
  ...over,
});

const renderSearch = (props: Record<string, unknown> = {}) => render(
  <LocaleProvider initialLocale="en">
    <FeedSearch {...props} />
  </LocaleProvider>,
);

const type = (value: string) => fireEvent.change(
  screen.getByTestId('feed-search-input'),
  { target: { value } },
);

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.clearAllMocks();
  mocks.searchNotes.mockResolvedValue([]);
  mocks.searchHashtag.mockResolvedValue([]);
  mocks.userSearch = { directHit: null, nip05Hit: null, nostrResults: [], loading: false };
});

describe('FeedSearch', () => {
  it('shows a hint and searches nothing until something is typed', () => {
    renderSearch();
    expect(screen.getByTestId('feed-search-hint')).toBeInTheDocument();
    expect(mocks.searchNotes).not.toHaveBeenCalled();
  });

  it('debounces, then runs a full-text search', async () => {
    renderSearch();
    type('light');
    type('lightning');
    expect(mocks.searchNotes).not.toHaveBeenCalled();

    // One query for the settled value, not one per keystroke.
    await waitFor(() => expect(mocks.searchNotes).toHaveBeenCalledTimes(1));
    expect(mocks.searchNotes).toHaveBeenCalledWith('lightning', { signal: expect.any(AbortSignal) });
  });

  it('routes a #tag to the tag search, which every relay can answer', async () => {
    renderSearch();
    type('#coffee');

    await waitFor(() => expect(mocks.searchHashtag).toHaveBeenCalledWith('coffee', { signal: expect.any(AbortSignal) }));
    expect(mocks.searchNotes).not.toHaveBeenCalled();
  });

  it('does not full-text search a pasted identifier', async () => {
    // A bech32 string will never match a full-text index; the people section
    // resolves it instead.
    renderSearch();
    type('npub1sn0wdenkukak0d9dfczzeacvhkrgz92ak56egt7vdgzn8pv2wfqqhrjdv9');
    await vi.advanceTimersByTimeAsync(400);

    expect(mocks.searchNotes).not.toHaveBeenCalled();
  });

  it('renders posts and the hashtags they carry', async () => {
    mocks.searchNotes.mockResolvedValue([
      note({ id: 'n1', tags: [['t', 'lightning']] }),
    ]);
    renderSearch();
    type('lightning');

    await vi.advanceTimersByTimeAsync(400);
    await waitFor(() => expect(screen.getByTestId('search-posts')).toBeInTheDocument());
    expect(screen.getByTestId('search-tags')).toHaveTextContent('#lightning');
  });

  it('lists people and opens a profile on click', async () => {
    mocks.userSearch = {
      directHit: { pubkey: AUTHOR, displayName: 'Alice', picture: null, nip05: 'alice@example.com' },
      nip05Hit: null,
      nostrResults: [],
      loading: false,
    };
    const onOpenProfile = vi.fn();
    renderSearch({ onOpenProfile });
    type('alice');
    await vi.advanceTimersByTimeAsync(400);

    const row = await screen.findByTestId('search-person');
    expect(row).toHaveTextContent('Alice');
    fireEvent.click(row);
    expect(onOpenProfile).toHaveBeenCalledWith(AUTHOR);
  });

  it('dedupes a person returned by more than one lookup path', async () => {
    const hit = { pubkey: AUTHOR, displayName: 'Alice', picture: null, nip05: null };
    mocks.userSearch = { directHit: hit, nip05Hit: hit, nostrResults: [hit], loading: false };
    renderSearch();
    type('alice');
    await vi.advanceTimersByTimeAsync(400);

    expect(await screen.findAllByTestId('search-person')).toHaveLength(1);
  });

  it('says so when nothing matched', async () => {
    renderSearch();
    type('qwertyuiop');
    await vi.advanceTimersByTimeAsync(400);

    await waitFor(() => expect(screen.getByTestId('feed-search-empty')).toBeInTheDocument());
  });

  it('closes when asked', () => {
    const onClose = vi.fn();
    renderSearch({ onClose });
    fireEvent.click(screen.getByTestId('feed-search-close'));
    expect(onClose).toHaveBeenCalled();
  });
});

describe('FeedSearch field', () => {
  it('is reachable by its accessible name', () => {
    renderSearch();
    expect(screen.getByRole('textbox', { name: 'Search' })).toBe(screen.getByTestId('feed-search-input'));
  });
});
