'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  useAdminsByGroup,
  useGroupCreators,
  useMembersByGroup,
  type JsGroup,
} from '@/services/nostr-bridge';
import { wotEngine } from '@/services/wot';
import { useWotEnabled } from '@/hooks/wot/useWot';
import { useRelayOperatorData } from '@/hooks/relay/operator/useRelayOperatorData';
import { groupDistances } from '@/utils/chat/channel/group-distance';

/**
 * The desktop sidebar's view of the operator data: the shared
 * `useRelayOperatorData`, plus the desktop WoT operator exemption.
 */
export function useSidebarOperatorData(relay: string) {
  const operator = useRelayOperatorData(relay);
  const { operatorPubkey } = operator;
  // Push the relay operator into the WoT engine so useGroups exempts the
  // operator from filtering on their own relay. Updated whenever the active
  // relay or its NIP-11 advertisement changes.
  useEffect(() => {
    wotEngine.setOperatorPubkeys(operatorPubkey ? [operatorPubkey] : []);
  }, [operatorPubkey]);
  return operator;
}

/** Per-channel WoT distance for the channel-name colours, recomputed as verdicts resolve. */
export function useGroupWotDistances(groups: ReadonlyArray<JsGroup>) {
  const adminsByGroup = useAdminsByGroup();
  const membersByGroup = useMembersByGroup();
  const creatorsByGroup = useGroupCreators();
  const wotEnabled = useWotEnabled();
  // Re-render the rail when verdicts resolve so channel-name colors update.
  const [, forceWotRerender] = useState(0);
  useEffect(() => {
    if (!wotEnabled) return;
    return wotEngine.on('verdicts-changed', () => forceWotRerender((n) => n + 1));
  }, [wotEnabled]);
  return useMemo(() => {
    if (!wotEnabled) return {};
    return groupDistances(groups, creatorsByGroup, adminsByGroup, membersByGroup, (pk) => wotEngine.getDistance(pk));
  }, [wotEnabled, groups, creatorsByGroup, adminsByGroup, membersByGroup]);
}
