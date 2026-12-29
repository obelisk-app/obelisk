'use client';

import { useMemo } from 'react';
import { displayNameFor } from '@/utils/identity/display-name';
import { useGroupMemberInfo } from '@/services/nostr-bridge';
import { useProfileMeta } from './useProfileMeta';
import { useChatStore } from '@/store/chat';

/**
 * Who the popover shows: the active channel's member entry merged with the
 * live kind 0. For arbitrary pubkeys (e.g. the search-bar dropdown) the
 * member list has no entry, so kind 0 alone still fills avatar, name,
 * nip05, about, website, lud16 and banner. Undefined while neither knows
 * anything.
 */
export function usePopoverMember(pubkey: string) {
  const activeGroupId = useChatStore((s) => s.activeChannelId);
  const memberFromList = useGroupMemberInfo(activeGroupId).find((m) => m.pubkey === pubkey);
  // Use the same revision as the full profile, including a selected public
  // search result that the active community has never seen.
  const meta = useProfileMeta(pubkey, null);
  return useMemo(() => {
    if (!memberFromList && !meta) return undefined;
    return {
      pubkey,
      displayName: meta?.displayName ?? meta?.name ?? (meta?.createdAt ? undefined : memberFromList?.displayName) ?? displayNameFor(pubkey),
      picture: meta?.createdAt ? meta.picture ?? undefined : meta?.picture ?? memberFromList?.picture,
      banner: meta?.banner ?? undefined,
      nip05: meta?.createdAt ? meta.nip05 ?? undefined : meta?.nip05 ?? memberFromList?.nip05,
      about: meta?.about ?? undefined,
      website: meta?.website ?? undefined,
      lud16: meta?.lud16 ?? undefined,
      role: memberFromList?.role,
    };
  }, [memberFromList, meta, pubkey]);
}

export type PopoverMember = NonNullable<ReturnType<typeof usePopoverMember>>;

