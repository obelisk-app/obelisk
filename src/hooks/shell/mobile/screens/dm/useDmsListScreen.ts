import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { useBridge, useDirectMessages } from '@/services/nostr-bridge';
import { ensureSocialProfiles, getSocialProfile, subscribeSocialProfile } from '@/services/social/profiles';
import { useMyPubkey, useSessionGeneration } from '@/hooks/session/useSession';
import { safeNpub } from '@/utils/identity/short-npub';
import { useModerationStore } from '@/store/moderation';
import { useKnownDmConversations } from '@/hooks/chat/dm/lists/useKnownDmConversations';
import { dmPeers } from '@/utils/shell/desktop/dm-list';
import { useScreenScrollMemo } from '@/hooks/shell/mobile/carousel/useScreenScrollMemo';
import { splitByFollows } from '@/utils/shell/mobile/dm-list';

/**
 * The phone DM list: conversations newest first, split into people you
 * follow and everyone else, with the tab's scroll position remembered. Each
 * row reads its own unread count from the persisted read-state cursor.
 */
export function useDmsListScreen(myFollows: ReadonlyArray<string>) {
  const dms = useDirectMessages();
  const bridge = useBridge();
  const owner = `${useMyPubkey()}:${useSessionGeneration()}`;
  const blocked = useModerationStore(s => s.blockedPubkeys);
  const [search, setSearch] = useState<{ owner: typeof owner; text: string }>();
  const searching = !!search && search.owner === owner;
  const query = searching ? search.text : '';
  const deferred = useDeferredValue(search);
  const term = deferred?.owner === owner ? deferred.text.trim().toLowerCase() : '';
  const [version, update] = useState(0);
  const [tab, setTab] = useState<'follows' | 'others'>('follows');
  const known = useKnownDmConversations();
  const peers = useMemo(() => dmPeers(dms, known).filter(p => !blocked.includes(p.pubkey)).map((p) => ({ peer: p.pubkey, latest: p.last, latestAt: p.sortKey })), [dms, known, blocked]);

  // One batched kind-0 REQ for the whole list rather than one per row.
  const peerKey = peers.map((p) => p.peer).join(',');
  useEffect(() => {
    if (peers.length > 0) void ensureSocialProfiles(peers.map((p) => p.peer));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [peerKey]);

  const followsSet = useMemo(() => new Set(myFollows), [myFollows]);
  const split = splitByFollows(peers, followsSet);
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
      const { peer } = row;
      const names = [metadata?.[peer], getSocialProfile(peer)].flatMap(m => [m?.displayName, m?.name, m?.nip05]);
      if (names.some(name => name?.toLowerCase().includes(term)) || safeNpub(peer).startsWith(term)) return [row];
      const hit = dms[peer]?.reduce<typeof row.latest>((latest, message) =>
        (!latest || latest.createdAt < message.createdAt) && message.content.toLowerCase().includes(term) ? message : latest, undefined);
      return hit ? [{ peer, latest: hit, latestAt: hit.createdAt }] : [];
    });
    // Refresh when either profile store changes without fetching another copy.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bridge, dms, peers, searching, term, version]);

  const closeSearch = () => setSearch(undefined);
  return {
    tab,
    setTab,
    searching, query,
    setQuery: (text: string) => setSearch({ owner, text }),
    closeSearch,
    onSearchKey: (e: React.KeyboardEvent<HTMLInputElement>) => { if (e.key === 'Escape') closeSearch(); },
    shown: searching ? matches : tab === 'follows' ? split.follows : split.others,
    followsCount: split.follows.length,
    othersCount: split.others.length,
    listRef,
  };
}
