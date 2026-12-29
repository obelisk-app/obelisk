'use client';

import { useCallback, useEffect, useRef, useSyncExternalStore } from 'react';
import type { Event as NostrEvent } from 'nostr-tools';
import { getCachedNotePreview, loadNotePreview, watchNotePreview, validNoteTarget, openedSnapshot, isPublicOriginal, rememberReference, rememberVisibleNote, type NoteScope } from '@/services/social/note-preview';
import { embeddedRepostEvent, repostTarget, isRepost, resolveRepost } from '@/services/social/repost';
import { useBrowserOnline } from '@/hooks/common/useBrowserOnline';
import { useModerationStore } from '@/store/moderation';
import { useNoteScope } from './useNoteScope';

function useReference(scope: NoteScope, online: boolean, id?: string | null, wrapper?: NostrEvent | null, opening = false) {
  const wasOnline = useRef(online);
  const embedded = wrapper && embeddedRepostEvent(wrapper);
  const local = embedded || (opening && id ? openedSnapshot(id, scope) : null);
  const key = wrapper ? repostTarget(wrapper)?.id : id;
  const target = !local && key && validNoteTarget(key) ? key : null;
  const subscribe = useCallback((notify: () => void) => target
    ? watchNotePreview(target, scope, notify) : () => {}, [scope, target]);
  const snapshot = useCallback(() => target ? getCachedNotePreview(target, scope) : null, [scope, target]);
  const value = useSyncExternalStore(subscribe, snapshot, () => undefined);
  const candidate = local ?? (wrapper ? resolveRepost(wrapper, value) : value);
  const hidden = useModerationStore(s => !!candidate && (s.isBlocked(candidate.pubkey) || s.isMuted(candidate.pubkey)));
  useEffect(() => {
    const reconnect = !wasOnline.current && online;
    wasOnline.current = online;
    if (target && !value) void loadNotePreview(target, scope, reconnect);
  }, [target, scope, online, value]);
  return {
    note: hidden ? null : candidate,
    loading: !!target && online && value === undefined,
    retry: online && target && value === null ? () => { void loadNotePreview(target, scope, true); } : undefined,
  };
}

/** A quote can name a repost, including one whose content is another wrapper.
 * Stop after three levels and never send JSON to the text renderer. */
export function useNotePreview(id?: string | null, wrapper?: NostrEvent, opening = false) {
  const scope = useNoteScope();
  const online = useBrowserOnline();
  const first = useReference(scope, online, id, wrapper, opening);
  const second = useReference(scope, online, null, first.note && isRepost(first.note) ? first.note : null);
  const third = useReference(scope, online, null, second.note && isRepost(second.note) ? second.note : null);
  const result = first.note && isRepost(first.note) ? second.note && isRepost(second.note) ? third : second : first;
  const note = result.note && isPublicOriginal(result.note) ? result.note : null;
  useEffect(() => {
    if (note?.sig) rememberReference(note, scope);
  }, [note, scope]);
  // A long feed may have evicted this event since the last paint.
  const open = (navigate: (id: string) => void) => {
    if (!note) return;
    rememberVisibleNote(note, scope, true);
    navigate(note.id);
  };
  return { ...result, note, open };
}
