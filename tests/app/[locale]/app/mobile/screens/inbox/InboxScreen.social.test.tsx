import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import SocialActivityProvider from '@/providers/notifications/SocialActivityProvider';
import { InboxPopover } from '@/app/[locale]/app/panes/topbar/InboxPopover';
import { useInboxStreams } from '@/hooks/shell/panes/topbar/useTopBarPopovers';
import { useSocialUnread } from '@/hooks/notifications/useInboxActivity';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { InboxScreen } from '@/app/[locale]/app/mobile/screens/inbox/InboxScreen';
import { useNotificationsStore } from '@/store/notifications';
import { useReadStateStore } from '@/store/read-state';
import { fakeBridge } from '@tests/support/fake-bridge';
import { groupFixture } from '@tests/support/mocks/nostr-bridge';
import type { Event } from 'nostr-tools';
import type { BridgeImpl } from '@/services/nostr-bridge';
import { renderWithBridge } from '@tests/support/render-with-bridge';

const pool = vi.hoisted(() => ({ querySocial: vi.fn(), subscribeSocial: vi.fn() }));
vi.mock('@/services/social/pool', async importOriginal => ({ ...await importOriginal<typeof import('@/services/social/pool')>(), ...pool }));
vi.mock('@/hooks/social/profile/useAuthor', () => ({ useAuthor: () => ({ displayName: 'Ana' }) }));
vi.mock('@/components/social/note/NoteThread', () => ({ default: ({ noteId }: { noteId: string }) => <div>{noteId}</div> }));
const me = 'a'.repeat(64), author = 'b'.repeat(64), target = 'c'.repeat(64);
const reaction = { kind: 7, pubkey: author, id: 'd'.repeat(64), created_at: 100, content: '🔥', tags: [['e', target], ['p', me]] };
const stop = vi.fn();

beforeEach(() => {
  stop.mockClear();
  useReadStateStore.setState({ inboxLastReadAt: 123 });
  useNotificationsStore.setState({ socialSeen: undefined });
  pool.querySocial.mockReset().mockResolvedValue([]);
  pool.subscribeSocial.mockReset().mockImplementation((_, receive, opts) => {
    receive(reaction);
    receive(reaction);
    receive({ ...reaction, id: 'e'.repeat(64), content: '👍' });
    opts.onEose();
    return stop;
  });
});

function mount() {
  return renderWithBridge(<InboxScreen go={vi.fn()} selectGroup={vi.fn()} selectPeer={vi.fn()} />, fakeBridge({ myPubkey: me }));
}

function Desktop() {
  const inbox = useInboxStreams('wss://relay.test');
  return <><span data-testid="social-unread">{useSocialUnread()}</span>
    <InboxPopover inbox={inbox} onMentionClick={vi.fn()} onDmClick={vi.fn()} onOpenDms={vi.fn()} /></>;
}

describe('shared social activity', () => {
  it.each(['mobile','desktop'])('marks a grouped %s row together and reopens it for a new sender', async layout => {
    const desktop = layout === 'desktop';
    const second = { ...reaction, id: '1'.repeat(64), created_at: 110, pubkey: '2'.repeat(64) };
    if (desktop) renderWithBridge(<SocialActivityProvider><Desktop /></SocialActivityProvider>, fakeBridge({ myPubkey: me }));
    else mount();
    const tab = desktop ? 'notif-tab-social' : 'inbox-tab-social';
    fireEvent.click(screen.getByTestId(tab));
    await screen.findByText('🔥');
    const [, receive, options] = pool.subscribeSocial.mock.calls[0];
    act(() => { receive(second); options.onEose(); });
    expect(screen.getByText(/2 people/)).toBeVisible();
    expect(screen.getAllByText('🔥')).toHaveLength(1);
    fireEvent.click(screen.getByText('🔥'));
    expect(await screen.findByText(target)).toBeVisible();
    expect(new Set(useNotificationsStore.getState().socialSeen)).toEqual(new Set([reaction.id, second.id]));
    fireEvent.click(screen.getByTestId('inline-reader-back'));
    act(() => { receive({ ...second, id: '3'.repeat(64), pubkey: '4'.repeat(64) }); options.onEose(); });
    expect(await screen.findByText(/3 people/)).toBeVisible();
    expect(screen.getByTestId(desktop ? 'social-unread' : tab)).toHaveTextContent('2');
    expect(useReadStateStore.getState().inboxLastReadAt).toBe(123);
  });
  it('uses one subscription, opens the original, and keeps desktop history independent of read cursors', async () => {
    const bridge = fakeBridge({ myPubkey: me });
    renderWithBridge(<SocialActivityProvider><Desktop /></SocialActivityProvider>, bridge);
    await waitFor(() => expect(screen.getByTestId('social-unread')).toHaveTextContent('2'));
    fireEvent.click(screen.getByTestId('notif-tab-social'));
    expect(screen.queryByTestId('notif-clear')).toBeNull();
    fireEvent.click(screen.getByText('🔥'));
    expect(await screen.findByText(target)).toBeVisible();
    expect(screen.getByTestId('social-unread')).toHaveTextContent('1');
    fireEvent.click(screen.getByTestId('inline-reader-back'));
    fireEvent.click(screen.getByTestId('notif-mark-read'));
    expect(screen.getByTestId('social-unread')).toHaveTextContent('0');
    fireEvent.click(screen.getByTestId('notif-tab-mine'));
    expect(await screen.findByRole('button', { name: 'Likes' })).toBeVisible();
    expect(screen.queryByTestId('notif-mark-read')).toBeNull();
    expect(useReadStateStore.getState().inboxLastReadAt).toBe(123);
    expect(pool.subscribeSocial).toHaveBeenCalledOnce();
  });

  it('closes a stale reader, ignores late events and releases the login subscription on logout', async () => {
    const bridge = fakeBridge({ myPubkey: me });
    renderWithBridge(<SocialActivityProvider><Desktop /></SocialActivityProvider>, bridge);
    fireEvent.click(screen.getByTestId('notif-tab-social'));
    fireEvent.click(await screen.findByText('🔥'));
    expect(await screen.findByText(target)).toBeVisible();
    const [, receive, old] = pool.subscribeSocial.mock.calls[0];
    act(() => bridge.stores.myPubkey.set('f'.repeat(64)));
    await waitFor(() => expect(pool.subscribeSocial).toHaveBeenCalledTimes(2));
    act(() => { receive(reaction); old.onEose(); });
    expect(screen.queryByText(target)).toBeNull();
    expect(screen.queryByText('🔥')).toBeNull();
    expect(screen.getByTestId('social-unread')).toHaveTextContent('0');
    act(() => bridge.stores.isLoggedIn.set(false));
    expect(stop).toHaveBeenCalledTimes(2);
  });
});

describe('mobile activity', () => {
  it('keeps community originals on the active relay and drops them after a ban', async () => {
    const channel = groupFixture({ id: 'lobby', name: 'Lobby' });
    const message = { ...reaction, id: target, tags: [['h', channel.id]], kind: 9, content: 'Community original', sig: '' };
    const mine = { ...reaction, pubkey: me, tags: [['e',target],['p',author],['h',channel.id]], sig: '' };
    const release = vi.fn();
    const subscribe = vi.fn<BridgeImpl['subscribeFilterWatched']>((filter, receive, opts) => {
      receive(filter.ids ? message : mine);
      opts?.onEose?.();
      return release;
    });
    const bridge = fakeBridge({ myPubkey: me, groups: [channel, groupFixture({ id: 'secret', isHidden: true })],
      membersByGroup: { lobby: [me], secret: [me] } }, { subscribeFilterWatched: subscribe });
    renderWithBridge(<InboxScreen go={vi.fn()} selectGroup={vi.fn()} selectPeer={vi.fn()} />,bridge);
    fireEvent.click(screen.getByTestId('inbox-tab-mine'));
    fireEvent.click(await screen.findByRole('button',{ name:'Community' }));
    expect(await screen.findByText(message.content)).toBeVisible();
    expect(subscribe).toHaveBeenCalledTimes(2);
    expect(release).toHaveBeenCalledTimes(2);
    for(const [filter,, opts] of subscribe.mock.calls) {
      expect(filter['#h']).toEqual(['lobby']);
      expect(opts).toMatchObject({ relays:[bridge.currentRelayUrl.get()],relayMode:'replace' });
    }
    expect(subscribe.mock.calls[1][0].ids).toEqual([target]);
    expect(JSON.stringify(pool.querySocial.mock.calls)).not.toContain(target);
    act(() => bridge.stores.moderationByGroup.set({ lobby: { banned:[me],editors:[],author } }));
    expect(screen.queryByText(message.content)).toBeNull();
  });

  it('releases the community request on switching filters and ignores late deliveries', async () => {
    let deliver: ((event: Event) => void) | undefined;
    const release = vi.fn();
    const bridge = fakeBridge({ myPubkey: me, groups:[groupFixture({ id:'lobby' })], membersByGroup:{ lobby:[me] } }, {
      subscribeFilterWatched: (_, receive) => { deliver=receive;return release; },
    });
    renderWithBridge(<InboxScreen go={vi.fn()} selectGroup={vi.fn()} selectPeer={vi.fn()} />,bridge);
    fireEvent.click(screen.getByTestId('inbox-tab-mine'));
    fireEvent.click(await screen.findByRole('button',{ name:'Community' }));
    await waitFor(() => expect(deliver).toBeDefined());
    fireEvent.click(screen.getByRole('button',{ name:'Likes' }));
    expect(release).toHaveBeenCalledOnce();
    act(() => deliver?.({ ...reaction, content:'stale',sig:'' }));
    expect(screen.queryByText('stale')).toBeNull();
  });
  it('opens a reaction target, returns to Social, and marks just this stream', async () => {
    const view = mount();
    fireEvent.click(screen.getByTestId('inbox-tab-social'));
    fireEvent.click(await screen.findByText('🔥'));
    expect(await screen.findByText(target)).toBeInTheDocument();
    expect(useNotificationsStore.getState().socialSeen).toEqual([reaction.id]);
    fireEvent.click(screen.getByTestId('inline-reader-back'));
    expect(await screen.findByTestId('inbox-tab-social')).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByTitle('Mark all read'));
    expect(useNotificationsStore.getState().socialSeen).toHaveLength(2);
    expect(useReadStateStore.getState().inboxLastReadAt).toBe(123);
    fireEvent.click(screen.getByTestId('inbox-tab-mine'));
    expect(screen.queryByTitle('Mark all read')).toBeNull();
    await waitFor(() => expect(pool.querySocial).toHaveBeenCalledTimes(2));
    view.unmount();
    expect(stop).toHaveBeenCalledOnce();
  });

  it('retries history after a failed read and cancels the old filter', async () => {
    mount();
    await waitFor(() => expect(pool.subscribeSocial).toHaveBeenCalledOnce());
    pool.querySocial.mockRejectedValueOnce(new Error('offline'));
    fireEvent.click(screen.getByTestId('inbox-tab-mine'));
    fireEvent.click(await screen.findByRole('button', { name: 'Retry' }));
    expect(pool.querySocial.mock.calls.at(-2)?.[1].read.signal.aborted).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Zaps' }));
    expect(pool.querySocial.mock.calls.at(-1)?.[0][0]['#P']).toEqual([me]);
    expect(await screen.findByText(/Check your wallet/)).toBeInTheDocument();
  });
});
