'use client';

import { useCallback, useState } from 'react';
import { useHistoryDismiss } from '@/hooks/common/useHistoryDismiss';
import { useReaderStack } from '@/hooks/social/note/useReaderStack';

/**
 * The reader pane beside the desktop surface: a thread stack or one
 * long-form article, optionally full-screen, closable with the OS back
 * gesture one level at a time.
 *
 * Call it above the shell's `!isLoggedIn` early return (it holds hooks).
 */
export function useReaderPane() {
  const { noteId: threadNoteId, article: paneArticle, depth, back, openThread, openArticle, pushThread } = useReaderStack();
  /** Threads and articles can take the whole surface, like the feed can. */
  const [paneFull, setPaneFull] = useState(false);
  const paneOpen = depth > 0;
  const closePane = useCallback(() => {
    back();
    if (depth <= 1) setPaneFull(false);
  }, [depth, back]);
  // Back / swipe-back closes the reader rather than leaving the app.
  //
  // Above the `!isLoggedIn` early return, and it has to stay there: this is
  // a hook, and the logged-out branch returns before it. Calling it below
  // meant logging in rendered one more hook than the previous render, which
  // React refuses (#310), the chat surface hit its error boundary the
  // moment the gate flipped.
  const dismissPane = useHistoryDismiss(depth, closePane);

  return {
    threadNoteId,
    paneArticle,
    paneFull,
    setPaneFull,
    paneOpen,
    openThread,
    pushThread,
    openArticle,
    dismissPane,
  };
}

/** The profile explorer pane: whose profile, full-screen or not, back closes it. */
export function useExploredProfile() {
  const [exploredProfilePubkey, setExploredProfilePubkey] = useState<string | null>(null);
  const [profileFull, setProfileFull] = useState(false);
  const closeProfile = useCallback(() => {
    setExploredProfilePubkey(null);
    setProfileFull(false);
  }, []);
  // Back closes the profile too, for the same reason it closes the reader.
  const dismissProfile = useHistoryDismiss(!!exploredProfilePubkey, closeProfile);
  return {
    exploredProfilePubkey,
    setExploredProfilePubkey,
    profileFull,
    setProfileFull,
    closeProfile,
    dismissProfile,
  };
}
