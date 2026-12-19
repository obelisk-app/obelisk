'use client';

import { useMemo, useState } from 'react';
import type { Event as NostrEvent } from 'nostr-tools';
import { filterProfileFeed, type ProfileFeedTab } from '@/services/social/profile-feed';
import { useFeed } from '@/hooks/social/feed/useFeed';
import { feedMediaItems } from '@/services/social/feed-media';

/**
 * The profile's notes, the selected tab, and the media tiles for the media
 * tab. No `key=` remount: the feed hook keys its own cache, so switching
 * profiles or relay sets reuses whatever is already cached instead of
 * blanking the list.
 */
export function useProfileFeed(pubkey: string, relays: readonly string[], initialNotes?: NostrEvent[]) {
  const [tab, setTab] = useState<ProfileFeedTab>('posts');
  const source = useMemo(() => ({ kind: 'profile' as const, pubkey }), [pubkey]);
  const state = useFeed(source, relays, tab === 'articles' ? 'articles' : 'all', 'recent', false, initialNotes);

  const visibleNotes = useMemo(
    () => filterProfileFeed(state.notes, tab),
    [state.notes, tab],
  );

  const media = useMemo(() => tab === 'media' ? feedMediaItems(visibleNotes) : [], [tab, visibleNotes]);

  return { tab, setTab, state, visibleNotes, media };
}
