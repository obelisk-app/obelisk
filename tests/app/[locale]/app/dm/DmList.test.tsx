import { act, cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { JsDirectMessage } from '@/services/nostr-bridge';

vi.mock('@/services/social/profiles', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/services/social/profiles')>()),
  ensureSocialProfiles: vi.fn(async () => {}),
}));
vi.mock('@/hooks/identity/useNostrUserSearch', () => ({
  useNostrUserSearch: () => ({ directHit: null, nip05Hit: null, nostrResults: [], loading: false }),
}));

import DmList from '@/app/[locale]/app/dm/DmList';
import { useReadStateStore } from '@/store/read-state';
import { useModerationStore } from '@/store/moderation';
import { setDmOptInEnabled } from '@/services/chat/dm/opt-in';
import { fakeBridge } from '@tests/support/fake-bridge';
import { renderWithBridge } from '@tests/support/render-with-bridge';

const ALICE = 'a'.repeat(64);
const BOB = 'b'.repeat(64);

const dm = (peer: string, content: string, createdAt: number, outgoing = false): JsDirectMessage => ({
  id: `${peer}-${createdAt}`,
  counterparty: peer,
  content,
  createdAt,
  outgoing,
} as JsDirectMessage);

const contacts = (...pubkeys: string[]) => ({ kind: 3, tags: pubkeys.map((p) => ['p', p]), content: '', created_at: 1, pubkey: 'f'.repeat(64), id: 'c', sig: 's' });

function renderList(dmsByPeer: Record<string, JsDirectMessage[]>, follows: string[] = [], onPick = vi.fn(), activePeer: string | null = null) {
  const fake = fakeBridge(
    { dmsByPeer, myContactList: contacts(...follows) as never },
    { disableDirectMessages: vi.fn() },
  );
  renderWithBridge(<DmList activePeer={activePeer} onPick={onPick} />, fake);
  return { onPick };
}

describe('DmList', () => {
  beforeEach(() => setDmOptInEnabled(true));
  afterEach(() => {
    cleanup();
    setDmOptInEnabled(false);
    useModerationStore.setState({ mutedPubkeys: [], blockedPubkeys: [] });
    useReadStateStore.setState({ dmCursors: {} });
  });

  it('opens on Following and offers Other and All in that order', () => {
    renderList({ [ALICE]: [dm(ALICE, 'hi alice', 10)], [BOB]: [dm(BOB, 'hi bob', 20)] }, [ALICE]);
    expect(screen.getByTestId('dm-tab-follows')).toHaveAttribute('aria-selected', 'true');
    expect(screen.getAllByRole('tab').map(tab => tab.dataset.testid)).toEqual(['dm-tab-follows', 'dm-tab-others', 'dm-tab-all', 'dm-tab-unread']);
    expect(within(screen.getByTestId('dm-tab-all')).getByText('2')).toBeInTheDocument();
    expect(within(screen.getByTestId('dm-tab-follows')).getByText('1')).toBeInTheDocument();
    expect(within(screen.getByTestId('dm-tab-others')).getByText('1')).toBeInTheDocument();
    expect(screen.getByText('hi alice')).toBeInTheDocument();
    expect(screen.queryByText('hi bob')).toBeNull();
    fireEvent.click(screen.getByTestId('dm-tab-others'));
    expect(screen.getByText('hi bob')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('dm-tab-all'));
    expect(screen.getByText('hi alice')).toBeVisible();
    expect(screen.getByText('hi bob')).toBeVisible();
  });

  it('uses the row cursors for Unread and skips muted, blocked and outbound messages', () => {
    const now = Math.floor(Date.now() / 1000);
    const quiet = 'c'.repeat(64), blocked = 'd'.repeat(64);
    useModerationStore.setState({ mutedPubkeys: [quiet], blockedPubkeys: [blocked] });
    renderList({
      [ALICE]: [dm(ALICE, 'one', now - 5), dm(ALICE, 'two', now - 2)],
      [BOB]: [dm(BOB, 'sent', now, true)],
      [quiet]: [dm(quiet, 'quiet', now)],
      [blocked]: [dm(blocked, 'blocked', now)],
    }, [ALICE]);
    const tab = screen.getByTestId('dm-tab-unread');
    expect(within(tab).getByText('1')).toBeVisible();
    fireEvent.click(tab);
    expect(screen.getByText('two')).toBeVisible();
    expect(screen.queryByText(/sent|quiet|blocked/)).toBeNull();
    act(() => useReadStateStore.setState({ dmCursors: { [ALICE]: now * 1000 } }));
    expect(screen.getByText('No unread conversations')).toBeVisible();
    fireEvent.click(screen.getByTestId('dm-tab-all'));
    expect(screen.getByText('quiet')).toBeVisible();
    expect(screen.queryByText('blocked')).toBeNull();
  });

  it('finds earlier local text across tabs without public search, file URLs or signer calls', () => {
    const onPick = vi.fn(), unlockDirectMessages = vi.fn();
    const url = 'https://media.example/private-object';
    const fake = fakeBridge({ dmsByPeer: {
      [ALICE]: [dm(ALICE, 'older message', 1), dm(ALICE, 'newer message', 2), dm(ALICE, 'last', 3)],
      [BOB]: [{ ...dm(BOB, url, 42), file: { url, mimeType: 'image/png', algorithm: 'aes-gcm', key: 'k', nonce: 'n', x: 'hash' } }],
    }, userMetadata: { [BOB]: { name: 'Milo', nip05: 'milo@example.org' } as never } }, { unlockDirectMessages, disableDirectMessages: vi.fn() });
    renderWithBridge(<DmList activePeer={null} onPick={onPick} />, fake);
    fireEvent.click(screen.getByTestId('dm-search'));
    const field = screen.getByTestId('dm-search-field');
    fireEvent.change(field, { target: { value: 'MESSAGE' } });
    fireEvent.click(screen.getByText('newer message'));
    expect(onPick).toHaveBeenCalledWith(ALICE);
    expect(screen.queryByText('older message')).toBeNull();
    fireEvent.change(field, { target: { value: 'milo' } });
    expect(screen.getByText('milo@example.org')).toBeVisible();
    fireEvent.change(field, { target: { value: 'private-object' } });
    expect(screen.queryByText('Milo')).toBeNull();
    expect(screen.queryByTestId('dm-composer-search')).toBeNull();
    expect(unlockDirectMessages).not.toHaveBeenCalled();
    fireEvent.keyDown(field, { key: 'Escape' });
    expect(screen.getByTestId('dm-tab-follows')).toHaveAttribute('aria-selected', 'true');
    fireEvent.click(screen.getByTestId('dm-search'));
    fireEvent.click(screen.getByRole('button', { name: 'New DM' }));
    expect(screen.queryByTestId('dm-search-field')).toBeNull();
    expect(screen.getByTestId('dm-compose-input')).toHaveValue('');
  });

  it('points to Other when no follow has written', () => {
    renderList({ [BOB]: [dm(BOB, 'hi bob', 20)] }, [ALICE]);
    expect(screen.getByTestId('dm-tab-follows')).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByText(/Check Other/)).toBeVisible();
    fireEvent.click(screen.getByTestId('dm-tab-others'));
    expect(screen.getByText('hi bob')).toBeVisible();
  });

  it('offers discovery without claiming an undiscovered inbox is empty', () => {
    const fake = fakeBridge({ dmLock: { status: 'locked', unopened: [100] } }, { disableDirectMessages: vi.fn() });
    renderWithBridge(<DmList activePeer={null} onPick={vi.fn()} />, fake);
    expect(screen.getByTestId('dm-discover')).toBeVisible();
    expect(screen.queryByText('No conversations yet')).toBeNull();
  });

  it('keeps encrypted object addresses out of file previews', () => {
    const url = 'https://media.example/1234';
    renderList({ [ALICE]: [{ ...dm(ALICE, url, 42), file: { url, mimeType: 'image/png', algorithm: 'aes-gcm', key: 'k', nonce: 'n', x: 'hash' } }] });
    fireEvent.click(screen.getByTestId('dm-tab-others'));
    expect(screen.getByText('Encrypted attachment')).toBeVisible();
    expect(document.body.textContent).not.toContain(url);
  });

  it('says when everyone is in Follows', () => {
    renderList({ [ALICE]: [dm(ALICE, 'hi', 10)] }, [ALICE]);
    fireEvent.click(screen.getByTestId('dm-tab-others'));
    expect(screen.getByText('All your chats are with people you follow.')).toBeInTheDocument();
  });

  it('lists the newest conversation first and previews the last message', () => {
    renderList({
      [ALICE]: [dm(ALICE, 'old', 10)],
      [BOB]: [dm(BOB, 'first', 5), dm(BOB, `  sent\n\nby   me ${'x'.repeat(80)}`, 30, true)],
    });
    fireEvent.click(screen.getByTestId('dm-tab-all'));
    const previews = screen.getAllByText(/old|You:/).map((p) => p.textContent);
    // Whitespace runs collapse to one space (a leading run too), then 60 characters.
    expect(previews[0]).toBe(`You: ${` sent by me ${'x'.repeat(80)}`.slice(0, 60)}`);
    expect(previews[1]).toBe('old');
  });

  it('opens the picked conversation', () => {
    const { onPick } = renderList({ [BOB]: [dm(BOB, 'hi bob', 20)] });
    fireEvent.click(screen.getByTestId('dm-tab-others'));
    fireEvent.click(screen.getByText('hi bob'));
    expect(onPick).toHaveBeenCalledWith(BOB);
  });

  it('with no conversations offers to start one, which opens the search', () => {
    renderList({});
    expect(screen.getByText('No conversations yet')).toBeInTheDocument();
    expect(screen.queryByTestId('dm-composer-search')).toBeNull();
    fireEvent.click(screen.getByText('Start a conversation'));
    expect(screen.getByTestId('dm-composer-search')).toBeInTheDocument();
  });

  it('the search button toggles the composer, and Escape closes it', () => {
    renderList({});
    const toggle = screen.getByRole('button', { name: 'New DM' });
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-pressed', 'true');
    fireEvent.keyDown(screen.getByTestId('dm-compose-input'), { key: 'Escape' });
    expect(screen.queryByTestId('dm-composer-search')).toBeNull();
    fireEvent.click(toggle);
    fireEvent.click(toggle);
    expect(screen.queryByTestId('dm-composer-search')).toBeNull();
  });

  it('explains where the DM cache lives instead of clearing it', () => {
    const alert = vi.spyOn(window, 'alert').mockImplementation(() => {});
    renderList({});
    fireEvent.click(screen.getByRole('button', { name: 'Where your direct messages are kept' }));
    expect(alert).toHaveBeenCalledWith(expect.stringContaining('Settings > Data on this device'));
    alert.mockRestore();
  });

  it('marks unread conversations with a capped count', () => {
    const now = Math.floor(Date.now() / 1000);
    const many = Array.from({ length: 120 }, (_, i) => dm(BOB, `m${i}`, now - 120 + i));
    renderList({ [BOB]: many }, [BOB]);
    expect(screen.getByText('99+')).toBeInTheDocument();
  });
});
