'use client';

import { useCallback, useState, useSyncExternalStore } from 'react';
import type { Event as NostrEvent } from 'nostr-tools';
import { useTranslations } from 'next-intl';
import {
  getCounts,
  subscribeCounts,
  likeNote,
  recordRepost,
  type NoteCounts,
} from '@/services/social/engagement';
import { publishReaction, publishRepost } from '@/services/social/publish';
import type { NoteScope } from '@/services/social/note-preview';
import { noteShareUrl } from '@/services/social/note-links';
import { useToastStore } from '@/store/feedback/toast';

/**
 * The action row owns feedback. A pending like leaves every other action alone.
 */
export interface NoteEngagement {
  counts: NoteCounts;
  reposting: boolean;
  reacted: boolean;
  reposted: boolean;
  share: () => Promise<void>;
  react: () => Promise<void>;
  repost: () => Promise<void>;
}

export function useNoteEngagement(note: NostrEvent, context: NoteScope): NoteEngagement {
  const t = useTranslations();
  const { key: scope, relays, account: myPubkey } = context;
  const read = useCallback(() => getCounts(note.id, scope), [note.id, scope]);
  const counts = useSyncExternalStore(
    useCallback(notify => subscribeCounts(note.id, scope, notify), [note.id, scope]), read, read,
  );
  const [sendingRepost, setSendingRepost] = useState<string | null>(null);
  const [repostedKey, setRepostedKey] = useState<string | null>(null);
  const key = `${scope}:${note.id}`;
  const reacted = !!myPubkey && !!(counts.like || counts.includesLike);
  const reposted = !!myPubkey && repostedKey === key;
  const reposting = !!myPubkey && sendingRepost === key;

  // Native share sheet where available, clipboard otherwise: both end with
  // an Obelisk URL, never a third-party viewer.
  const share = async () => {
    const url = noteShareUrl(note, relays);
    try {
      if (navigator.share) await navigator.share({ url });
      else await navigator.clipboard?.writeText(url);
      useToastStore.getState().pushToast({ title: t('social.linkCopied'), body: '' });
    } catch {
      // Share sheet dismissed: not an error worth surfacing.
    }
  };

  const react = async () => {
    if (!myPubkey || reacted) return;
    try {
      await likeNote(note.id, scope, () => publishReaction(note, { scope: context }));
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return;
      useToastStore.getState().pushToast({ title: t('social.actionFailed'), body: '' });
    }
  };

  const repost = async () => {
    if (!myPubkey || reposting || reposted) return;
    setSendingRepost(key);
    try {
      await publishRepost(note);
      setRepostedKey(key);
      recordRepost(note.id, scope);
    } catch {
      useToastStore.getState().pushToast({ title: t('social.actionFailed'), body: '' });
    } finally {
      setSendingRepost(current => current === key ? null : current);
    }
  };

  return {
    counts: reacted && !counts.includesLike ? { ...counts, reactionCount: counts.reactionCount + 1 } : counts,
    reposting, reacted, reposted, share, react, repost,
  };
}
