import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Event as NostrEvent } from 'nostr-tools';
import { LocaleProvider } from '@tests/support/intl';

const writeText = vi.fn();

const publishDelete = vi.hoisted(() => vi.fn());
vi.mock('@/services/social/publish', () => ({ publishDelete }));

import NoteMenu from '@/components/social/note/NoteMenu';
import { useModerationStore } from '@/store/moderation';
import { useToastStore } from '@/store/feedback/toast';
import { waitFor } from '@testing-library/react';

const note: NostrEvent = {
  id: 'a'.repeat(64),
  pubkey: 'b'.repeat(64),
  content: 'the note text',
  created_at: 1000,
  tags: [['t', 'nostr']],
  kind: 1,
  sig: 'c'.repeat(128),
};

/** Fresh mount each time: clicking an item closes the menu. */
const open = (isMine = false) => {
  cleanup();
  render(
    <LocaleProvider initialLocale="en"><NoteMenu note={note} isMine={isMine} /></LocaleProvider>,
  );
  fireEvent.click(screen.getByTestId('note-more'));
};

beforeEach(() => {
  writeText.mockClear();
  publishDelete.mockReset().mockResolvedValue({});
  useToastStore.getState().clearToasts();
  Object.assign(navigator, { clipboard: { writeText }, share: undefined });
  useModerationStore.setState({ mutedPubkeys: [], blockedPubkeys: [] });
});

describe('NoteMenu', () => {
  it.each([true, false])('renders one SVG per action (own note: %s)', (mine) => {
    open(mine);
    const rows = screen.getByTestId('note-menu').querySelectorAll('[role="menuitem"]');
    expect(rows.length).toBeGreaterThanOrEqual(8);
    for (const row of rows) expect(row.querySelectorAll('svg')).toHaveLength(1);
  });
  it('offers far more than copy-link and mute', () => {
    // It used to hold exactly two items, which made it look like an
    // afterthought on what is a signed event on a public network.
    open();
    for (const id of [
      'note-menu-share',
      'note-menu-copy-link',
      'note-menu-raw',
      'note-menu-copy-id',
      'note-menu-copy-npub',
      'note-menu-copy-text',
      'note-menu-mute',
    ]) {
      expect(screen.getByTestId(id)).toBeInTheDocument();
    }
  });

  it('copies an Obelisk share link, not an njump one', () => {
    open();
    fireEvent.click(screen.getByTestId('note-menu-copy-link'));
    const copied = writeText.mock.calls[0][0] as string;
    expect(copied).toContain('/notes/');
    expect(copied).not.toContain('njump.me');
  });

  it('does not offer other clients: that belongs on the /notes page', () => {
    // Inside the app the reader is already in a client, and this menu is for
    // acting on a note. The offer is useful on the shared-link page, where
    // they arrived from outside and may prefer their own client.
    open();
    expect(screen.queryByTestId('note-menu-client-default')).not.toBeInTheDocument();
    expect(screen.queryByTestId('note-menu-client-jumble')).not.toBeInTheDocument();
    expect(screen.queryByTestId('note-menu-njump')).not.toBeInTheDocument();
  });

  it('shows the raw signed event', () => {
    open();
    fireEvent.click(screen.getByTestId('note-menu-raw'));
    const json = screen.getByTestId('note-raw-json').textContent ?? '';
    expect(JSON.parse(json)).toMatchObject({ id: note.id, sig: note.sig, kind: 1 });
    // The shared ModalHeader: the copy button sits in it, and it can be closed.
    expect(screen.getByTestId('note-raw-copy')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByTestId('note-raw-modal')).toBeNull();
  });

  it('copies the note text', () => {
    open();
    fireEvent.click(screen.getByTestId('note-menu-copy-text'));
    expect(writeText).toHaveBeenCalledWith('the note text');
  });

  it('copies the author npub', () => {
    open();
    fireEvent.click(screen.getByTestId('note-menu-copy-npub'));
    expect(writeText.mock.calls.at(-1)?.[0]).toMatch(/^npub1/);
  });

  it('offers deletion only on your own notes', () => {
    open(false);
    expect(screen.queryByTestId('note-menu-delete')).not.toBeInTheDocument();

    open(true);
    expect(screen.getByTestId('note-menu-delete')).toBeInTheDocument();
    // Muting yourself makes no sense.
    expect(screen.queryByTestId('note-menu-mute')).not.toBeInTheDocument();
  });

  it('renders outside the note card, not inside it', () => {
    // Note cards carry `contain: paint`, which clips their children and traps
    // their stacking context: an in-card menu rendered UNDER the next note
    // no matter its z-index. Portalling to body is the only fix that keeps
    // the containment (and so the scroll performance it buys).
    cleanup();
    const { container } = render(
      <LocaleProvider initialLocale="en">
        <div className="note-card" data-testid="card">
          <NoteMenu note={note} isMine={false} />
        </div>
      </LocaleProvider>,
    );
    fireEvent.click(screen.getByTestId('note-more'));

    const menu = screen.getByTestId('note-menu');
    expect(menu).toBeInTheDocument();
    expect(container.querySelector('[data-testid="note-menu"]')).toBeNull();
    expect(menu.closest('.note-card')).toBeNull();
    expect(document.body.contains(menu)).toBe(true);
  });

  it('is positioned with fixed coordinates so containment cannot clip it', () => {
    open();
    const menu = screen.getByTestId('note-menu');
    expect(menu.style.position).toBe('fixed');
  });

  it('closes on Escape', () => {
    open();
    expect(screen.getByTestId('note-menu')).toBeInTheDocument();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByTestId('note-menu')).not.toBeInTheDocument();
  });

  it('deletes your own note, says so and tells the host', async () => {
    cleanup();
    const onDeleted = vi.fn();
    render(<LocaleProvider initialLocale="en"><NoteMenu note={note} isMine onDeleted={onDeleted} /></LocaleProvider>);
    fireEvent.click(screen.getByTestId('note-more'));
    fireEvent.click(screen.getByTestId('note-menu-delete'));
    expect(screen.queryByTestId('note-menu')).not.toBeInTheDocument();
    await waitFor(() => expect(onDeleted).toHaveBeenCalled());
    expect(publishDelete).toHaveBeenCalledWith(note);
    expect(useToastStore.getState().toasts).toHaveLength(1);
  });

  it('reports a failed delete and keeps the note', async () => {
    publishDelete.mockRejectedValue(new Error('relay said no'));
    cleanup();
    const onDeleted = vi.fn();
    render(<LocaleProvider initialLocale="en"><NoteMenu note={note} isMine onDeleted={onDeleted} /></LocaleProvider>);
    fireEvent.click(screen.getByTestId('note-more'));
    fireEvent.click(screen.getByTestId('note-menu-delete'));
    await waitFor(() => expect(useToastStore.getState().toasts).toHaveLength(1));
    expect(onDeleted).not.toHaveBeenCalled();
  });

  it('mutes the author and closes', () => {
    open();
    fireEvent.click(screen.getByTestId('note-menu-mute'));
    expect(useModerationStore.getState().mutedPubkeys).toContain(note.pubkey);
    expect(screen.queryByTestId('note-menu')).not.toBeInTheDocument();
  });

  it('copies the share link when there is no share sheet, and says so', async () => {
    writeText.mockResolvedValue(undefined);
    open();
    fireEvent.click(screen.getByTestId('note-menu-share'));
    await waitFor(() => expect(screen.queryByTestId('note-menu')).not.toBeInTheDocument());
    expect(writeText).toHaveBeenCalledTimes(1);
    expect(useToastStore.getState().toasts).toHaveLength(1);
  });

  it('closes the menu when the raw view opens, and closes the raw view', () => {
    open();
    fireEvent.click(screen.getByTestId('note-menu-raw'));
    expect(screen.queryByTestId('note-menu')).not.toBeInTheDocument();
    expect(screen.getByTestId('note-raw-id')).toHaveTextContent(note.id);
    fireEvent.click(screen.getByTestId('note-raw-copy'));
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining(note.id));
  });
});
