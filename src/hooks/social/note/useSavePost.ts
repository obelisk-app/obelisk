'use client';

import { useContext } from 'react';
import { useTranslations } from 'next-intl';
import { ViewerLoginContext } from '@/contexts/social/viewer-login';
import type { Event as NostrEvent } from 'nostr-tools';
import { getEventHash, verifyEvent } from 'nostr-tools/pure';
import { isPublicOriginal, rememberReference, rememberVisibleNote } from '@/services/social/note-preview';
import { sensitiveInfo } from '@/services/social/sensitive';
import { updateSavedPost, useSavedPostsStore } from '@/store/social/saved-posts';
import { useToastStore } from '@/store/feedback/toast';
import { useModerationStore } from '@/store/moderation';
import { useBridge } from '@/services/nostr-bridge';
import { useNoteScope } from './useNoteScope';

/** A click saves the public original shown on screen, including the exact
 * revision of an article. No signing, relay lookup or social action. */
export function useSavePost(note: NostrEvent) {
  const t = useTranslations();
  const scope = useNoteScope();
  const bridge = useBridge();
  const requestLogin = useContext(ViewerLoginContext);
  const owner = scope.account;
  const ready = useSavedPostsStore(s => !!owner && s.owner === owner);
  const saved = useSavedPostsStore(s => !requestLogin && !!owner && s.owner === owner && s.entries.some(row => row.id === note.id));
  const visible = (ready || !!requestLogin) && /^[0-9a-f]{64}$/.test(note.id) && isPublicOriginal(note) && !note.tags.some(tag => tag[0] === 'expiration');
  const toggle = () => {
    if (!visible) return;
    if (requestLogin) return requestLogin();
    if (!owner) return;
    const moderation = useModerationStore.getState();
    if (moderation.isBlocked(note.pubkey) || moderation.isMuted(note.pubkey) || bridge?.myMutes.get().includes(note.pubkey)) return;
    const error = (full = false) => useToastStore.getState().pushToast({ title: t(full ? 'social.savedFull' : 'social.saveFailed'), body: '' });
    try {
      if (!saved) {
        const { id, pubkey, kind, content, tags, created_at, sig } = note;
        if (sig ? !verifyEvent({ id, pubkey, kind, content, tags, created_at, sig }) : getEventHash(note) !== id) return error();
      }
      const text = note.tags.find(tag => tag[0] === 'title')?.[1]?.trim() || note.content;
      const excerpt = sensitiveInfo(note).sensitive ? '' : text.slice(0, 320).replace(/[\s\p{Cc}\u202a-\u202e\u2066-\u2069]+/gu, ' ').trim();
      const result = updateSavedPost(owner, note.id, saved ? undefined : { id: note.id, author: note.pubkey, time: note.created_at, excerpt });
      if (result !== 'ok') return error(result === 'full');
      if (!saved && note.sig) rememberReference(note, scope);
      if (!saved && !note.sig) rememberVisibleNote(note, scope, true);
    } catch { error(); }
  };
  return { visible, saved, toggle, label: t(saved ? 'social.unsavePost' : 'social.savePost') };
}
