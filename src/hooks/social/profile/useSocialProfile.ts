'use client';

import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { useBrowserOnline } from '@/hooks/common/useBrowserOnline';
import {
  ensureSocialProfiles,
  getSocialProfile,
  subscribeSocialProfile,
  type SocialProfile,
} from '@/services/social/profiles';

// A results list mounts its rows together. Let partial identities share one
// batch, skipping rows replaced before React finishes the commit.
const requests = new Set<{ key: string }>();
function queueProfile(key: string) {
  const row = { key };
  if (!requests.size) queueMicrotask(() => {
    const keys = new Set([...requests].map(r => r.key));
    requests.clear();
    if (keys.size) void ensureSocialProfiles([...keys]);
  });
  requests.add(row);
  return () => { requests.delete(row); };
}

/**
 * One author's profile, resolving in the background.
 *
 * Returns `null` until something is known, so callers keep their existing
 * npub fallback rather than flashing a placeholder name.
 *
 * Read straight from the shared profile store on every render, so a row
 * handed another author shows the new author (or nothing) from its first
 * render, never the previous one. It used to copy the profile into state and
 * reset it in an effect, which painted the old name under the new pubkey once.
 */
export function useSocialProfile(pubkey: string | null | undefined): SocialProfile | null {
  const online = useBrowserOnline();
  const subscribe = useCallback(
    (onChange: () => void) => (pubkey ? subscribeSocialProfile(pubkey, onChange) : () => {}),
    [pubkey],
  );
  const profile = useSyncExternalStore(
    subscribe,
    () => (pubkey ? getSocialProfile(pubkey) : null),
    () => null,
  );

  useEffect(() => {
    if (pubkey && online) return queueProfile(pubkey);
  }, [pubkey, online]);

  return profile;
}
