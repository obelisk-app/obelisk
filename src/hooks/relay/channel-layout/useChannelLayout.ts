'use client';

import { subscribeLayout, type ChannelLayout } from '@/services/relay/channel-layout';
import { EMPTY_LAYOUT, TEST_GROUPS } from '@/constants/relay/channel-layout';
import { useMemo } from 'react';
import { useRelayScopedValue } from '../operator/useRelayScopedValue';

/** The operator's channel layout for `relayUrl` (NIP-78), or the empty layout until one arrives. */
export function useChannelLayout(
  relayUrl: string | null,
  authors: ReadonlyArray<string>,
): ChannelLayout {
  const fallback = useMemo<ChannelLayout>(() => {
    if (process.env.NEXT_PUBLIC_OBELISK_STAGING !== '1' || relayUrl !== 'wss://test-relay.obelisk.ar') return EMPTY_LAYOUT;
    return {
      categories: TEST_GROUPS.map(([id, name], position) => ({ id, name, position })),
      channels: TEST_GROUPS.flatMap(([categoryId, , ids]) => ids.map(id => ({ id, categoryId })))
        .map((entry, position) => ({ ...entry, position })),
      updatedAt: 0,
    };
  }, [relayUrl]);
  return useRelayScopedValue(relayUrl, authors, subscribeLayout, fallback);
}
