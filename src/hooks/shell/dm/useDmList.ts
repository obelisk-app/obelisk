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
  const { ready, activeTab, setTab, tabs, hasConversations, visible } = useDmInbox(useMyFollows());
  const [composing, setComposing] = useState(false);

  return {
    ready, activeTab, setTab, tabs, hasConversations, visible,
    composing,
    toggleComposing: () => setComposing((v) => !v),
    startComposing: () => setComposing(true),
    closeComposer: () => setComposing(false),
    /** A person picked in the search: close it and open their thread. */
    pickFromComposer: (pubkey: string) => {
      setComposing(false);
      onPick(pubkey);
    },
    /** The cache is not cleared from here; say where opened DMs live. */
    explainCache: () => alert(t('dm.clearCacheAlert')),
  };
}
