'use client';

import { useProfileRefresh } from './useProfileRefresh';
import { useEffect, useMemo } from 'react';
import { nostrActions, useUserMetadata, type JsUserMetadata } from '@/services/nostr-bridge';
import { stripEmpty } from '@/utils/identity/profile-labels';
import { useSocialProfile } from '@/hooks/social/profile/useSocialProfile';

/**
 * Use the newest kind 0 as a whole. A removed website must stay removed.
 * Only undated cache entries fall back to the server's fields individually.
 */
export function useProfileMeta(pubkey: string, initialMeta: Partial<JsUserMetadata> | null) {
  useProfileRefresh(pubkey);
  const live = useUserMetadata(pubkey);
  const social = useSocialProfile(pubkey);
  const meta = useMemo(() => {
    const current = (social?.createdAt ?? 0) > (live?.createdAt ?? 0) ? social : live;
    if ((initialMeta?.createdAt ?? 0) > (current?.createdAt ?? 0)) return initialMeta;
    if (current?.createdAt) return current;
    return initialMeta || social ? { ...initialMeta, ...stripEmpty(social), ...stripEmpty(live) } : live;
  }, [initialMeta, live, social]);

  useEffect(() => {
    if (navigator.onLine === false) return;
    void nostrActions.ensureUserMetadata(pubkey).catch(() => {});
  }, [pubkey]);

  return meta;
}
