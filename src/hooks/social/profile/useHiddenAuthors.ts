'use client';

import { useMemo } from 'react';
import { useMyMutes } from '@/services/nostr-bridge';
import { useModerationStore } from '@/store/moderation';

/** Combine the already loaded NIP-51 tags with this account's device choices.
 * A local block stays local. Consumers only use this projection for visibility. */
export function useHiddenAuthors(): readonly string[] {
  const published = useMyMutes();
  const muted = useModerationStore(s => s.mutedPubkeys);
  const blocked = useModerationStore(s => s.blockedPubkeys);
  return useMemo(() => [...new Set([...published, ...muted, ...blocked])], [published, muted, blocked]);
}
