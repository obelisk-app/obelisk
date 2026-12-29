import { describe, it, expect, vi, beforeEach } from 'vitest';
import { finalizeEvent } from 'nostr-tools/pure';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { LocaleProvider } from '@tests/support/intl';

const parent = finalizeEvent({ kind: 1, content: 'the parent', created_at: 1, tags: [] }, new Uint8Array(32).fill(9));
const AUTHOR = parent.pubkey;
const PARENT_ID = parent.id;
const fetchNote = vi.fn(async () => [parent]);
vi.mock('@/services/social/pool', () => ({ querySocial: () => fetchNote() }));

vi.mock('@nostr-wot/data', async orig => ({
  ...await orig<object>(),
  shortNpub: (hex: string) => `npub1${hex.slice(0, 6)}…`,
}));

vi.mock('@/hooks/social/profile/useAuthor', () => ({
  useAuthor: (pubkey: string | null) => (pubkey === AUTHOR ? { displayName: 'Alice', picture: 'https://example.org/alice.png' } : null),
}));

import ReplyLine from '@/components/social/note/ReplyLine';
import { __resetNotePreviewCache } from '@/services/social/note-preview';

const renderLocalized = (ui: React.ReactElement) => render(
  <LocaleProvider initialLocale="en">{ui}</LocaleProvider>,
);

describe('ReplyLine', () => {
  beforeEach(() => {
    __resetNotePreviewCache();
    fetchNote.mockClear();
  });

  /**
   * The whole point: a reply used to say only "Reply", naming neither who is
   * being answered nor offering a way to go read them.
   */
  it('names the author the note is replying to', () => {
    renderLocalized(
      <ReplyLine parent={{ id: PARENT_ID, author: AUTHOR, relay: null }} />,
    );
    expect(screen.getByText('Replying to')).toBeTruthy();
    expect(screen.getByTestId('reply-line-author').textContent).toBe('Alice');
  });

  /** The tag already carried the pubkey, so asking a relay would be waste. */
  it('does not fetch the parent when the tag named its author', () => {
    renderLocalized(
      <ReplyLine parent={{ id: PARENT_ID, author: AUTHOR, relay: null }} />,
    );
    expect(fetchNote).not.toHaveBeenCalled();
  });

  it('fetches the parent when the tag omitted the author', async () => {
    renderLocalized(
      <ReplyLine parent={{ id: PARENT_ID, author: null, relay: null }} />,
    );
    expect(await screen.findByText('Alice')).toBeTruthy();
    expect(fetchNote).toHaveBeenCalled();
  });

  it('shows the real parent and portrait, then opens just that note from the excerpt', async () => {
    const user = userEvent.setup();
    const onOpenNote = vi.fn();
    const onCardClick = vi.fn();
    renderLocalized(
      <div onClick={onCardClick}>
        <ReplyLine parent={{ id: PARENT_ID, author: 'b'.repeat(64), relay: null }} onOpenNote={onOpenNote} />
      </div>,
    );
    expect(screen.queryByTestId('reply-line-open-parent')).toBeNull();
    const open = await screen.findByTestId('reply-line-open-parent');
    expect(open).toHaveTextContent(parent.content);
    expect(screen.getByTestId('reply-context').querySelector('img')).toHaveAttribute('src', 'https://example.org/alice.png');
    expect(screen.getByTestId('reply-line-author')).toHaveTextContent('Alice');
    expect(screen.queryByText('view note')).toBeNull();
    await user.click(open);
    expect(onOpenNote).toHaveBeenCalledWith(PARENT_ID);
    expect(onCardClick).not.toHaveBeenCalled();
  });

  it('opens the parent author profile without also opening the card', async () => {
    const user = userEvent.setup();
    const onOpenProfile = vi.fn();
    const onCardClick = vi.fn();
    renderLocalized(
      <div onClick={onCardClick}>
        <ReplyLine parent={{ id: PARENT_ID, author: AUTHOR, relay: null }} onOpenProfile={onOpenProfile} />
      </div>,
    );
    await user.click(screen.getByTestId('reply-line-author'));
    expect(onOpenProfile).toHaveBeenCalledWith(AUTHOR);
    // The card's own handler opens the *reply's* thread: firing both would
    // navigate somewhere the reader did not ask for.
    expect(onCardClick).not.toHaveBeenCalled();
  });

  it('still renders a line when the parent cannot be resolved', async () => {
    fetchNote.mockResolvedValueOnce([]);
    renderLocalized(<ReplyLine parent={{ id: PARENT_ID, author: null, relay: null }} />);
    expect(await screen.findByText('a note')).toBeTruthy();
  });
});
