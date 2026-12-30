'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import type { Event as NostrEvent } from 'nostr-tools';
import { useBrowserOnline } from '@/hooks/common/useBrowserOnline';
import { useHiddenAuthors } from '@/hooks/social/profile/useHiddenAuthors';
import { isPublicOriginal, loadNotePreview, validNoteTarget, watchNotePreview } from '@/services/social/note-preview';
import { threadTarget } from '@/utils/social/thread-replies';
import { useNotePreview } from './useNotePreview';
import { useNoteScope } from './useNoteScope';
import { useThreadReplies } from './useThreadReplies';

const MAX_ANCESTORS = 8;

/** Keep the root visible independently of both optional context queries. */
export function useNoteThread(noteId: string, initialNote?: NostrEvent) {
  const scope = useNoteScope();
  const online = useBrowserOnline();
  const initial = initialNote?.id === noteId ? initialNote : null;
  const { note, loading, retry } = useNotePreview(initial ? undefined : noteId, undefined, true);
  const hiddenAuthors = useHiddenAuthors();
  const hidden = useMemo(() => new Set(hiddenAuthors), [hiddenAuthors]);
  const candidate = initial ?? note;
  const root = candidate && !hidden.has(candidate.pubkey) && isPublicOriginal(candidate) ? candidate : null;
  const key = `${scope.key}:${root?.id ?? noteId}`;
  const [thread, setThread] = useState<{ key: string; ancestors: NostrEvent[] }>({ key, ancestors: [] });
  const ancestors = thread.key === key ? thread.ancestors.filter(parent => !hidden.has(parent.pubkey)) : [];
  const conversation = useThreadReplies(root, scope, online, hidden);
  const composer = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!root) return;
    let cancelled = false;
    let release: (() => void) | undefined;
    const walk = async () => {
      const chain: NostrEvent[] = [];
      const seen = new Set([root.id]);
      let cursor = threadTarget(root);
      while (cursor && validNoteTarget(cursor) && chain.length < MAX_ANCESTORS && !seen.has(cursor)) {
        seen.add(cursor);
        release = watchNotePreview(cursor, scope, () => {});
        const parent = await loadNotePreview(cursor, scope);
        release(); release = undefined;
        if (cancelled || !parent || !isPublicOriginal(parent) || hidden.has(parent.pubkey)) break;
        if (parent.id !== cursor && seen.has(parent.id)) break;
        seen.add(parent.id);
        chain.unshift(parent);
        setThread({ key, ancestors: chain.slice() });
        cursor = threadTarget(parent);
      }
    };
    void walk().catch(() => { /* A missing ancestor leaves the rest readable. */ });
    return () => { cancelled = true; release?.(); };
  }, [root, scope, key, online, hidden]);

  const focusReply = () => composer.current?.querySelector('textarea')?.focus();
  return { key, root, ancestors, loading, retry, composer, focusReply, conversation };
}
