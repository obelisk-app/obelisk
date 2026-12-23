'use client';

import type { MouseEvent } from 'react';
import { useProfileFollow } from '@/hooks/chat/profile/useProfileFollow';
import { usePreferences } from '@/hooks/preferences/usePreferences';
import type { MessageKey } from '@/i18n/keys';

/** Compact follow control for a person in a clickable list. */
export function useFollowButton(pubkey: string) {
  const relays = usePreferences().socialRelays;
  const follow = useProfileFollow(pubkey, relays);
  const labelKey: MessageKey = follow.followError ? 'social.viewer.retry' : follow.following ? 'social.viewer.following' : 'social.viewer.follow';

  return {
    hidden: !follow.visible || follow.isMe,
    following: follow.following,
    busy: follow.followBusy,
    disabled: follow.followBusy || !follow.ready,
    labelKey,
    onClick: (event: MouseEvent) => {
      // The row is a link to the profile; the button is not.
      event.preventDefault();
      event.stopPropagation();
      void follow.toggleFollow();
    },
  };
}
