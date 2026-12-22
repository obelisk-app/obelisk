import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { useBridge } from '@/services/nostr-bridge';
import { getSocialProfile, subscribeSocialProfile } from '@/services/social/profiles';
import { useMyPubkey, useSessionGeneration } from '@/hooks/session/useSession';
import { safeNpub } from '@/utils/identity/short-npub';
import { useDmInbox } from '@/hooks/chat/dm/lists/useDmInbox';
import { useScreenScrollMemo } from '@/hooks/shell/mobile/carousel/useScreenScrollMemo';

/**
 * The phone DM list: conversations newest first, split into people you
 * follow and everyone else, with the tab's scroll position remembered. Each
 * row reads its own unread count from the persisted read-state cursor.
 */
export function useDmsListScreen(myFollows: ReadonlyArray<string>) {
  const { dms, activeTab: tab, tabs, setTab, visible, peers, peerKey, ready, hasConversations } = useDmInbox(myFollows);
  const bridge = useBridge();
  const owner = `${useMyPubkey()}:${useSessionGeneration()}`;
  const [search, setSearch] = useState<{ owner: typeof owner; text: string }>();
  const searching = !!search && search.owner === owner;
  const query = searching ? search.text : '';
  const deferred = useDeferredValue(search);
  const term = deferred?.owner === owner ? deferred.text.trim().toLowerCase() : '';
  const [version, update] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);
  useScreenScrollMemo(`dms-list:${searching ? 'search' : tab}`, listRef);
  useEffect(() => {
    if (!searching || !bridge) return;
    const refresh = () => update(n => n + 1);
    const unsubscribe = bridge.subscribeUserMetadataMap(refresh);
    const stops = peerKey ? peerKey.split(',').map(pk => subscribeSocialProfile(pk, refresh)) : [];
    return () => { unsubscribe(); stops.forEach(stop => stop()); };
  }, [bridge, searching, peerKey]);
  // Only already-opened messages and cached names. No people search or decrypt request.
  const matches = useMemo(() => {
    if (!searching || !term) return peers;
    const metadata = bridge?.userMetadata.get();
    return peers.flatMap(row => {
      const { pubkey: peer } = row;
      const names = [metadata?.[peer], getSocialProfile(peer)].flatMap(m => [m?.displayName, m?.name, m?.nip05]);
      if (names.some(name => name?.toLowerCase().includes(term)) || safeNpub(peer).startsWith(term)) return [row];
      const hit = dms[peer]?.reduce<typeof row.last>((latest, message) =>
        !message.file && (!latest || latest.createdAt < message.createdAt) && message.content.toLowerCase().includes(term) ? message : latest, undefined);
      return hit ? [{ pubkey: peer, last: hit, sortKey: hit.createdAt }] : [];
    });
    // Refresh when either profile store changes without fetching another copy.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bridge, dms, peers, searching, term, version]);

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
