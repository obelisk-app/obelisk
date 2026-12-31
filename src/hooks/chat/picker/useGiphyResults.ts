'use client';

import { useEffect, useState } from 'react';
import { fetchGiphyEntries } from '@/services/chat/picker/giphy';
import { GIPHY_KEY } from '@/constants/chat/picker';
import type { MediaCategory, MediaEntry, MediaPickerTab } from '@/utils/chat/picker/media-catalog';

/**
 * GIPHY results for the GIF / sticker tabs, debounced 250ms and aborted when
 * the tab, category or query changes. Nothing is fetched without an API
 * key, on the emoji tab, or for Recent.
 */
export function useGiphyResults(tab: MediaPickerTab, category: MediaCategory, query: string): MediaEntry[] {
  const key = JSON.stringify([tab, category, query]);
  const [remote, setRemote] = useState<{ key: string; entries: MediaEntry[] }>();
  useEffect(() => {
    if (!GIPHY_KEY || tab === 'emoji' || category === 'Recent') return;
    const apiKey = GIPHY_KEY;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const entries = await fetchGiphyEntries(apiKey, tab, category, query, controller.signal);
        if (!controller.signal.aborted) setRemote({ key, entries });
      } catch {
        if (!controller.signal.aborted) setRemote(undefined);
      }
    }, 250);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [category, query, tab, key]);
  return remote?.key === key ? remote.entries : [];
}
