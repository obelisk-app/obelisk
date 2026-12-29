'use client';

import { useCallback, useEffect, useState } from 'react';
import type { Event as NostrEvent } from 'nostr-tools';
import { fetchThread } from '@nostr-wot/data';
import { useBrowserOnline } from '@/hooks/common/useBrowserOnline';
import { useModerationStore } from '@/store/moderation';
import { parentIdOf } from '@/services/social/feed';
import { isPublicOriginal, loadNotePreview, watchNotePreview } from '@/services/social/note-preview';
import { toEvent } from '@/utils/social/note-event';
import { useNotePreview } from './useNotePreview';
import { useNoteScope } from './useNoteScope';

const MAX_ANCESTORS = 8;
type Context = { key: string; ancestors: NostrEvent[]; replies: NostrEvent[] };
const fresh = (key: string): Context => ({ key, ancestors: [], replies: [] });

/** Keep the root visible independently of both optional context queries. */
export function useNoteThread(noteId: string) {
  const scope = useNoteScope();
  const online = useBrowserOnline();
  const { note: root, loading, retry } = useNotePreview(noteId, undefined, true);
  const key = `${scope.key}:${noteId}`;
  const [thread, setThread] = useState(() => fresh(key));
  const { ancestors, replies } = thread.key === key ? thread : fresh(key);
  const muted = useModerationStore(s => s.mutedPubkeys);
  const blocked = useModerationStore(s => s.blockedPubkeys);
  const visible = useCallback((note: NostrEvent) => !muted.includes(note.pubkey) && !blocked.includes(note.pubkey)
    && !note.tags.some(tag => tag[0] === 'h'), [muted, blocked]);
  const update = useCallback((apply: (current: Context) => Context) => {
    setThread(previous => apply(previous.key === key ? previous : fresh(key)));
  }, [key]);

  useEffect(() => {
    if (!root) return;
    let cancelled = false;
    let release: (() => void) | undefined;
    const walk = async () => {
      const chain: NostrEvent[] = [];
      const seen = new Set([root.id]);
      let cursor = parentIdOf(root);
      while (cursor && chain.length < MAX_ANCESTORS && !seen.has(cursor)) {
        seen.add(cursor);
        release = watchNotePreview(cursor, scope, () => {});
        const parent = await loadNotePreview(cursor, scope);
        release(); release = undefined;
        if (cancelled || !parent || !isPublicOriginal(parent) || !visible(parent)) break;
        chain.unshift(parent);
        const next = chain.slice();
        update(current => ({ ...current, ancestors: next }));
        cursor = parentIdOf(parent);
      }
    };
    void walk().catch(() => { /* A missing ancestor leaves the rest readable. */ });
    return () => { cancelled = true; release?.(); };
  }, [root, scope, update, online, visible]);

  useEffect(() => {
    if (!online || !root || !scope.relays.length) return;
    let cancelled = false;
    void fetchThread(root.id, { relays: [...scope.relays] }).then(entries => {
      if (cancelled) return;
      const remote = entries.map(toEvent).filter(reply => reply.id !== root.id);
      update(current => ({ ...current, replies: [...new Map([...remote, ...current.replies].map(n => [n.id, n])).values()] }));
    }).catch(() => { /* A timeout on replies says nothing about the root. */ });
    return () => { cancelled = true; };
  }, [root, online, scope, update]);

  const addReply = (event: NostrEvent) => update(current => ({ ...current, replies: [...current.replies, event] }));
  return { root, ancestors: ancestors.filter(visible), replies: replies.filter(visible), loading, retry, addReply };
}
