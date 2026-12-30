import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { finalizeEvent, type Event as NostrEvent, type Filter } from 'nostr-tools';
import { fakeBridge } from '@tests/support/fake-bridge';
import { bridgeWrapper } from '@tests/support/render-with-bridge';

const sdk = vi.hoisted(() => ({
  notes: new Map<string, NostrEvent>(),
  requests: [] as string[],
  thread: [] as NostrEvent[],
}));
vi.mock('@/services/social/pool', () => ({
  querySocial: async ([{ ids }]: Filter[]) => {
    if (!ids) return sdk.thread;
    sdk.requests.push(...ids);
    return ids.map(id => sdk.notes.get(id)).filter(Boolean);
  },
}));

import { useNoteThread } from '@/hooks/social/note/useNoteThread';
import { __resetNotePreviewCache, loadNotePreview, noteScope } from '@/services/social/note-preview';
import { getPreferences } from '@/services/preferences/preferences';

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

describe('useNoteThread', () => {
  it('loads the note, its parent chain oldest first, and its replies', async () => {
    const root = put('root'), mid = put('mid', root), leaf = put('leaf', mid);
    const reply = sdk.notes.get(put('r1', leaf))!;
    sdk.thread = [sdk.notes.get(leaf)!, reply];
    const { result } = renderHook(() => useNoteThread(leaf));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.root?.id).toBe(leaf);
    await waitFor(() => expect(result.current.ancestors.map((n) => n.id)).toEqual([root, mid]));
    expect(result.current.conversation.replies).toEqual([reply]);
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
    const mine = sdk.notes.get(put('mine', id))!;
    const bridge = fakeBridge({ myPubkey: mine.pubkey });
    const { result } = renderHook(() => useNoteThread(id), { wrapper: bridgeWrapper(bridge) });
    await waitFor(() => expect(result.current.root?.id).toBe(id));
    act(() => result.current.conversation.addReply(mine));
    expect(result.current.conversation.replies).toEqual([mine]);
    act(() => bridge.stores.myMutes.set([mine.pubkey]));
    expect(result.current.root).toBeNull();
    expect(result.current.conversation.replies).toEqual([]);
  });
});
