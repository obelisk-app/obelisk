import { act, fireEvent, renderHook, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ProfilePage from '@/app/[locale]/(site)/p/[id]/page';
import NotePage from '@/app/[locale]/(site)/notes/[id]/page';
import HashtagPage from '@/app/[locale]/(site)/t/[tag]/page';
import FollowButton from '@/components/social/viewer/FollowButton';
import { SESSION_KEY } from '@/constants/marketing/saved-account';
import { useSavedAccount } from '@/hooks/marketing/useSavedAccount';
import IntlScopeClient from '@/i18n/IntlScopeClient';
import { scopeMessages } from '@/i18n/modules';
import { useModerationStore } from '@/store/moderation';
import { useSavedPostsStore } from '@/store/social/saved-posts';
import { useMessageZapStore } from '@/store/chat/message-zap';
import { getPreferences, setPreference } from '@/services/preferences/preferences';
import { getEventHash } from 'nostr-tools/pure';
import { fakeBridge } from '@tests/support/fake-bridge';
import { renderWithBridge } from '@tests/support/render-with-bridge';
import { allMessages } from '@tests/support/messages';
import { translator } from '@tests/support/intl';

const spies = vi.hoisted(() => ({
  push: vi.fn(), publish: vi.fn(), react: vi.fn(), repost: vi.fn(), tag: vi.fn(), share: vi.fn(), copy: vi.fn(),
}));
const author = 'a'.repeat(64);
const reader = 'c'.repeat(64);
const note = { id: 'b'.repeat(64), pubkey: author, content: 'A public post', created_at: 1234, kind: 1, tags: [], sig: '' };
note.id = getEventHash(note);

// renderWithBridge provides the real session hooks over an isolated bridge.
vi.mock('@/components/common/BridgeRoute', () => ({ default: ({ children }: { children: ReactNode }) => children }));
vi.mock('@/i18n/navigation', async () => (await import('@tests/support/mocks/i18n-navigation')).navigationMock({
  useRouter: () => ({ push: spies.push }),
}));
vi.mock('@/services/server/viewer/nostr-fetch', () => ({
  fetchAuthorForViewer: async () => ({ pubkey: author, name: 'Alice' }),
  fetchAuthorNotes: async () => [note], fetchEventForViewer: async () => note,
  fetchHashtagNotes: async () => [], fetchProfilesForViewer: async () => [],
  fetchAuthorFollows: async () => [], fetchAuthorRelays: async () => ({ read: [], write: [] }),
}));
// Replace async server islands, preserving their real client control.
vi.mock('@/app/[locale]/(site)/p/[id]/ProfileSidebar', () => ({ default: () => <FollowButton pubkey={reader} /> }));
vi.mock('@/components/social/viewer/AuthorDetails', () => ({ default: () => <FollowButton pubkey={reader} /> }));
vi.mock('@/components/chat/profile/ProfileCounts', () => ({ default: () => null }));
vi.mock('@/components/ui/animations/ShootingStars', () => ({ default: () => null }));
vi.mock('@/hooks/social/feed/useFeed', () => ({
  useFeed: () => ({ notes: [note], repostersByTarget: new Map(), exhausted: true, pendingCount: 0 }),
}));
vi.mock('@/hooks/social/profile/useSocialProfile', () => ({ useSocialProfile: () => null }));
vi.mock('@/services/social/pool', async original => ({
  ...await original<object>(), querySocial: vi.fn(async () => []), initSocial: vi.fn(),
}));
vi.mock('@/hooks/social/tags/useInterests', () => ({
  useInterests: () => ({ ready: false, isFollowing: () => false, toggle: spies.tag }),
}));
vi.mock('@/services/social/publish', async (original) => ({
  ...await original<object>(), publishReaction: spies.react, publishRepost: spies.repost,
}));

beforeEach(() => {
  vi.clearAllMocks();
  Object.defineProperty(navigator, 'share', { configurable: true, value: spies.share });
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: spies.copy } });
});
afterEach(() => {
  localStorage.clear();
  Reflect.deleteProperty(navigator, 'share');
  Reflect.deleteProperty(navigator, 'clipboard');
  vi.unstubAllGlobals();
});

async function show(route: 'p' | 'notes' | 't', { restoring = false, phone = false } = {}) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: phone && query === '(max-width: 767px)', addEventListener: vi.fn(), removeEventListener: vi.fn(),
  }));
  const page = await (route === 'p' ? ProfilePage({ params: Promise.resolve({ id: author }) })
    : route === 'notes' ? NotePage({ params: Promise.resolve({ id: note.id }) })
      : HashtagPage({ params: Promise.resolve({ tag: 'nostr' }) }));
  const locale = route === 'p' ? 'es' : route === 't' ? 'pt' : 'en';
  const bridge = fakeBridge({
    isLoggedIn: false, isRestoringSession: restoring, myPubkey: null, myLoginMethod: null, myContactListReady: false,
  }, { publishEvent: spies.publish, ensureUserMetadata: vi.fn(), refreshUserMetadata: vi.fn() });
  const messages = scopeMessages(allMessages(locale), page.props.scope, true);
  renderWithBridge(<IntlScopeClient messages={messages}>{page.props.children}</IntlScopeClient>, bridge, { locale });
  const t = translator(locale);
  const setReader = (pubkey: string | null) => act(() => {
    bridge.stores.myPubkey.set(pubkey);
    bridge.stores.isLoggedIn.set(!!pubkey);
    bridge.stores.isRestoringSession.set(false);
  });
  const dialog = () => screen.findByRole('dialog', { name: t('shell.login.title') });
  const prompt = async (id: string) => {
    const button = screen.getByTestId(id);
    expect(button).toBeEnabled();
    fireEvent.click(button);
    const modal = await dialog();
    expect(modal).toHaveTextContent(t('shell.login.existingAccount'));
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
    fireEvent.click(within(modal).getByRole('button', { name: t('common.close') }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByTestId(id)).toBe(button);
    expect(spies.push).not.toHaveBeenCalled();
  };
  return { bridge, setReader, dialog, prompt };
}

describe('public viewer sidebars', () => {
  it.each([['p', 'profile-sidebar'], ['notes', 'note-sidebar']] as const)('keeps /%s author actions reachable while scrolling on desktop only', async (route, id) => {
    await show(route);
    const sidebar = screen.getByTestId(id);
    expect(sidebar).toContainElement(screen.getByTestId('follow-button'));
    expect(sidebar.parentElement).toHaveClass('items-start', 'grid-cols-1', 'lg:grid-cols-[minmax(0,1fr)_20rem]');
    expect(sidebar).toHaveClass('lg:sticky', 'lg:top-20', 'lg:max-h-[calc(100dvh-6rem)]', 'lg:overflow-y-auto');
    expect(sidebar).not.toHaveClass('sticky');
    expect(sidebar).not.toHaveClass('overflow-y-auto');
  });
});

describe('public social actions use the existing login modal', () => {
  it.each(['desktop', 'phone'])('prompts in place on %s profiles, without opening the thread, quote menu or composer', async (layout) => {
    const { prompt } = await show('p', { phone: layout === 'phone' });
    expect(screen.queryByRole('dialog')).toBeNull();
    for (const id of ['profile-follow-button', 'follow-button', 'note-reply', 'note-repost', 'note-react', 'note-zap', 'note-save']) {
      await prompt(id);
    }
    expect(screen.queryByTestId('note-repost-menu')).toBeNull();
    expect(screen.queryByTestId('profile-composer-modal')).toBeNull();
    expect(spies.publish).not.toHaveBeenCalled();
    expect(spies.react).not.toHaveBeenCalled();
    expect(spies.repost).not.toHaveBeenCalled();
  });

  it('prompts guests from standalone note actions and sidebar follows', async () => {
    const { prompt } = await show('notes');
    for (const id of ['note-reply', 'note-repost', 'note-react', 'note-zap', 'note-save', 'follow-button']) await prompt(id);
    expect(spies.publish).not.toHaveBeenCalled();
    expect(spies.react).not.toHaveBeenCalled();
    expect(spies.repost).not.toHaveBeenCalled();
  });

  it('waits for a fresh click on Save and follows the account and other tabs on the public profile', async () => {
    const { setReader, dialog } = await show('p');
    const save = () => screen.getByTestId('note-save');
    fireEvent.click(save());
    await dialog();
    setReader(reader);
    expect(save()).toHaveAttribute('aria-pressed', 'false');
    expect(useSavedPostsStore.getState().entries).toHaveLength(0);
    fireEvent.click(save());
    expect(save()).toHaveAttribute('aria-pressed', 'true');
    setReader('e'.repeat(64));
    expect(save()).toHaveAttribute('aria-pressed', 'false');
    setReader(reader);
    expect(save()).toHaveAttribute('aria-pressed', 'true');
    const key = `obelisk:saved-posts:${reader}`;
    localStorage.setItem(key, JSON.stringify({ state: { entries: [] }, version: 1 }));
    act(() => { window.dispatchEvent(new StorageEvent('storage', { key })); });
    expect(save()).toHaveAttribute('aria-pressed', 'false');
    expect(spies.publish).not.toHaveBeenCalled();
    setReader(null);
  });

  it('offers sign-in on a hashtag without a loaded interests list', async () => {
    const { prompt } = await show('t');
    await prompt('follow-tag-button');
    expect(spies.tag).not.toHaveBeenCalled();
  });

  it.each(['p', 'notes'] as const)('reviews a public zap on /%s only after a fresh click, without a channel or a payment', async route => {
    const { setReader, dialog } = await show(route);
    fireEvent.click(screen.getByTestId('note-zap'));
    await dialog();
    setReader(reader);
    expect(screen.queryByRole('dialog')).toBeNull();
    if (route === 'notes') {
      expect(screen.getByTestId('thread-focus')).toBeInTheDocument();
      const input = screen.getByTestId('composer-input');
      expect(input).not.toHaveFocus();
      fireEvent.click(screen.getByTestId('note-reply'));
      expect(input).toHaveFocus();
    }
    fireEvent.click(screen.getByTestId('note-zap'));
    const target = useMessageZapStore.getState().target;
    expect(target).toMatchObject({ messageId: note.id, recipientPubkey: author, post: { note } });
    expect(target).not.toHaveProperty('groupId');
    const selected = getPreferences().socialRelays;
    for (const relay of selected) expect(screen.getByTestId('post-zap-review')).toHaveTextContent(relay);
    expect(screen.getByRole('dialog')).not.toHaveTextContent('chat.zap.');
    try {
      act(() => setPreference('socialRelays', ['wss://reader.example.org']));
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(useMessageZapStore.getState().target).toBeNull();
    } finally { act(() => setPreference('socialRelays', selected)); }
    expect(spies.publish).not.toHaveBeenCalled();
    setReader(null);
  });

  it('leaves reading the post, sharing and copying public links open', async () => {
    await show('p');
    fireEvent.click(screen.getByTestId('note-share'));
    await waitFor(() => expect(spies.share).toHaveBeenCalledWith({ url: expect.stringContaining('/notes/') }));
    fireEvent.click(screen.getByTestId('share-public-profile'));
    await waitFor(() => expect(spies.share).toHaveBeenCalledWith(expect.objectContaining({ url: expect.stringContaining('/p/') })));
    fireEvent.click(screen.getByTestId('note-more'));
    fireEvent.click(screen.getByTestId('note-menu-copy-link'));
    expect(spies.copy).toHaveBeenCalledWith(expect.stringContaining('/notes/'));
    fireEvent.click(screen.getByTestId('profile-more-button'));
    fireEvent.click(screen.getByTestId('profile-menu-copy-link'));
    expect(spies.copy).toHaveBeenCalledWith(expect.stringContaining('/p/'));
    fireEvent.click(screen.getByTestId('note-content'));
    fireEvent.click(screen.getByTestId('note-open-thread'));
    expect(spies.push).toHaveBeenCalledTimes(2);
    expect(spies.push).toHaveBeenCalledWith(`/notes/${note.id}`);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('closes moderation menus before login and leaves mute and block lists untouched', async () => {
    const { dialog } = await show('p');
    for (const [menu, item] of [
      ['note-more', 'note-menu-mute'], ['profile-more-button', 'profile-menu-mute'], ['profile-more-button', 'profile-menu-block'],
    ]) {
      fireEvent.click(screen.getByTestId(menu));
      fireEvent.click(screen.getByTestId(item));
      await dialog();
      expect(screen.queryByTestId(item)).toBeNull();
      fireEvent.keyDown(document, { key: 'Escape' });
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(useModerationStore.getState().isMuted(author)).toBe(false);
      expect(useModerationStore.getState().isBlocked(author)).toBe(false);
    }
  });

  it('waits for restoration and discards a click when an existing account returns', async () => {
    const { setReader } = await show('p', { restoring: true });
    fireEvent.click(screen.getByTestId('note-react'));
    expect(screen.queryByRole('dialog')).toBeNull();
    setReader(reader);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(spies.react).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId('note-reply'));
    expect(spies.push).toHaveBeenCalledWith(`/notes/${note.id}`);
    setReader(null);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('closes on sign-in and requires another explicit click after contacts are ready', async () => {
    const { bridge, setReader, dialog } = await show('p', { restoring: true });
    const { result: navbar } = renderHook(useSavedAccount);
    fireEvent.click(screen.getByTestId('profile-follow-button'));
    act(() => bridge.stores.isRestoringSession.set(false));
    await dialog();
    expect(navbar.current).toBeNull();
    localStorage.setItem(SESSION_KEY, JSON.stringify({ pubKeyHex: reader }));
    setReader(reader);
    expect(navbar.current?.pubkey).toBe(reader);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByTestId('follow-button')).toBeNull();
    expect(screen.getByTestId('profile-follow-button')).toBeDisabled();
    act(() => bridge.stores.myContactListReady.set(true));
    expect(spies.publish).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId('profile-follow-button'));
    await waitFor(() => expect(spies.publish).toHaveBeenCalledTimes(1));
    expect(spies.push).not.toHaveBeenCalled();
  });

  it('keeps moderation scoped to the account that signed in on the viewer', async () => {
    const { setReader } = await show('p');
    setReader(reader);
    fireEvent.click(screen.getByTestId('profile-more-button'));
    fireEvent.click(screen.getByTestId('profile-menu-mute'));
    expect(useModerationStore.getState().isMuted(author)).toBe(true);
    setReader(null);
    expect(useModerationStore.getState().isMuted(author)).toBe(false);
    setReader('d'.repeat(64));
    expect(useModerationStore.getState().isMuted(author)).toBe(false);
    setReader(reader);
    expect(useModerationStore.getState().isMuted(author)).toBe(true);
    setReader(null);
  });

  it('offers login again on a previously liked note after logout', async () => {
    const { setReader, prompt } = await show('notes');
    setReader(reader);
    fireEvent.click(screen.getByTestId('note-react'));
    await waitFor(() => expect(screen.getByTestId('note-react')).toHaveAttribute('aria-pressed', 'true'));
    setReader(null);
    await prompt('note-react');
    expect(spies.react).toHaveBeenCalledTimes(1);
    setReader('d'.repeat(64));
    expect(screen.getByTestId('note-react')).toBeEnabled();
    expect(screen.getByTestId('note-react')).toHaveAttribute('aria-pressed', 'false');
  });
});
