'use client';

import { useState } from 'react';
import type { JsMediaItem } from '@/services/nostr-bridge';

/** URL-based bulk selection survives filtering without changing source items. */
export function useMediaSelection(items: readonly JsMediaItem[]) {
  const [urls, setUrls] = useState<readonly string[]>([]);
  const [selecting, setSelecting] = useState(false);
  const toggleMode = () => { setUrls([]); setSelecting(active => !active); };
  const toggle = (item: JsMediaItem) => setUrls((current) => current.includes(item.url)
    ? current.filter((url) => url !== item.url) : [...current, item.url]);
  return { urls, toggle, selecting, toggleMode, selected: items.filter((item) => urls.includes(item.url)) };
}
