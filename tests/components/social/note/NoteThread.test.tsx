vi.mock('@/hooks/session/useSession', async () => {
  const { sessionMock } = await import('@tests/support/mocks/session');
  return sessionMock({
    useMyPubkey: () => ME,
  });
});
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Event as NostrEvent, Filter } from 'nostr-tools';
import { LocaleProvider } from '@tests/support/intl';

/**
 * NoteThread is a state machine fed by two async chains per note: the note
 * and its parents (sequential, bounded) and its pages of replies. These
 * tests drive both chains by hand so the order of arrival is the test's
 * choice, which is what the component has to be right about.
 */

const ME = 'f'.repeat(64);
const AUTHOR = 'b'.repeat(64);
const ROOT = 'a'.repeat(64);
const PARENT = 'c'.repeat(64);
const GRAND = 'd'.repeat(64);
const OTHER = 'e'.repeat(64);
const REPLY_1 = '1'.repeat(64);
const REPLY_2 = '2'.repeat(64);
const PUBLISHED = '3'.repeat(64);

type Entry = { id: string; pubkey: string; content: string; createdAt: number; tags: string[][] };

type Deferred<T> = { promise: Promise<T>; resolve: (value: T) => void; reject: (reason: unknown) => void };

/**
 * Hoisted so the `vi.mock` factories below (which vitest lifts above every
 * import) can reach it. Each id gets one deferred per request kind, created
 * on first use by either the component or the test, so a test may resolve a
 * request before or after the component issues it.
 */
const sdk = vi.hoisted(() => {
  const deferred = <T,>(): Deferred<T> => {
    let resolve!: (value: T) => void;
    let reject!: (reason: unknown) => void;
    const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
    return { promise, resolve, reject };
  };
  const notes = new Map<string, Deferred<Entry | null>>();
  const threads = new Map<string, Deferred<Entry[]>>();
  const noteRequests: string[] = [];
  const slot = <T,>(map: Map<string, Deferred<T>>, id: string): Deferred<T> => {
    let d = map.get(id);
    if (!d) { d = deferred<T>(); map.set(id, d); }
    return d;
  };
  return {
    noteRequests,
    note: (id: string) => slot(notes, id),
    thread: (id: string) => slot(threads, id),
    retry: (id: string) => threads.delete(id),
    reset() { notes.clear(); threads.clear(); noteRequests.length = 0; },
  };
});

// These deferred fixtures use fixed ids for cyclic-parent cases. Signature
// verification with signed events is covered at the shared reader boundary.
vi.mock('nostr-tools/pure', async orig => ({ ...await orig<object>(), verifyEvent: () => true }));
vi.mock('@/services/social/pool', () => ({
  querySocial: async ([filter]: Filter[]) => {
    if (filter['#e']) {
      const rows = await sdk.thread(filter['#e'][0]).promise;
      return rows.map(row => ({ ...row, created_at: row.createdAt, sig: 'fixture', kind: 1 }));
    }
    if (!filter.ids) return [];
    const [id] = filter.ids;
    sdk.noteRequests.push(id);
    const note = await sdk.note(id).promise;
    return note ? [{ ...note, created_at: note.createdAt, sig: 'fixture', kind: 1 }] : [];
  },
}));

vi.mock('@/services/nostr-bridge', async () => {
  const { bridgeMock } = await import('@tests/support/mocks/nostr-bridge');
  return bridgeMock({  });
});

vi.mock('@/components/social/note/NoteCard', () => ({
  default: ({ note }: { note: NostrEvent }) => (
    <article data-testid={`note-${note.id}`}>{note.content}</article>
  ),
}));

vi.mock('@/components/social/composer/NoteComposer', () => ({
  default: ({ onPublished }: { onPublished?: (event: NostrEvent) => void }) => (
    <button
      type="button"
      data-testid="composer-publish"
      onClick={() => onPublished?.({
        id: PUBLISHED, pubkey: ME, content: 'mine', created_at: 9, tags: [['e', ROOT, '', 'root']], kind: 1, sig: 'fixture',
      })}
    >
      publish
    </button>
  ),
}));

import NoteThread from '@/components/social/note/NoteThread';
import { invalidateRuntimeCaches } from '@/services/local-data/runtime-caches';

const entry = (id: string, content: string, replyTo?: string): Entry => ({
  id,
  pubkey: AUTHOR,
  content,
  createdAt: 1,
  tags: replyTo ? [['e', replyTo, '', 'reply']] : [],
});

const renderThread = (noteId: string) => render(
  <LocaleProvider initialLocale="en"><NoteThread noteId={noteId} /></LocaleProvider>,
);

const settle = () => act(async () => { await Promise.resolve(); });

/** Resolve a request and let the component's continuation run. */
const resolveNote = async (id: string, value: Entry | null) => {
  await act(async () => { sdk.note(id).resolve(value); });
};
const resolveThread = async (id: string, value: Entry[]) => {
  await act(async () => { sdk.thread(id).resolve(value); });
};

/** Ids of the rendered cards, in document order. */
const renderedIds = () =>
  screen.queryAllByTestId(/^note-[0-9a-f]{64}$/).map((el) => el.getAttribute('data-testid')!.slice('note-'.length));

describe('NoteThread', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    invalidateRuntimeCaches({ scope: 'account' });
    localStorage.clear(); sdk.reset();
  });
  afterEach(() => { vi.useRealTimers(); });

  it('shows a skeleton until the note arrives, then the chain oldest first, then the replies', async () => {
    renderThread(ROOT);
    expect(screen.getByTestId('thread-loading')).toBeTruthy();

    await resolveNote(ROOT, entry(ROOT, 'root', PARENT));
    expect(screen.queryByTestId('thread-loading')).toBeNull();
    expect(screen.getByTestId('thread-focus').textContent).toBe('root');
    // Parents are fetched one at a time, each after the one below it.
    expect(sdk.noteRequests).toEqual([ROOT, PARENT]);
    expect(screen.getByTestId('replies-loading')).toBeTruthy();
    expect(screen.queryByText('No replies yet.')).toBeNull();

    await resolveNote(PARENT, entry(PARENT, 'parent', GRAND));
    await resolveNote(GRAND, entry(GRAND, 'grand'));
    await settle();
    expect(renderedIds()).toEqual([GRAND, PARENT, ROOT]);

    await resolveThread(ROOT, [entry(ROOT, 'root'), entry(REPLY_1, 'first reply', ROOT)]);
    expect(renderedIds()).toEqual([GRAND, PARENT, ROOT, REPLY_1]);
    expect(screen.queryByText('No replies yet.')).toBeNull();
  });

  it('shows the not-found message when the note cannot be fetched', async () => {
    renderThread(ROOT);
    await resolveNote(ROOT, null);
    await act(async () => vi.advanceTimersByTimeAsync(2000));
    expect(screen.getByTestId('thread-error').textContent).toBe('That note could not be found on your feed relays.');
    expect(screen.queryByTestId('thread-loading')).toBeNull();
  });

  it('shows the not-found message when the fetch itself fails', async () => {
    renderThread(ROOT);
    await settle();
    await act(async () => { sdk.note(ROOT).reject(new Error('relay down')); await vi.advanceTimersByTimeAsync(2000); });
    expect(screen.getByTestId('thread-error')).toBeTruthy();
  });

  it('keeps the root and offers retry until an empty page is confirmed', async () => {
    renderThread(ROOT);
    await resolveNote(ROOT, entry(ROOT, 'root'));
    await act(async () => { sdk.thread(ROOT).reject(new Error('timeout')); });
    expect(screen.getByTestId('thread-focus')).toBeTruthy();
    expect(screen.queryByText('No replies yet.')).toBeNull();
    expect(screen.getByText(/Replies may be missing/)).toBeTruthy();
    sdk.retry(ROOT);
    fireEvent.click(screen.getByTestId('replies-retry'));
    await resolveThread(ROOT, []);
    expect(screen.getByText('No replies yet.')).toBeTruthy();
    expect(screen.queryByTestId('thread-error')).toBeNull();
  });

  it('keeps replies under their immediate parent across sort changes and collapses', async () => {
    renderThread(ROOT);
    await resolveNote(ROOT, entry(ROOT, 'root'));
    await resolveThread(ROOT, [
      { ...entry(OTHER, 'child'), tags: [['e', ROOT, '', 'root'], ['e', REPLY_1, '', 'reply']] },
      { ...entry(REPLY_2, 'newest', ROOT), createdAt: 3 }, entry(REPLY_1, 'first', ROOT),
      { ...entry(PARENT, 'mention'), tags: [['e', ROOT, '', 'mention']] },
    ]);
    expect(renderedIds()).toEqual([ROOT, REPLY_2, REPLY_1]);
    fireEvent.click(screen.getByTestId('thread-branch'));
    expect(renderedIds()).toEqual([ROOT, REPLY_2, REPLY_1, OTHER]);
    fireEvent.click(screen.getByTestId('thread-oldest'));
    expect(renderedIds()).toEqual([ROOT, REPLY_1, OTHER, REPLY_2]);
    expect(screen.getByTestId('thread-branch')).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(screen.getByTestId('thread-branch'));
    expect(renderedIds()).toEqual([ROOT, REPLY_1, REPLY_2]);
  });

  it('stops walking parents when the chain loops back on itself', async () => {
    renderThread(ROOT);
    await resolveNote(ROOT, entry(ROOT, 'root', PARENT));
    await resolveNote(PARENT, entry(PARENT, 'parent', ROOT));
    await settle();
    expect(renderedIds()).toEqual([PARENT, ROOT]);
    expect(sdk.noteRequests).toEqual([ROOT, PARENT]);
  });

  /**
   * The one that matters for the thread's state handling: moving to another
   * note must read as a fresh thread at once (skeleton, no leftover replies
   * or parents), and whatever the previous note's chains still deliver must
   * not land in the new thread.
   */
  it('switching notes starts from a blank thread and ignores the old note\'s late answers', async () => {
    const view = renderThread(ROOT);
    await resolveNote(ROOT, entry(ROOT, 'root', PARENT));
    await resolveNote(PARENT, entry(PARENT, 'parent'));
    await settle();
    expect(renderedIds()).toEqual([PARENT, ROOT]);
    // ROOT's replies are still in flight when the user moves on.

    view.rerender(<LocaleProvider initialLocale="en"><NoteThread noteId={OTHER} /></LocaleProvider>);
    expect(screen.getByTestId('thread-loading')).toBeTruthy();
    expect(renderedIds()).toEqual([]);

    await resolveNote(OTHER, entry(OTHER, 'other'));
    await resolveThread(OTHER, [entry(REPLY_2, 'reply to other', OTHER)]);
    expect(renderedIds()).toEqual([OTHER, REPLY_2]);

    // The old note's replies arrive now. They belong to a thread no longer shown.
    await resolveThread(ROOT, [entry(REPLY_1, 'reply to root', ROOT)]);
    expect(renderedIds()).toEqual([OTHER, REPLY_2]);
    expect(screen.queryByTestId('thread-loading')).toBeNull();
  });

  it('shows the newest reply published from the inline composer first', async () => {
    renderThread(ROOT);
    await resolveNote(ROOT, entry(ROOT, 'root'));
    await resolveThread(ROOT, [entry(REPLY_1, 'first', ROOT)]);
    expect(renderedIds()).toEqual([ROOT, REPLY_1]);

    await act(async () => { screen.getByTestId('composer-publish').click(); });
    expect(renderedIds()).toEqual([ROOT, PUBLISHED, REPLY_1]);
  });
});
