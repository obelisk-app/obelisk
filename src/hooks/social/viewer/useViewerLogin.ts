'use client';

import { useCallback, useLayoutEffect, useState } from 'react';
import { useMyPubkey, useSessionSelector } from '@/hooks/session/useSession';
import { notifySavedAccountChanged } from '@/services/marketing/saved-account';
import { ensureModerationStoreForAccount } from '@/store/moderation';
import { ensureSavedPostsForAccount, watchSavedPosts } from '@/store/social/saved-posts';

/** Remember only the request for a dialog, never an action to replay after login. */
export function useViewerLogin() {
  const status = useSessionSelector(({ isLoggedIn, ready, isRehydrating }) =>
    isLoggedIn ? 'signed-in' : ready && !isRehydrating ? 'guest' : 'restoring',
  );
  const pubkey = useMyPubkey();
  const [requested, setRequested] = useState(false);
  const requestLogin = useCallback(() => setRequested(true), []);
  const dismiss = useCallback(() => setRequested(false), []);

  // Public pages have no app shell to switch account lists. The site
  // navbar also needs to re-read a session saved in this same tab.
  useLayoutEffect(() => {
    if (status === 'restoring') return;
    const owner = status === 'signed-in' ? pubkey : null;
    ensureModerationStoreForAccount(owner);
    ensureSavedPostsForAccount(owner);
    notifySavedAccountChanged();
    if (owner) return watchSavedPosts(owner);
  }, [status, pubkey]);

  // An early click must not flash the picker over a returning account, or
  // leave it queued for the next logout if restoration succeeds.
  if (requested && status === 'signed-in') setRequested(false);

  return {
    requestLogin: status === 'signed-in' ? null : requestLogin,
    open: requested && status === 'guest',
    dismiss,
  };
}
