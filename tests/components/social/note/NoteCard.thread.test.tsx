vi.mock('@/hooks/session/useSession', async () => {
  const { sessionMock } = await import('@tests/support/mocks/session');
  const { userMetadataFixture } = await import('@tests/support/mocks/nostr-bridge');
  const readProfile: typeof import('@/services/nostr-bridge')['useUserMetadata'] = () => userMetadataFixture({ displayName: 'Alice' });
  return sessionMock({
    useMyPubkey: () => 'me'.padEnd(64, '0'),
    useSessionProfile: () => readProfile((() => 'me'.padEnd(64, '0'))()),
  });
});
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { Event as NostrEvent } from 'nostr-tools';
import { LocaleProvider } from '@tests/support/intl';

vi.mock('@/services/social/engagement', () => ({
  ensureCounts: vi.fn(),
  getCounts: vi.fn().mockReturnValue({ reactionCount: 0, repostCount: 0, zapTotalSats: 0, replyCount: 3 }),
  subscribeCounts: () => () => {},
  recordRepost: vi.fn(),
  ZERO_COUNTS: { reactionCount: 0, repostCount: 0, zapTotalSats: 0, replyCount: 0 },
}));

vi.mock('@/services/nostr-bridge', async () => {
  const { bridgeMock, userMetadataFixture } = await import('@tests/support/mocks/nostr-bridge');
  return bridgeMock({

    useMyFollows: () => [],
    useCurrentRelayUrl: () => 'wss://public.obelisk.ar',
    useUserMetadata: () => userMetadataFixture({ displayName: 'Alice' }),
    nostrActions: { ensureUserMetadata: vi.fn().mockResolvedValue(undefined) },
  });
});

vi.mock('@/components/chat/message/MessageContent', () => ({
  default: ({ content }: { content: string }) => <div>{content}</div>,
}));

import NoteCard from '@/components/social/note/NoteCard';

const NOTE: NostrEvent = {
  id: 'e'.repeat(64),
  pubkey: 'a'.repeat(64),
  content: 'gm nostr',
  created_at: 1000,
  tags: [],
  kind: 1,
  sig: '',
};

const renderCard = (props: Record<string, unknown>) => render(
  <LocaleProvider initialLocale="en">
    <NoteCard note={NOTE} {...props} />
  </LocaleProvider>,
);

/**
 * A note in a feed is a fragment: the post it answers, the replies under
 * it, who reacted. All of that used to live behind a ⋯ item, so the obvious
 * gesture (tap the thing you want to read more of) did nothing.
 */
describe('opening a note', () => {
  it('opens the thread when the card is clicked', () => {
    const onOpenNote = vi.fn();
    renderCard({ onOpenNote });

    fireEvent.click(screen.getByText('gm nostr'));
    expect(onOpenNote).toHaveBeenCalledWith(NOTE.id);
  });

  it('leaves the controls inside it alone', () => {
    // The card is full of real buttons: author, ⋯, the action row. A click
    // on one of those is not a click on the card.
    const onOpenNote = vi.fn();
    renderCard({ onOpenNote, onOpenProfile: vi.fn() });

    fireEvent.click(screen.getByTestId('note-more'));
    expect(onOpenNote).not.toHaveBeenCalled();
  });

  it('does not fire when the click was the end of a text selection', () => {
    const onOpenNote = vi.fn();
    renderCard({ onOpenNote });
    vi.spyOn(window, 'getSelection').mockReturnValue(
      { toString: () => 'gm' } as unknown as Selection,
    );

    fireEvent.click(screen.getByText('gm nostr'));
    expect(onOpenNote).not.toHaveBeenCalled();
    vi.restoreAllMocks();
  });

  it('opens the comments from the reply count, not a blank composer', () => {
    // The count says how many replies exist; tapping it and getting an
    // empty compose box answers a question nobody asked.
    const onOpenNote = vi.fn();
    const onReply = vi.fn();
    renderCard({ onOpenNote, onReply });

    fireEvent.click(screen.getByTestId('note-reply'));
    expect(onOpenNote).toHaveBeenCalledWith(NOTE.id);
    expect(onReply).not.toHaveBeenCalled();
  });

  it('still composes where there is no thread to open', () => {
    const onReply = vi.fn();
    renderCard({ onReply });

    fireEvent.click(screen.getByTestId('note-reply'));
    expect(onReply).toHaveBeenCalled();
  });

  it('gives the keyboard a real control for the same thing', () => {
    const onOpenNote = vi.fn();
    renderCard({ onOpenNote });

    fireEvent.click(screen.getByTestId('note-open-thread'));
    expect(onOpenNote).toHaveBeenCalledWith(NOTE.id);
  });

  it('is not clickable where a note is only being quoted', () => {
    const onOpenNote = vi.fn();
    renderCard({ onOpenNote, variant: 'quoted' });

    fireEvent.click(screen.getByText('gm nostr'));
    expect(onOpenNote).not.toHaveBeenCalled();
  });
});

describe('header layout', () => {
  const REPLY: NostrEvent = {
    ...NOTE,
    id: 'f'.repeat(64),
    tags: [['e', 'd'.repeat(64), '', 'root', 'b'.repeat(64)]],
  };

  const renderNote = (note: NostrEvent, props: Record<string, unknown> = {}) => render(
    <LocaleProvider initialLocale="en">
      <NoteCard note={note} {...props} />
    </LocaleProvider>,
  );

  it('keeps the timestamp on the name row when there is nothing else to say', () => {
    // It used to sit alone on a second line, leaving an empty indented band
    // under every non-reply: a wasted row per card.
    renderNote(NOTE, { onOpenNote: vi.fn() });
    const stamp = screen.getByTestId('note-open-thread');
    // The row the timestamp sits in is the one carrying the author's name.
    const row = stamp.closest('div');
    expect(row).toContainElement(screen.getByText('Alice'));
  });

  it('shows the parent above the reply, leaving the timestamp on the author row', () => {
    renderNote(REPLY, { onOpenNote: vi.fn() });
    const stamp = screen.getByTestId('note-open-thread');
    const context = screen.getByTestId('reply-context');
    expect(context).toContainElement(screen.getByTestId('reply-line-author'));
    expect(stamp.closest('header')).not.toContainElement(context);
    expect(stamp.closest('div')).toHaveTextContent('Alice');
    expect(context.nextElementSibling).toBe(stamp.closest('header'));
  });

  it('omits the parent preview when the thread has already rendered that parent', () => {
    const { rerender } = renderNote(REPLY);
    expect(screen.getByTestId('reply-context')).toBeInTheDocument();
    rerender(<LocaleProvider initialLocale="en">
      <NoteCard note={REPLY} visibleParentId={REPLY.tags[0][1]} />
    </LocaleProvider>);
    expect(screen.queryByTestId('reply-context')).toBeNull();
    expect(screen.getByText(REPLY.content)).toBeInTheDocument();
  });

  it('still shows the time on a note with no thread handler', () => {
    renderNote(NOTE);
    expect(screen.queryByTestId('note-open-thread')).toBeNull();
    expect(document.querySelector('time')).toBeInTheDocument();
  });
});
