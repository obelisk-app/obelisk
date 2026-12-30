import { useDeferredValue, useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { useBridge, useDirectMessages, useDmLock } from '@/services/nostr-bridge';
import { useModerationStore } from '@/store/moderation';
import { ensureSocialProfiles } from '@/services/social/profiles';
import { dmPeers, splitByFollows, type DmListTab } from '@/utils/shell/desktop/dm-list';
import { DM_LIST_TABS } from '@/constants/shell/desktop';
import { useKnownDmConversations } from './useKnownDmConversations';
import { useMyLoginMethod, useMyPubkey, useSessionGeneration } from '@/hooks/session/useSession';
import { useDmOptInEnabled } from '../unlock/useDmOptInEnabled';
import { useUnreadDMs } from '@/hooks/read-state/useUnreadCounts';
import { safeNpub } from '@/utils/identity/short-npub';
import { useDmPeerMatches } from './useDmPeerMatches';

/** One ordering, moderation boundary and discovery state for both inboxes. */
export function useDmInbox(follows: ReadonlyArray<string>, active = true) {
  const bridge = useBridge();
  const enabled = useDmOptInEnabled();
  const method = useMyLoginMethod();
  const dms = useDirectMessages();
  const known = useKnownDmConversations();
  const blocked = useModerationStore(s => s.blockedPubkeys);
  const owner = `${useMyPubkey()}:${useSessionGeneration()}`;
  const { peers: unread } = useUnreadDMs();
  const [choice, choose] = useState<{ owner: string; tab: DmListTab; text?: string }>({ owner, tab: DM_LIST_TABS[0] });
  if (choice.owner !== owner) choose({ owner, tab: DM_LIST_TABS[0] });
  const activeTab = choice.owner === owner ? choice.tab : DM_LIST_TABS[0];
  const setTab = (tab: DmListTab) => choose({ owner, tab });
  const { status, pendingDecryptions, failedDecryptions, unopened, encryptedMessages, historyReady } = useDmLock();
  useEffect(() => {
    if (!active || !bridge || !enabled || method !== 'nsec' || historyReady || (status !== 'locked' && status !== 'unlocked')) return;
    let controller: AbortController | undefined;
    const sync = () => {
      controller?.abort();
      if (document.hidden || bridge.dmLock.get().status !== status || bridge.dmLock.get().historyReady) return;
      controller = new AbortController();
      void bridge.restoreSavedDirectMessages(controller.signal).catch(() => {});
    };
    sync();
    document.addEventListener('visibilitychange', sync);
    return () => { controller?.abort(); document.removeEventListener('visibilitychange', sync); };
  }, [active, bridge, enabled, method, historyReady, status, owner]);
  const peers = useMemo(() => {
    const excluded = new Set(blocked);
    return dmPeers(dms, known).filter(p => !excluded.has(p.pubkey));
  }, [dms, known, blocked]);
  const split = useMemo(() => splitByFollows(peers, new Set(follows), unread), [peers, follows, unread]);

  // Start the batch before each row's passive profile lookup can issue its own request.
  const peerKey = peers.map(p => p.pubkey).join(',');
  useLayoutEffect(() => {
    if (!peerKey) return;
    const keys = peerKey.split(',');
    const resolve = () => { void ensureSocialProfiles(keys); };
    resolve();
    const retry = window.setTimeout(resolve, 8500);
    window.addEventListener('online', resolve);
    return () => { window.clearTimeout(retry); window.removeEventListener('online', resolve); };
  }, [peerKey, owner]);

  // Shared by both layouts. Only the cached names and opened text of eligible
  // peers are searchable. Never send the term to people search or a signer.
  const searching = choice.owner === owner && choice.text !== undefined;
  const query = searching ? choice.text ?? '' : '';
  const deferred = useDeferredValue(choice);
  const term = searching && deferred.owner === owner ? deferred.text?.trim().toLowerCase() ?? '' : '';
  const names = useDmPeerMatches(peerKey, term.replace(/^@/, ''));
  const matches = useMemo(() => {
    if (!term) return peers;
    return peers.flatMap(row => {
      const { pubkey: peer } = row;
      if (names.has(peer) || safeNpub(peer).startsWith(term)) return [row];
      const hit = dms[peer]?.reduce<typeof row.last>((latest, message) =>
        !message.file && (!latest || latest.createdAt < message.createdAt) && message.content.toLowerCase().includes(term) ? message : latest, undefined);
      return hit ? [{ pubkey: peer, last: hit, sortKey: hit.createdAt }] : [];
    });
  }, [dms, peers, term, names]);
  const closeSearch = () => setTab(activeTab);
  return {
    owner, activeTab, setTab, searching, query, closeSearch,
    setQuery: (text: string) => choose({ owner, tab: activeTab, text }),
    onSearchKey: (e: React.KeyboardEvent<HTMLInputElement>) => { if (e.key === 'Escape') closeSearch(); },
    ready: (status === 'unlocked' || (status === 'locked' && !!historyReady))
      && !encryptedMessages?.length && !pendingDecryptions && !failedDecryptions && !unopened.length,
    tabs: DM_LIST_TABS.map(id => ({ id, count: split[id].length, active: activeTab === id })),
    hasConversations: peers.length > 0,
    visible: searching ? matches : split[activeTab],
  };
}
