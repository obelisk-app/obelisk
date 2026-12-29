'use client';

import { useEffect, useMemo } from 'react';
import { useDirectMessages } from '@/services/nostr-bridge';
import { useKnownDmConversations } from '@/hooks/chat/dm/lists/useKnownDmConversations';
import { useDmPeerMatches } from '@/hooks/chat/dm/lists/useDmPeerMatches';
import { useModerationStore } from '@/store/moderation';
import { useNostrUserSearch } from '@/hooks/identity/useNostrUserSearch';
import { recordNip05Resolution } from '@/services/identity/nip05-verify';
import { dmPeers } from '@/utils/shell/desktop/dm-list';
import { mergeUserHits } from '@/utils/identity/user-hits';

/** The public lookup receives only the typed text. Search the account's
 * known peers separately: a social profile may be missing from both the
 * community and the indexes, even though it already appears in Recents. */
export function useDmRecipients(query: string) {
  const dms = useDirectMessages();
  const known = useKnownDmConversations();
  const blocked = useModerationStore(s => s.blockedPubkeys);
  const peers = useMemo(() => {
    const excluded = new Set(blocked);
    return dmPeers(dms, known).map(row => row.pubkey).filter(pk => !excluded.has(pk));
  }, [dms, known, blocked]);
  const { directHit, nip05Hit, nostrResults, loading } = useNostrUserSearch(query);
  useEffect(() => {
    if (nip05Hit?.nip05) recordNip05Resolution(nip05Hit.pubkey, nip05Hit.nip05);
  }, [nip05Hit]);

  const term = query.trim().replace(/^@/, '');
  const local = useDmPeerMatches(peers.join(','), term.length >= 2 && term.length <= 128 ? term : '');
  const results = useMemo(() => mergeUserHits(directHit, nip05Hit, [...nostrResults, ...local.values()]),
    [directHit, nip05Hit, nostrResults, local]);
  return { recent: peers.slice(0, 20), results, loading, decoded: directHit ?? nip05Hit };
}
