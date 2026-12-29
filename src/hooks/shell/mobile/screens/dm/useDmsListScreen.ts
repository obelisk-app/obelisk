import { useDeferredValue, useMemo, useRef, useState } from 'react';
import { useMyPubkey, useSessionGeneration } from '@/hooks/session/useSession';
import { safeNpub } from '@/utils/identity/short-npub';
import { useDmPeerMatches } from '@/hooks/chat/dm/lists/useDmPeerMatches';
import { useDmInbox } from '@/hooks/chat/dm/lists/useDmInbox';
import { useScreenScrollMemo } from '@/hooks/shell/mobile/carousel/useScreenScrollMemo';

/**
 * The phone DM list: conversations newest first, split into people you
 * follow and everyone else, with the tab's scroll position remembered. Each
 * row reads its own unread count from the persisted read-state cursor.
 */
export function useDmsListScreen(myFollows: ReadonlyArray<string>) {
  const { dms, activeTab: tab, tabs, setTab, visible, peers, peerKey, ready, hasConversations } = useDmInbox(myFollows);
  const owner = `${useMyPubkey()}:${useSessionGeneration()}`;
  const [search, setSearch] = useState<{ owner: typeof owner; text: string }>();
  const searching = !!search && search.owner === owner;
  const query = searching ? search.text : '';
  const deferred = useDeferredValue(search);
  const term = deferred?.owner === owner ? deferred.text.trim().toLowerCase() : '';
  const names = useDmPeerMatches(peerKey, searching ? term.replace(/^@/, '') : '');
  const listRef = useRef<HTMLDivElement>(null);
  useScreenScrollMemo(`dms-list:${searching ? 'search' : tab}`, listRef);
  // Only already-opened messages and cached names. No people search or decrypt request.
  const matches = useMemo(() => {
    if (!searching || !term) return peers;
    return peers.flatMap(row => {
      const { pubkey: peer } = row;
      if (names.has(peer) || safeNpub(peer).startsWith(term)) return [row];
      const hit = dms[peer]?.reduce<typeof row.last>((latest, message) =>
        !message.file && (!latest || latest.createdAt < message.createdAt) && message.content.toLowerCase().includes(term) ? message : latest, undefined);
      return hit ? [{ pubkey: peer, last: hit, sortKey: hit.createdAt }] : [];
    });
  }, [dms, peers, searching, term, names]);

  const closeSearch = () => setSearch(undefined);
  return {
    tab, tabs, ready, hasConversations,
    setTab,
    searching, query,
    setQuery: (text: string) => setSearch({ owner, text }),
    closeSearch,
    onSearchKey: (e: React.KeyboardEvent<HTMLInputElement>) => { if (e.key === 'Escape') closeSearch(); },
    shown: searching ? matches : visible,
    listRef,
  };
}
