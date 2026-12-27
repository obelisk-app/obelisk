'use client';

import { useEffect, useReducer, useRef } from 'react';
import { useCurrentRelayUrl } from '@/services/nostr-bridge';
import { useTotalDMUnread } from '@/hooks/read-state/useUnreadCounts';
import { useUnreadMentionCount } from '@/hooks/notifications/useNotificationSelectors';
import { setBadgeCount, clearBadge } from '@/utils/notifications/favicon-badge';

const BASE_TITLE = 'Obelisk';

/**
 * Mirror the notification total into the browser tab: red dot on the
 * favicon + `(N) Obelisk` in the title. Should be mounted exactly once at
 * the chat root (currently from `ReadStateRoot`).
 *
 * **The badge counts things addressed to you - nothing else.** That is
 * unread DMs plus unread @-mentions on the relay you're connected to.
 * Ordinary channel traffic deliberately does NOT badge the tab: a busy
 * relay would otherwise pin the title at `(99+)` permanently and the
 * signal would mean nothing. Per-channel unread dots in the sidebar are
 * a separate, quieter affordance driven by `groupCursors`.
 *
 * Background server mentions belong to the rail. Only the active relay's
 * cards contribute to this title, until witnessed or dismissed.
 */
export function useFaviconBadge(): void {
  const activeRelay = useCurrentRelayUrl();
  const totalDM = useTotalDMUnread();
  const mentions = useUnreadMentionCount(activeRelay);

  // Re-evaluate on tab focus/visibility transitions - the store
  // subscriptions above don't observe those, and the ingest-time gates
  // that decide what becomes a notification do read them.
  const [, force] = useReducer((x: number) => x + 1, 0);
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const tick = () => force();
    document.addEventListener('visibilitychange', tick);
    window.addEventListener('focus', tick);
    window.addEventListener('blur', tick);
    return () => {
      document.removeEventListener('visibilitychange', tick);
      window.removeEventListener('focus', tick);
      window.removeEventListener('blur', tick);
    };
  }, []);

  const total = totalDM + mentions;

  // Apply the badge + title on every relevant change.
  const originalTitleRef = useRef<string | null>(null);
  useEffect(() => {
    if (typeof document === 'undefined') return;
    if (originalTitleRef.current === null) {
      const current = document.title || BASE_TITLE;
      originalTitleRef.current = current.startsWith('(') ? BASE_TITLE : current;
    }
    if (total > 0) {
      const label = total > 99 ? '99+' : String(total);
      const badge = `(${label}) `;
      document.title = badge + (originalTitleRef.current || BASE_TITLE);
      void setBadgeCount(total);
      // Streaming route metadata can replace the title after fast receipts
      // have painted, without changing the count again.
      const observer = new MutationObserver(() => {
        const title = document.title;
        if (!title || title.startsWith(badge)) return;
        originalTitleRef.current = title.replace(/^\(\d+\+?\)\s*/, '') || BASE_TITLE;
        document.title = badge + originalTitleRef.current;
      });
      observer.observe(document.head, { childList: true, subtree: true, characterData: true });
      return () => observer.disconnect();
    } else {
      document.title = originalTitleRef.current || BASE_TITLE;
      void clearBadge();
    }
  }, [total]);

  // Restore on unmount (logout).
  useEffect(() => {
    return () => {
      if (typeof document === 'undefined') return;
      if (originalTitleRef.current) document.title = originalTitleRef.current;
      void clearBadge();
    };
  }, []);
}
