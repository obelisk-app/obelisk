import { useLayoutEffect, useMemo, useState } from 'react';
import { useDirectMessages, useDmLock } from '@/services/nostr-bridge';
import { useModerationStore } from '@/store/moderation';
import { ensureSocialProfiles } from '@/services/social/profiles';
import { dmPeers, splitByFollows, type DmListTab } from '@/utils/shell/desktop/dm-list';
import { DM_LIST_TABS } from '@/constants/shell/desktop';
import { useKnownDmConversations } from './useKnownDmConversations';
import { useMyPubkey } from '@/hooks/session/useSession';

/** One ordering, moderation boundary and discovery state for both inboxes. */
export function useDmInbox(follows: ReadonlyArray<string>) {
  const dms = useDirectMessages();
  const known = useKnownDmConversations();
  const blocked = useModerationStore(s => s.blockedPubkeys);
  const owner = useMyPubkey();
  const [choice, choose] = useState<{ owner: typeof owner; tab: DmListTab }>();
  const activeTab = choice && choice.owner === owner ? choice.tab : DM_LIST_TABS[0];
  const setTab = (tab: DmListTab) => choose({ owner, tab });
  const { status, pendingDecryptions, failedDecryptions, unopened } = useDmLock();
  const peers = useMemo(() => {
    const excluded = new Set(blocked);
    return dmPeers(dms, known).filter(p => !excluded.has(p.pubkey));
  }, [dms, known, blocked]);
  const split = useMemo(() => splitByFollows(peers, new Set(follows)), [peers, follows]);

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

  return {
    dms, peers, peerKey, activeTab, setTab,
    ready: status === 'unlocked' && !pendingDecryptions && !failedDecryptions && !unopened.length,
    tabs: DM_LIST_TABS.map(id => ({ id, count: split[id].length, active: activeTab === id })),
    hasConversations: peers.length > 0,
    visible: split[activeTab],
  };
}
