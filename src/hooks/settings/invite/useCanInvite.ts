'use client';

import { useCurrentRelayUrl } from '@/services/nostr-bridge';
import { useMyPubkey } from '@/hooks/session/useSession';
import { useSyncExternalStore } from 'react';
import { peekInviteStatus, subscribeInviteStatus } from '@/services/relay/relay-invite-api';

/** Navigation is public to signed-in accounts. The relay checks minting rights on demand. */
export function useCanInvite(): boolean {
  const relay = useCurrentRelayUrl();
  const pubkey = useMyPubkey();
  return !!pubkey && !!relay;
}

/** Keep the phone's plain share action until minting rights are known. */
export function useCanMintOn(relay: string): boolean {
  const pubkey = useMyPubkey();
  return useSyncExternalStore(subscribeInviteStatus,
    () => !!pubkey && !!peekInviteStatus(relay, pubkey)?.can_mint, () => false);
}
