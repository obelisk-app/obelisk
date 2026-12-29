import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { finalizeEvent, type Event as NostrEvent } from 'nostr-tools';
import type { NoteEntry } from '@nostr-wot/data';

const sdk = vi.hoisted(() => ({
  notes: new Map<string, NostrEvent>(),
  requests: [] as string[],
  thread: [] as unknown[],
}));
vi.mock('@nostr-wot/data', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@nostr-wot/data')>()),
  fetchThread: async () => sdk.thread,
}));
vi.mock('@/services/social/pool', () => ({
  querySocial: async ([{ ids }]: { ids: string[] }[]) => {
    sdk.requests.push(...ids);
    return ids.map(id => sdk.notes.get(id)).filter(Boolean);
  },
}));

import { useNoteThread } from '@/hooks/social/note/useNoteThread';
import { __resetNotePreviewCache, loadNotePreview, noteScope } from '@/services/social/note-preview';
import { getPreferences } from '@/services/preferences/preferences';
import { toEvent } from '@/utils/social/note-event';

const entry = (id: string, tags: string[][] = []): NoteEntry => ({
  id, pubkey: 'p'.repeat(64), content: id, createdAt: 1, tags,
} as unknown as NoteEntry);

beforeEach(() => {
  __resetNotePreviewCache();
  sdk.notes.clear();
  sdk.requests.length = 0;
  sdk.thread = [];
});
const put = (content: string, parent?: string) => {
  const note = finalizeEvent({ content, kind: 1, created_at: 1, tags: parent ? [['e', parent, '', 'reply']] : [] }, new Uint8Array(32).fill(4));
  sdk.notes.set(note.id, note);
  return note.id;
};

describe('toEvent', () => {
  it('turns an SDK entry into a kind 1 event', () => {
    expect(toEvent(entry('x'))).toMatchObject({ id: 'x', kind: 1, created_at: 1, sig: '' });
  });
});

describe('useNoteThread', () => {
  it('loads the note, its parent chain oldest first, and its replies', async () => {
    const root = put('root'), mid = put('mid', root), leaf = put('leaf', mid);
    sdk.thread = [entry(leaf), entry('r1')];
    const { result } = renderHook(() => useNoteThread(leaf));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.root?.id).toBe(leaf);
    await waitFor(() => expect(result.current.ancestors.map((n) => n.id)).toEqual([root, mid]));
    expect(result.current.replies.map((n) => n.id)).toEqual(['r1']);
  });

  it('reports a note it cannot find', async () => {
    const { result } = renderHook(() => useNoteThread('missing'));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.root).toBeNull();
  });

  it('opens the resolved event immediately even if no relay still serves it', async () => {
    const id = put('the original');
    await loadNotePreview(id, noteScope(null, getPreferences().socialRelays, 0));
    sdk.notes.clear();
    const { result } = renderHook(() => useNoteThread(id));
    expect(result.current.root?.content).toBe('the original');
    expect(sdk.requests).toEqual([id]);
    await act(async () => {});
  });

  it('shows a reply the reader just published', async () => {
    const id = put('n');
    const { result } = renderHook(() => useNoteThread(id));
    await waitFor(() => expect(result.current.loading).toBe(false));
    act(() => result.current.addReply({ ...sdk.notes.get(id)!, id: 'mine' }));
    expect(result.current.replies.map((n) => n.id)).toContain('mine');
  });
});
