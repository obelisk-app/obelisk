'use client';

import { useContext, useState } from 'react';
import { KIND_CONTACT_LIST } from '@/constants/nostr/nip-kinds';
import { ViewerLoginContext } from '@/contexts/social/viewer-login';
import { useBridge, useMyContactList, useMyContactListReady } from '@/services/nostr-bridge';
import { useMyPubkey } from '@/hooks/session/useSession';
import { toggledFollowTags } from '@/services/social/profile-feed';

/**
 * Follow / unfollow `pubkey` by republishing the reader's kind 3 with the
 * `p` tag toggled. Both the full profile and its sidebar can offer sign-in
 * immediately. Only publish once the reader's actual contact list is ready.
 */
export function useProfileFollow(pubkey: string, relays: readonly string[]) {
  const bridge = useBridge();
  const requestLogin = useContext(ViewerLoginContext);
  const myPubkey = useMyPubkey();
  const contactEvent = useMyContactList();
  const contactsReady = useMyContactListReady();
  const [followBusy, setFollowBusy] = useState(false);
  const [followError, setFollowError] = useState(false);

  const isMe = myPubkey === pubkey;
  const following = !requestLogin && !!contactEvent?.tags.some((tag) => tag[0] === 'p' && tag[1] === pubkey);

  const toggleFollow = async () => {
    if (requestLogin) return requestLogin();
    if (!bridge || !myPubkey || isMe || !contactsReady || followBusy) return;
    setFollowBusy(true);
    setFollowError(false);
    try {
      await bridge.publishEvent({
        kind: KIND_CONTACT_LIST,
        content: contactEvent?.content ?? '',
        tags: toggledFollowTags(contactEvent?.tags ?? [], pubkey, !following),
        created_at: Math.max(Math.floor(Date.now() / 1000), (contactEvent?.created_at ?? 0) + 1),
      }, { extraRelays: relays, mode: 'replace' });
    } catch {
      setFollowError(true);
    } finally {
      setFollowBusy(false);
    }
  };

  return {
    isMe, following, toggleFollow,
    followBusy: !requestLogin && followBusy,
    followError: !requestLogin && followError,
    visible: !!myPubkey || !!requestLogin,
    ready: !!requestLogin || contactsReady,
  };
}
