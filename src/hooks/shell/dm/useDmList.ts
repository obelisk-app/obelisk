'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { useMyFollows } from '@/services/nostr-bridge';
import { useDmInbox } from '@/hooks/chat/dm/lists/useDmInbox';

/**
 * The desktop DM list's view model: every conversation split into Follows
 * and Others, the tab shown, and the inline "new message" search.
 */
export function useDmList(onPick: (peer: string) => void) {
  const t = useTranslations();
  const inbox = useDmInbox(useMyFollows());
  const [composerOwner, setComposerOwner] = useState<string | null>(null);
  const composing = composerOwner === inbox.owner;
  if (composerOwner !== null && !composing) setComposerOwner(null);

  return {
    ...inbox,
    toggleSearch: () => {
      setComposerOwner(null);
      if (inbox.searching) inbox.closeSearch();
      else inbox.setQuery('');
    },
    composing,
    toggleComposing: () => { inbox.closeSearch(); setComposerOwner(composing ? null : inbox.owner); },
    startComposing: () => setComposerOwner(inbox.owner),
    closeComposer: () => setComposerOwner(null),
    /** A person picked in the search: close it and open their thread. */
    pickFromComposer: (pubkey: string) => {
      setComposerOwner(null);
      onPick(pubkey);
    },
    /** The cache is not cleared from here; say where opened DMs live. */
    explainCache: () => alert(t('dm.clearCacheAlert')),
  };
}
