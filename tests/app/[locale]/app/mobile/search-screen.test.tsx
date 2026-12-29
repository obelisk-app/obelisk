vi.mock('@/hooks/session/useSession', async () => {
  const { sessionMock } = await import('@tests/support/mocks/session');
  return sessionMock({
    useMyPubkey: () => 'b'.repeat(64),
  });
});
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CodedError } from '@/utils/errors/codes';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { LocaleProvider } from '@tests/support/intl';
import { useChatStore } from '@/store/chat';
import type { JsGroup } from '@/services/nostr-bridge';

const mockSearchMessages = vi.fn();

let mockGroups: JsGroup[] = [];

const g = (id: string, name: string): JsGroup => ({
  id, name, about: null, picture: null, banner: null,
  isPublic: true, isHidden: false, isRestricted: false, isOpen: true, parent: null, kind: 'text',
  forumTags: [], topics: [],
});

vi.mock('@/services/nostr-bridge', async () => {
  const { bridgeMock } = await import('@tests/support/mocks/nostr-bridge');
  return bridgeMock({
    nostrActions: {
      searchMessages: (...a: unknown[]) => mockSearchMessages(...a),
    },
    useGroups: () => mockGroups,
    useRelayPeople: () => [{ pubkey: 'a'.repeat(64), displayName: 'Alice', nip05: 'alice@example.org', picture: 'https://img.example/a', role: 'member' }],
    useCurrentRelayUrl: () => 'wss://relay.test',

    useConfiguredRelays: () => ['wss://relay.test'],
  });
});

const people = vi.hoisted(() => vi.fn((q: string) => ({
  directHit: null, nip05Hit: null, loading: false,
  nostrResults: q === 'mar' ? [{ pubkey: 'c'.repeat(64), displayName: 'María', picture: 'https://img.example/m', nip05: 'mar@example.org' }] : [],
})));
vi.mock('@/hooks/identity/useNostrUserSearch', () => ({ useNostrUserSearch: people }));

vi.mock('@/services/relay/relay-info', () => ({
  faviconFor: (url: string) => `https://favicon/${url}`,
  fetchRelayInfo: vi.fn().mockResolvedValue(null),
  supportsSearch: () => true,
  SUGGESTED_RELAYS: [],
}));

vi.mock('@/services/relay/relay-branding', () => ({
  publishBranding: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('@/hooks/relay/branding/useRelayBranding', () => ({
  useRelayBranding: () => ({}),
}));

vi.mock('@/services/relay/relay-emojis', () => ({
  relayEmojiMap: () => ({}),
  publishRelayEmojiSet: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('@/hooks/relay/operator/useRelayEmojiSet', () => ({
  useRelayEmojiSet: () => ({ title: '', emojis: [], updatedAt: 0 }),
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
  default: () => <div />,
}));
vi.mock('@/components/media/upload/ChannelAppearanceInput', () => ({ default: () => <div /> }));

vi.mock('@/components/admin/relay-admin/RelayAdminPanel', () => ({ default: () => <div /> }));
vi.mock('@/components/admin/relay-emoji/RelayEmojiAdminModal', () => ({ default: () => <div /> }));

import { SearchScreen } from '@/app/[locale]/app/mobile/screens/search/SearchScreen';
const hit = (id: string, content: string) => ({
  id, pubkey: 'f'.repeat(64), content, createdAt: 1_700_000_000, kind: 9,
  replyToId: null, mentions: [], groupId: 'rly/abc',
});

const ok = (hits: unknown[]) => ({ hits, partial: false, relayFiltered: true });

function renderScreen(selectGroup = vi.fn()) {
  const back = vi.fn();
  const openProfile = vi.fn();
  render(
    <LocaleProvider initialLocale="en">
      <SearchScreen back={back} selectGroup={selectGroup} openProfile={openProfile} />
    </LocaleProvider>,
  );
  return { back, selectGroup, openProfile, input: screen.getByLabelText(/Search messages/) };
}

async function type(input: HTMLElement, value: string) {
  fireEvent.change(input, { target: { value } });
  await act(async () => { await vi.advanceTimersByTimeAsync(400); });
}

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  mockSearchMessages.mockReset().mockResolvedValue(ok([]));
  people.mockClear();
  mockGroups = [g('rly/abc', 'General'), g('rly/btc', 'Bitcoin')];
  useChatStore.getState().reset();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('mobile SearchScreen', () => {
  it('opens a public profile without exchanging terms between the server and public indexes', async () => {
    const { input, openProfile } = renderScreen();
    await type(input, 'project notes');
    expect(people).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId('mobile-search-chip-people'));
    expect(input).toHaveValue('');
    mockSearchMessages.mockClear();
    await type(input, 'mar');
    expect(people.mock.calls.every(([q]) => q === 'mar')).toBe(true);
    const row = screen.getByTestId('search-user-row');
    expect(row).toHaveTextContent('María');
    expect(row).toHaveTextContent('mar@example.org');
    expect(row.querySelector('img')).toHaveAttribute('src', 'https://img.example/m');
    fireEvent.click(row);
    expect(openProfile).toHaveBeenCalledWith('c'.repeat(64));
    fireEvent.click(screen.getByTestId('mobile-search-chip-all'));
    expect(input).toHaveValue('');
    expect(mockSearchMessages).not.toHaveBeenCalled();
  });

  it('opens relay people from the author chip instead of listing channels', () => {
    renderScreen();
    fireEvent.click(screen.getByTestId('mobile-search-chip-from'));
    expect(screen.getByTestId('mobile-search-person')).toHaveTextContent('Alice');
    expect(screen.getByTestId('mobile-search-person')).toHaveTextContent('alice@example.org');
    expect(screen.getByTestId('mobile-search-person').querySelector('img')).toHaveAttribute('src', 'https://img.example/a');
    expect(people).not.toHaveBeenCalled();
    expect(screen.queryByText('General')).toBeNull();
  });

  it.each([['from', 'authors'], ['mentions', 'mentions']])('selects an exact identity for %s without losing terms', async (token, field) => {
    const { input } = renderScreen();
    await type(input, `hello ${token}:@ali`);
    fireEvent.click(screen.getByTestId('mobile-search-person'));
    expect(screen.queryByTestId('mobile-search-person')).toBeNull();
    await act(async () => { await vi.advanceTimersByTimeAsync(400); });
    expect(mockSearchMessages).toHaveBeenLastCalledWith(expect.objectContaining({
      [field]: ['a'.repeat(64)], terms: [{ text: 'hello', phrase: false }],
    }));
  });
  it('searches messages, not just channel names', async () => {
    // Regression: this screen used to issue zero relay queries while its
    // placeholder promised message and people search.
    mockSearchMessages.mockResolvedValue(ok([hit('m1', 'HELLO FROM A MESSAGE')]));
    const { input } = renderScreen();
    await type(input, 'hello');

    expect(mockSearchMessages).toHaveBeenCalled();
    const row = await screen.findByTestId('mobile-search-message-row');
    expect(row).toHaveTextContent('HELLO FROM A MESSAGE');
    expect(row.querySelector('mark')).toHaveTextContent('HELLO');
    expect(row).toHaveTextContent('#General');
  });

  it('sends multi-word queries as separate terms', async () => {
    const { input } = renderScreen();
    await type(input, 'hola mundo');
    expect(mockSearchMessages).toHaveBeenCalledWith(expect.objectContaining({
      terms: [{ text: 'hola', phrase: false }, { text: 'mundo', phrase: false }],
    }));
  });

  it('filter chips insert real grammar instead of setting a dead flag', async () => {
    const { input } = renderScreen();
    fireEvent.click(screen.getByTestId('mobile-search-chip-has'));
    expect((input as HTMLInputElement).value).toBe('has:image');
    await act(async () => { await vi.advanceTimersByTimeAsync(400); });
    expect(mockSearchMessages).toHaveBeenCalledWith(expect.objectContaining({ has: ['image'] }));
  });

  it('resolves in: by channel name', async () => {
    const { input } = renderScreen();
    await type(input, 'in:General hello');
    expect(mockSearchMessages).toHaveBeenCalledWith(expect.objectContaining({
      groupIds: ['rly/abc'],
    }));
  });

  it('shows a no-matches state instead of a blank body', async () => {
    const { input } = renderScreen();
    await type(input, 'zzzznothing');
    await waitFor(() => expect(screen.getByTestId('mobile-search-no-matches')).toBeTruthy());
  });

  it('surfaces a search error', async () => {
    mockSearchMessages.mockRejectedValue(new CodedError('search-timeout', 'search timed out'));
    const { input } = renderScreen();
    await type(input, 'boom');
    await waitFor(() => expect(screen.getByTestId('mobile-search-error').textContent)
      .toContain('Search timed out. Try again.'));
  });

  it('says an uncoded search failure in the reader\'s language, not the relay\'s', async () => {
    mockSearchMessages.mockRejectedValue(new Error('ERROR: bad query syntax near "boom"'));
    const { input } = renderScreen();
    await type(input, 'boom');
    await waitFor(() => expect(screen.getByTestId('mobile-search-error').textContent)
      .toContain('Search failed. Try again.'));
    expect(screen.getByTestId('mobile-search-error').textContent).not.toContain('bad query');
  });

  it('reports an unresolvable token', async () => {
    const { input } = renderScreen();
    await type(input, 'from:nobody');
    expect(screen.getByTestId('mobile-search-unresolved').textContent).toContain('from:nobody');
  });

  it('tapping a message result opens its channel and requests a jump', async () => {
    mockSearchMessages.mockResolvedValue(ok([hit('m1', 'JUMP HERE')]));
    const selectGroup = vi.fn();
    const { input } = renderScreen(selectGroup);
    await type(input, 'jump');

    fireEvent.click(await screen.findByTestId('mobile-search-message-row'));
    expect(selectGroup).toHaveBeenCalledWith('rly/abc', 'text');
    expect(useChatStore.getState().pendingJump).toEqual({ groupId: 'rly/abc', messageId: 'm1' });
  });

  it('matches channels on about/id too, not just name', async () => {
    mockGroups = [{ ...g('rly/xyz', 'Random'), about: 'all about bitcoin' }];
    const { input } = renderScreen();
    await type(input, 'bitcoin');
    expect(screen.getByText('Random')).toBeTruthy();
  });

  it('does not truncate the channel list at 30 silently', async () => {
    mockGroups = Array.from({ length: 40 }, (_, i) => g(`rly/${i}`, `chan-${i}`));
    renderScreen();
    expect(screen.getAllByText(/^chan-/)).toHaveLength(40);
  });
});
