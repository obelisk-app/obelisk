'use client';

import { useCommunityConnectionsSync } from '@/hooks/chat/community-connections/useCommunityConnectionsSync';
import { useRelayInviteRedeemer } from '@/hooks/relay/invite/useRelayInviteRedeemer';

/** Sync account preferences and redeem saved invitations inside the bridge provider. */
export default function RelayInviteRoot() {
  useCommunityConnectionsSync();
  useRelayInviteRedeemer();
  return null;
}
