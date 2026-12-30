'use client';

import { useCallback, useState } from 'react';
import type { Event as NostrEvent } from 'nostr-tools';
import { useNoteScope } from './useNoteScope';

type Entry = string | NostrEvent;

/** A card starts a new stack. Following a reply from an article keeps the
 * exact article revision at the bottom, even if the relay goes away. The host
 * owns browser history so it can also account for search or Saved. */
export function useReaderStack(profile = '') {
  const key = `${useNoteScope().key}:${profile}`;
  const [state, setState] = useState({ key, stack: [] as Entry[] });
  if (key !== state.key) setState({ key, stack: [] });
  const current = state.stack.at(-1);
  const openThread = useCallback((id: string) => setState({ key, stack: [id] }), [key]);
  const openArticle = useCallback((article: NostrEvent) => setState({ key, stack: [article] }), [key]);
  const pushThread = useCallback((id: string) => setState(s => {
    const top = s.stack.at(-1);
    if (s.key !== key || (typeof top === 'string' ? top : top?.id) === id) return s;
    return { key, stack: [...s.stack, id] };
  }), [key]);
  const back = useCallback(() => setState(s => ({ ...s, stack: s.stack.slice(0, -1) })), []);
  return {
    article: typeof current === 'object' ? current : null,
    noteId: typeof current === 'string' ? current : null,
    depth: state.stack.length, openThread, openArticle, pushThread, back,
  };
}
