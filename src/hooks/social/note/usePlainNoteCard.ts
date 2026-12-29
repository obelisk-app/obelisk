import { useEffect, useMemo, useState } from 'react';
import { useNoteScope } from './useNoteScope';
import { isPublicOriginal, rememberVisibleNote } from '@/services/social/note-preview';
import type { Event as NostrEvent } from 'nostr-tools';
import { useMyFollowSet } from '@/services/nostr-bridge';
import { useAuthor } from '@/hooks/social/profile/useAuthor';
import { replyParentOf } from '@/services/social/feed';
import { parseImeta } from '@/services/social/imeta';
import { renderModeFor } from '@/services/social/kinds';
import { sensitiveInfo } from '@/services/social/sensitive';
import { displayNameFor } from '@/utils/identity/display-name';
import { bodyClickHandler } from '@/utils/social/note-card';

/**
 * A plain note card's view model: the author, how the note renders, its
 * content warning, the reply it answers and the reader's relation to it.
 */
export function usePlainNoteCard({
  note,
  quoted,
  nested,
  onOpenNote,
}: {
  note: NostrEvent;
  quoted: boolean;
  nested: boolean;
  onOpenNote?: (id: string) => void;
}) {
  const meta = useAuthor(note.pubkey);
  const followSet = useMyFollowSet();
  const [revealed, setRevealed] = useState(false);
  const scope = useNoteScope();
  useEffect(() => { rememberVisibleNote(note, scope); }, [note, scope]);
  const openNote = onOpenNote && (note.content.trim() || isPublicOriginal(note)) ? (id: string) => {
    if (id === note.id) rememberVisibleNote(note, scope, true);
    onOpenNote(id);
  } : undefined;

  const warning = useMemo(() => sensitiveInfo(note), [note]);
  const imeta = useMemo(() => parseImeta(note), [note]);
  const replyParent = useMemo(() => replyParentOf(note), [note]);

  return {
    meta,
    displayName: displayNameFor(note.pubkey, meta),
    mode: renderModeFor(note.kind),
    warning,
    hidden: warning.sensitive && !revealed,
    reveal: () => setRevealed(true),
    imetaCount: imeta.size,
    replyParent,
    scope,
    isMine: scope.account === note.pubkey,
    isFollowed: followSet.has(note.pubkey),
    /**
     * The card opens its thread.
     *
     * A note in a feed is a fragment: the post it answers, the replies under
     * it, who reacted. All of that existed behind a ⋯ item and nothing else,
     * so the obvious gesture (tap the thing you want to read more of) did
     * nothing at all.
     *
     * `nested` is excluded because the repost wrapper around it owns the
     * click for the whole row; two handlers would fire on one tap.
     */
    openNote,
    openThread: openNote && !quoted && !nested
      ? bodyClickHandler(() => openNote(note.id))
      : undefined,
  };
}
