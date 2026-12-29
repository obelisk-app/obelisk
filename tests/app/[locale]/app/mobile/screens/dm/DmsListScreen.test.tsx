import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen } from '@testing-library/react';
import { fakeBridge } from '@tests/support/fake-bridge';
import { renderWithBridge } from '@tests/support/render-with-bridge';
import type { JsDirectMessage } from '@/services/nostr-bridge';
import { setPreference } from '@/services/preferences/preferences';
import { DmsListScreen } from '@/app/[locale]/app/mobile/screens/dm/DmsListScreen';
import { MobileDmOptInScreen } from '@/app/[locale]/app/mobile/screens/dm/MobileDmOptInScreen';

const ensure = vi.hoisted(() => vi.fn());
vi.mock('@/services/social/profiles', async (orig) => ({
  ...(await orig<typeof import('@/services/social/profiles')>()),
  ensureSocialProfiles: ensure,
}));

const FRIEND = 'f'.repeat(63) + '1';
const STRANGER = 'e'.repeat(64);
const QUIET = 'd'.repeat(64);
const dm = (counterparty: string, createdAt: number, over: Partial<JsDirectMessage> = {}): JsDirectMessage =>
  ({ id: `${counterparty}-${createdAt}`, counterparty, outgoing: false, content: `msg ${createdAt}`, createdAt, ...over });

beforeEach(() => setPreference('directMessagesEnabled', true));
afterEach(() => setPreference('directMessagesEnabled', false));

function mount() {
  const go = vi.fn();
  const selectPeer = vi.fn();
  renderWithBridge(
    <DmsListScreen go={go} selectPeer={selectPeer} myFollows={[FRIEND]} />,
    fakeBridge({
      dmsByPeer: {
        [FRIEND]: [dm(FRIEND, 100), dm(FRIEND, 300, { outgoing: true, content: 'latest' }), dm(FRIEND, 200)],
        [STRANGER]: [dm(STRANGER, 250)],
        [QUIET]: [],
      },
      userMetadata: { [FRIEND]: { name: 'Fran', nip05: 'fran@example.org' } as never, [STRANGER]: { name: 'María Sol', nip05: 'sol@example.org' } as never },
    }),
  );
  return { go, selectPeer };
}

describe('DmsListScreen (phone)', () => {
  it('opens on Following with the latest message and your prefix', () => {
    mount();
    const tabs = document.querySelectorAll('.filter-tab');
    expect(tabs[0]).toHaveTextContent('Following · 1');
    expect(tabs[0]).toHaveClass('active');
    expect(tabs[1]).toHaveTextContent('Other · 1');
    expect(tabs[2]).toHaveTextContent('All · 2');
    const rows = document.querySelectorAll('.dm-row');
    expect(rows).toHaveLength(1);
    expect(rows[0]).toHaveTextContent('Fran');
    expect(rows[0].querySelector('.dm-preview')).toHaveTextContent('You: latest');
    expect(screen.queryByText('msg 250')).toBeNull();
    fireEvent.click(tabs[2]);
    expect(document.querySelectorAll('.dm-row')[1]).toHaveTextContent('msg 250');
  });

  it('shows a voice note from an unfollowed sender with a duration and no searchable object address', () => {
    const url = 'https://media.example/ciphertext';
    const note = dm(STRANGER, 10, { content: url, file: { url, mimeType: 'audio/mp4', algorithm: 'aes-gcm', key: 'k', nonce: 'n', x: 'hash', durationSeconds: 63 } });
    renderWithBridge(<DmsListScreen go={vi.fn()} selectPeer={vi.fn()} myFollows={[]} />, fakeBridge({ dmsByPeer: { [STRANGER]: [note] } }));
    fireEvent.click(document.querySelectorAll('.filter-tab')[1]);
    expect(screen.getByText('Voice message · 1:03')).toBeVisible();
    expect(document.body.textContent).not.toContain(url);
    fireEvent.click(screen.getByTestId('dm-search'));
    fireEvent.change(screen.getByTestId('dm-search-field'), { target: { value: 'ciphertext' } });
    expect(document.querySelector('.dm-row')).toBeNull();
  });

  it('shows decryption progress without a contradictory empty state', () => {
    const fake = fakeBridge({ dmLock: { status: 'unlocked', pendingDecryptions: 2, unopened: [] } });
    renderWithBridge(<DmsListScreen go={vi.fn()} selectPeer={vi.fn()} myFollows={[]} />, fake);
    expect(screen.getByTestId('dm-unlocking')).toBeVisible();
    expect(screen.queryByText('No conversations yet')).toBeNull();
  });

  it('switches to everyone else and opens a conversation', () => {
    const { selectPeer } = mount();
    fireEvent.click(document.querySelectorAll('.filter-tab')[1]);
    const rows = document.querySelectorAll('.dm-row');
    expect(rows).toHaveLength(1);
    expect(rows[0].querySelector('.dm-preview')).toHaveTextContent('msg 250');
    fireEvent.click(rows[0]);
    expect(selectPeer).toHaveBeenCalledWith(STRANGER);
  });

  it('asks for every listed profile in one batch', () => {
    ensure.mockClear();
    mount();
    expect(ensure).toHaveBeenCalledWith([FRIEND, STRANGER]);
  });

  it('opens a new conversation from the + button', () => {
    const { go } = mount();
    fireEvent.click(screen.getByRole('button', { name: 'New message' }));
    expect(go).toHaveBeenCalledWith('compose-dm');
  });

  it('searches names and earlier opened messages across the inbox without starting a new DM', () => {
    const { go, selectPeer } = mount();
    fireEvent.click(screen.getByTestId('dm-search'));
    const field = screen.getByTestId('dm-search-field');
    fireEvent.change(field, { target: { value: 'FRAN' } });
    expect(screen.getByText('Fran')).toBeVisible();
    expect(screen.getByText('fran@example.org')).toBeVisible();
    expect(screen.queryByText('msg 250')).toBeNull();
    fireEvent.change(field, { target: { value: 'maria' } });
    expect(screen.getByText('María Sol')).toBeVisible();
    expect(screen.getByText('sol@example.org')).toBeVisible();
    fireEvent.change(field, { target: { value: 'msg 100' } });
    expect(screen.getByText('msg 100')).toBeVisible();
    fireEvent.change(field, { target: { value: '250' } });
    fireEvent.click(screen.getByText('msg 250'));
    expect(selectPeer).toHaveBeenCalledWith(STRANGER);
    expect(go).not.toHaveBeenCalled();
    fireEvent.keyDown(field, { key: 'Escape' });
    expect(screen.queryByTestId('dm-search-field')).toBeNull();
    expect(screen.getByText('Fran')).toBeVisible();
  });
});

describe('MobileDmOptInScreen', () => {
  it('shows the opt-in gate under the DMs title', () => {
    const onSecondary = vi.fn();
    renderWithBridge(<MobileDmOptInScreen onSecondary={onSecondary} secondaryLabel="Back" />, fakeBridge());
    expect(document.querySelector('[data-screen="dms-list"] h2')).not.toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(onSecondary).toHaveBeenCalled();
  });
});
