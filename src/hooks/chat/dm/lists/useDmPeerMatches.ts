import { useEffect, useMemo, useState } from 'react';
import type { UserHit } from '@/constants/identity/user-search';
import { useBridge } from '@/services/nostr-bridge';
import { getSocialProfile, subscribeSocialProfile } from '@/services/social/profiles';
import { matchesPerson } from '@/utils/identity/user-search';

/** Search only the current inbox's unblocked peers. A profile lookup started
 * by the inbox may finish after typing, even after the public search settles. */
export function useDmPeerMatches(peerKey: string, term: string) {
  const bridge = useBridge();
  const [revision, update] = useState(0);
  const active = !!term && !!peerKey;
  useEffect(() => {
    if (!active) return;
    const refresh = () => update(n => n + 1);
    const unsubscribe = bridge?.subscribeUserMetadataMap(refresh);
    const stops = peerKey.split(',').map(pk => subscribeSocialProfile(pk, refresh));
    return () => { unsubscribe?.(); stops.forEach(stop => stop()); };
  }, [bridge, active, peerKey]);

  return useMemo(() => {
    const hits = new Map<string, UserHit>();
    if (!active) return hits;
    const metadata = bridge?.userMetadata.get();
    for (const pubkey of peerKey.split(',')) {
      const local = metadata?.[pubkey];
      const social = getSocialProfile(pubkey);
      const p = (social?.createdAt ?? 0) > (local?.createdAt ?? 0) ? social : local ?? social;
      if (!p || !matchesPerson(term, [p.name, p.displayName, p.nip05])) continue;
      hits.set(pubkey, { pubkey, displayName: p.displayName || p.name, picture: p.picture, nip05: p.nip05 });
    }
    return hits;
    // Both metadata stores can change without the set of peers changing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, bridge, peerKey, term, revision]);
}
