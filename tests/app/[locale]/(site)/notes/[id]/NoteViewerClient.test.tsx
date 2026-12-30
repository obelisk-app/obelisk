import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import type { Event as NostrEvent } from 'nostr-tools';
import { nip19 } from 'nostr-tools';
import { LocaleProvider } from '@tests/support/intl';

const mocks = vi.hoisted(() => ({
  initSocial: vi.fn(),
  querySocial: vi.fn(),
}));

vi.mock('@/services/social/pool', () => ({ initSocial: mocks.initSocial, querySocial: mocks.querySocial }));
vi.mock('@/components/social/note/NoteCard', () => ({
  default: ({ note }: { note: NostrEvent }) => <div data-testid="note-card">{note.id}:{note.content}</div>,
}));
vi.mock('@/components/social/article/ArticleReader', () => ({
  default: ({ note, onOpenProfile }: { note: NostrEvent; onOpenProfile: (pubkey: string) => void }) => (
    <button type="button" data-testid="article" onClick={() => onOpenProfile(note.pubkey)}>{note.id}</button>
  ),
}));

import NoteViewerClient from '@/app/[locale]/(site)/notes/[id]/NoteViewerClient';

const PK = 'a'.repeat(64);
const note = (over: Partial<NostrEvent> = {}): NostrEvent => ({
  id: '1'.repeat(64), pubkey: PK, kind: 1, created_at: 100, content: 'hi', tags: [], sig: 's', ...over,
});

const show = (props: Parameters<typeof NoteViewerClient>[0], locale: 'en' | 'es' = 'en') =>
  render(<LocaleProvider initialLocale={locale}><NoteViewerClient {...props} /></LocaleProvider>);

const assign = vi.fn();
const realLocation = window.location;

beforeEach(() => {
  vi.clearAllMocks();
  Object.defineProperty(window, 'location', { configurable: true, value: { ...realLocation, assign } });
});

afterEach(() => {
  Object.defineProperty(window, 'location', { configurable: true, value: realLocation });
});

describe('NoteViewerClient', () => {
  it('renders the note the server found, without asking the relays again', () => {
    show({ target: { kind: 'event', id: '1'.repeat(64), relays: [] }, initialNote: note() });
    expect(screen.getByTestId('note-viewer')).toBeInTheDocument();
    expect(screen.getByTestId('note-card')).toHaveTextContent('hi');
    expect(mocks.querySocial).not.toHaveBeenCalled();
    expect(mocks.initSocial).not.toHaveBeenCalled();
  });

  it('says the note is missing when there was nothing to look for', () => {
    show({ target: null, initialNote: null });
    expect(screen.getByTestId('note-viewer-missing')).toBeInTheDocument();
    expect(screen.getByRole('link')).toHaveAttribute('href', '/app?s=feed');
  });

  it('fetches an event the server missed from the link\'s relays and the feed relays, showing skeletons meanwhile', async () => {
    let resolve!: (v: unknown) => void;
    mocks.querySocial.mockReturnValue(new Promise((r) => { resolve = r; }));
    show({ target: { kind: 'event', id: '2'.repeat(64), relays: ['wss://hint.example', 'wss://localhost'] }, initialNote: null });
    expect(screen.getByTestId('note-viewer-loading')).toBeInTheDocument();
    const relays = mocks.querySocial.mock.calls[0][1].relays as string[];
    expect(relays[0]).toBe('wss://hint.example');
    expect(relays).not.toContain('wss://localhost');
    expect(mocks.initSocial).toHaveBeenCalledWith(relays.slice(1));
    expect(new Set(relays).size).toBe(relays.length);
    expect(mocks.querySocial).toHaveBeenCalledWith([{ ids: ['2'.repeat(64)], limit: 1 }], { relays });
    await act(async () => resolve([note({ id: '2'.repeat(64), content: 'late' })]));
    expect(screen.getByTestId('note-card')).toHaveTextContent('late');
  });

  it('says missing when the relays do not have it either, or the fetch fails', async () => {
    mocks.querySocial.mockResolvedValue([]);
    show({ target: { kind: 'event', id: '3'.repeat(64), relays: [] }, initialNote: null });
    await waitFor(() => expect(screen.getByTestId('note-viewer-missing')).toBeInTheDocument());

    mocks.querySocial.mockRejectedValue(new Error('down'));
    show({ target: { kind: 'event', id: '4'.repeat(64), relays: [] }, initialNote: null });
    await waitFor(() => expect(screen.getAllByTestId('note-viewer-missing')).toHaveLength(2));
  });

  it('a profile is not a note', async () => {
    show({ target: { kind: 'profile', pubkey: PK, relays: [] }, initialNote: null });
    await waitFor(() => expect(screen.getByTestId('note-viewer-missing')).toBeInTheDocument());
  });

  it('shows the newest version of an addressable event, as an article', async () => {
    mocks.querySocial.mockResolvedValue([
      note({ id: 'unrelated', kind: 30023, created_at: 100, tags: [['d', 'other']] }),
      note({ id: 'stranger', kind: 30023, created_at: 99, tags: [['d', 'post']], pubkey: 'c'.repeat(64) }),
      note({ id: 'old', kind: 30023, created_at: 1, tags: [['d', 'post']] }),
      note({ id: 'other', kind: 30023, created_at: 9, tags: [['d', 'post']] }),
      note({ id: 'new', kind: 30023, created_at: 9, tags: [['d', 'post']] }),
    ]);
    show({ target: { kind: 'address', identifier: 'post', pubkey: PK, eventKind: 30023, relays: [] }, initialNote: null });
    await waitFor(() => expect(screen.getByTestId('article')).toHaveTextContent('new'));
    const [filters, opts] = mocks.querySocial.mock.calls[0];
    expect(filters).toEqual([{ kinds: [30023], authors: [PK], '#d': ['post'], limit: 1 }]);
    expect(opts.relays.length).toBeGreaterThan(0);
  });

  it('opens an article author\'s public profile with a full page load, in the page language', () => {
    show({ target: null, initialNote: note({ kind: 30023 }) }, 'es');
    screen.getByTestId('article').click();
    expect(assign).toHaveBeenCalledWith(`/es/p/${nip19.npubEncode(PK)}`);
  });

  it('falls back to the raw key when it does not encode', () => {
    show({ target: null, initialNote: note({ kind: 30023, pubkey: 'not-hex' }) });
    screen.getByTestId('article').click();
    expect(assign).toHaveBeenCalledWith('/p/not-hex');
  });
});
