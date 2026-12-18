import { useEffect, useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useBridge, useMyContactList, useMyFollows } from '@/services/nostr-bridge';
import { usePreferences } from '@/hooks/preferences/usePreferences';
import { ensureSocialProfiles } from '@/services/social/profiles';
import { featuredStarterPack, fetchStarterPacks, type StarterPack } from '@/services/social/starter-packs';
import { followStarterPack } from '@/services/social/follow-starter-pack';
import { starterPackFaces, starterPackRow } from '@/utils/social/starter-pack-rows';

/** The featured pack is ready before discovery and survives a relay outage. */
export function useStarterPacks() {
  const t = useTranslations();
  const relays = usePreferences().socialRelays;
  const follows = useMyFollows();
  const contactEvent = useMyContactList();
  const bridge = useBridge();
  const [featured] = useState(featuredStarterPack);
  const [packs, setPacks] = useState<StarterPack[]>([]);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void ensureSocialProfiles(starterPackFaces([featured]));
    fetchStarterPacks({ relays })
      .then((result) => {
        if (cancelled) return;
        const others = result.filter(pack => pack.id !== featured.id);
        setPacks(others);
        // Names and faces for the members we're about to show, in one query.
        void ensureSocialProfiles(starterPackFaces(others));
      })
      .catch(() => { if (!cancelled) setPacks([]); });
    return () => { cancelled = true; };
  }, [relays, featured]);

  const rows = useMemo(
    () => [featured, ...packs].map((pack) => starterPackRow(pack, follows)),
    [featured, packs, follows],
  );

  const follow = async (pack: StarterPack) => {
    if (!bridge) return;
    setBusy(pack.id);
    try {
      await followStarterPack({ bridge, contactEvent, pack, relays, t });
    } finally {
      setBusy(null);
    }
  };

  return { rows, busy, follow: (pack: StarterPack) => void follow(pack) };
}
