'use client';

import { useCallback, useMemo, useSyncExternalStore } from 'react';
import { useBridge } from '@/services/nostr-bridge';
import { getSocialProfile, subscribeSocialProfile } from '@/services/social/profiles';
import { displayNameFor } from '@/utils/identity/display-name';
import { shortNpubLabel } from '@/utils/identity/short-npub';

/** Observe already known names without starting profile queries for a private
 * reading list or a restricted room. Only names in this view can repaint it. */
export function useCachedNames(key: string, includeSocial: boolean) {
  const bridge = useBridge();
  const keys = useMemo(() => key ? [...new Set(key.split(','))] : [], [key]);
  const subscribe = useCallback((refresh: () => void) => {
    if (!keys.length) return () => {};
    const stop = bridge?.subscribeUserMetadataMap(refresh);
    const social = includeSocial ? keys.map(pk => subscribeSocialProfile(pk, refresh)) : [];
    return () => { stop?.(); social.forEach(unsubscribe => unsubscribe()); };
  }, [bridge, keys, includeSocial]);
  const snapshot = useCallback(() => {
    const profiles = bridge?.userMetadata.get();
    return JSON.stringify(keys.map(pk => {
      const local = profiles?.[pk];
      const social = includeSocial ? getSocialProfile(pk) : null;
      const latest = (social?.createdAt ?? 0) > (local?.createdAt ?? 0) ? social : local ?? social;
      return [pk, displayNameFor(pk, latest)];
    }));
  }, [bridge, keys, includeSocial]);
  const values = useSyncExternalStore(subscribe, snapshot, snapshot);
  const names = useMemo(() => new Map<string, string>(JSON.parse(values)), [values]);
  return useCallback((pk: string) => names.get(pk) ?? shortNpubLabel(pk), [names]);
}
